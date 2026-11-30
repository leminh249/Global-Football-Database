import { assertReferentialIntegrity, parseGameStateFast } from '../domain/schema';
import type { CountryId, GameState } from '../domain/types';
import { normalizeCareerDisplayNames } from './personNames';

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
  return parsed;
}
