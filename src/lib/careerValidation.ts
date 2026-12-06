import { loadClubs, loadCompetitions } from '../data/seedData';
import { assertReferentialIntegrity, parseGameStateFast } from '../domain/schema';
import type { CountryId, GameState } from '../domain/types';
import { INTERNATIONAL_COMPETITIONS } from '../sim/international/competitions';
import { registerInternationalCompetitions } from '../sim/international/index';
import { normalizeCareerDisplayNames } from './personNames';

let builtinClubLogos: Map<string, string | null> | null = null;
let builtinCompLogos: Map<string, string | null> | null = null;

// Sync stale built-in /assets/... paths (e.g. .png -> .svg upgrades) while preserving custom World Editor logos.
function refreshBuiltinLogos(state: GameState): void {
  if (!builtinClubLogos) {
    builtinClubLogos = new Map(loadClubs().map((c) => [c.id, c.logo]));
  }
  if (!builtinCompLogos) {
    builtinCompLogos = new Map([
      ...loadCompetitions().map((c) => [c.id, c.logo] as const),
      ...INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c.logo] as const),
    ]);
  }
  for (const club of Object.values(state.clubs)) {
    if (club.logo?.startsWith('/assets/clubs/')) {
      const latest = builtinClubLogos.get(club.id);
      if (latest !== undefined) club.logo = latest;
    }
  }
  for (const comp of Object.values(state.competitions)) {
    if (comp.logo?.startsWith('/assets/competitions/')) {
      const latest = builtinCompLogos.get(comp.id);
      if (latest !== undefined) comp.logo = latest;
    }
  }
}

// Older rollover deltas omitted residency-naturalization fields while syncing
// nationalTeams and capTiedCountryId, leaving naturalized players with their
// previous nationalityId on load. Restore those players deterministically.
function repairDroppedResidencyNaturalizations(state: GameState): void {
  const squadCountryByPlayer = new Map<string, CountryId>();
  if (state.nationalTeams) {
    for (const ntId in state.nationalTeams) {
      const nt = state.nationalTeams[ntId];
      for (let i = 0; i < nt.squadPlayerIds.length; i += 1) {
        const playerId = nt.squadPlayerIds[i];
        if (nt.tier === 'senior' || !squadCountryByPlayer.has(playerId)) {
          squadCountryByPlayer.set(playerId, nt.countryId);
        }
      }
    }
  }

  for (const playerId in state.players) {
    const player = state.players[playerId];
    if (player.naturalized) continue;
    const representedCountryId =
      (player.capTiedCountryId && state.countries[player.capTiedCountryId]
        ? player.capTiedCountryId
        : undefined)
      ?? squadCountryByPlayer.get(player.id);
    if (
      !representedCountryId
      || !state.countries[representedCountryId]
      || representedCountryId === player.nationalityId
      || representedCountryId === player.secondNationalityId
    ) {
      continue;
    }
    player.secondNationalityId = player.nationalityId;
    player.nationalityId = representedCountryId;
    player.naturalized = true;
    delete player.residencyCountryId;
    delete player.residencySeasons;
  }
}

export function validateCareer(value: unknown): GameState | null {
  if (value === undefined || value === null) return null;
  const parsed = parseGameStateFast(value);
  if (!parsed) return null;
  try {
    assertReferentialIntegrity(parsed);
  } catch {
    return null;
  }
  normalizeCareerDisplayNames(parsed);
  repairDroppedResidencyNaturalizations(parsed);
  if (parsed.nationalTeams && Object.keys(parsed.nationalTeams).length > 0) {
    registerInternationalCompetitions(parsed);
  }
  refreshBuiltinLogos(parsed);
  return parsed;
}
