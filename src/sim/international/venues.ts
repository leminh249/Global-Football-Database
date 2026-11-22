import type { CountryId, GameState } from '../../domain/types';

export function deriveNationalTeamVenue(
  state: GameState,
  countryId: CountryId,
): { stadium: string; city: string } {
  const clubs = Object.values(state.clubs ?? {})
    .filter((club) => club.countryId === countryId)
    .sort((a, b) => b.capacity - a.capacity || a.id.localeCompare(b.id));
  if (clubs.length > 0) {
    return { stadium: clubs[0].stadium, city: clubs[0].city };
  }

  const name = state.countries[countryId]?.name ?? countryId;
  return { stadium: `${name} National Stadium`, city: name };
}
