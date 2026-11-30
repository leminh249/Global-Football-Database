import { assertReferentialIntegrity, gameStateSchema } from '../domain/schema';
import type { CountryId, GameState } from '../domain/types';
import { normalizeCareerDisplayNames } from './personNames';

// Older rollover deltas omitted residency-naturalization fields while syncing
// nationalTeams and capTiedCountryId, leaving naturalized players with their
// previous nationalityId on load. Restore those players deterministically.
function repairDroppedResidencyNaturalizations(state: GameState): void {
  const squadCountryByPlayer = new Map<string, CountryId>();
  if (state.nationalTeams) {
    for (const nt of Object.values(state.nationalTeams)) {
      for (const playerId of nt.squadPlayerIds) {
        if (nt.tier === 'senior' || !squadCountryByPlayer.has(playerId)) {
          squadCountryByPlayer.set(playerId, nt.countryId);
        }
      }
    }
  }

  for (const player of Object.values(state.players)) {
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
  const parsed = gameStateSchema.safeParse(value);
  if (!parsed.success) return null;
  try {
    assertReferentialIntegrity(parsed.data);
  } catch {
    return null;
  }
  normalizeCareerDisplayNames(parsed.data);
  repairDroppedResidencyNaturalizations(parsed.data);
  return parsed.data;
}
