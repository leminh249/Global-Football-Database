import { loadClubs, loadCompetitions } from '../data/seedData';
import { FORMATION_SLOTS } from '../domain/constants';
import { getOverallRating } from '../domain/ratings';
import { assertReferentialIntegrity, parseGameStateFast } from '../domain/schema';
import { isNationalTeamId } from '../domain/teams';
import type { CountryId, GameState, Lineup } from '../domain/types';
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

// Matches simulated before the goalkeeper call-up guarantee could start an
// outfielder in the GK slot when every senior keeper was unavailable. Rewrite
// only those lineups on load: a keeper already on that matchday bench swaps
// into goal, otherwise the club's best current U19 keeper replaces the
// emergency starter. Results, events, stats, and ratings stay exactly as
// simulated. Idempotent — a repaired lineup already starts a keeper.
function repairOutfieldKeepersInPastLineups(state: GameState): void {
  const youthKeepersByClub = new Map<string, string[]>();
  const youthKeepersOf = (clubId: string): string[] => {
    let ids = youthKeepersByClub.get(clubId);
    if (!ids) {
      ids = Object.values(state.players)
        .filter((p) => p.clubId === clubId && p.position === 'GK' && p.squad === 'u19' && !p.retired)
        .sort((a, b) => getOverallRating(b) - getOverallRating(a) || a.id.localeCompare(b.id))
        .map((p) => p.id);
      youthKeepersByClub.set(clubId, ids);
    }
    return ids;
  };

  const repairLineup = (clubId: string, lineup: Lineup): void => {
    const gkSlot = FORMATION_SLOTS[lineup.formation].indexOf('GK');
    if (gkSlot < 0) return;
    const emergencyId = lineup.starters[gkSlot];
    const emergency = emergencyId ? state.players[emergencyId] : undefined;
    if (!emergency || emergency.position === 'GK') return;
    const keepers = youthKeepersOf(clubId);
    if (keepers.length === 0) return;

    let keeperId: string;
    const benchIdx = lineup.bench.findIndex((id) => keepers.includes(id));
    if (benchIdx >= 0) {
      keeperId = lineup.bench[benchIdx];
      lineup.bench[benchIdx] = emergencyId;
      lineup.starters[gkSlot] = keeperId;
    } else {
      const keeper = keepers.find((id) => !lineup.starters.includes(id));
      if (!keeper) return;
      keeperId = keeper;
      lineup.starters[gkSlot] = keeper;
    }
    if (lineup.captainId === emergencyId) lineup.captainId = keeperId;
  };

  for (const season of state.seasons) {
    for (const matchId in season.matches) {
      const match = season.matches[matchId];
      if (!isNationalTeamId(match.homeClubId)) repairLineup(match.homeClubId, match.homeLineup);
      if (!isNationalTeamId(match.awayClubId)) repairLineup(match.awayClubId, match.awayLineup);
    }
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
  repairOutfieldKeepersInPastLineups(parsed);
  if (parsed.nationalTeams && Object.keys(parsed.nationalTeams).length > 0) {
    registerInternationalCompetitions(parsed);
  }
  refreshBuiltinLogos(parsed);
  return parsed;
}
