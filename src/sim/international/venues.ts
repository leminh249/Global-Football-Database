import type { CountryId, GameState, NationalTeamId } from '../../domain/types';
import type { Rng } from '../rng';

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

export function pickVenueHost(
  hosts: readonly NationalTeamId[],
  home: NationalTeamId,
  away: NationalTeamId,
  rng: Rng,
): NationalTeamId | null {
  if (hosts.length === 0) return null;
  if (hosts.includes(home)) return home;
  if (hosts.includes(away)) return away;
  return rng.pick(hosts);
}
