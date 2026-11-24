import type { CountryId, GameState, NationalTeamId } from '../../domain/types';
import type { Rng } from '../rng';

export interface VenueInfo {
  stadium: string;
  city: string;
}

export function deriveNationalTeamVenue(
  state: GameState,
  countryId: CountryId,
): VenueInfo {
  const clubs = Object.values(state.clubs ?? {})
    .filter((club) => club.countryId === countryId)
    .sort((a, b) => b.capacity - a.capacity || a.id.localeCompare(b.id));
  if (clubs.length > 0) {
    return { stadium: clubs[0].stadium, city: clubs[0].city };
  }

  const name = state.countries[countryId]?.name ?? countryId;
  return { stadium: `${name} National Stadium`, city: name };
}

export function deriveCountryVenues(
  state: GameState,
  countryId: CountryId,
  limit = 10,
): VenueInfo[] {
  const clubs = Object.values(state.clubs ?? {})
    .filter((club) => club.countryId === countryId && club.stadium.trim().length > 0)
    .sort((a, b) => b.capacity - a.capacity || a.id.localeCompare(b.id));

  const seen = new Set<string>();
  const venues: VenueInfo[] = [];
  for (const club of clubs) {
    const key = club.stadium.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    venues.push({ stadium: club.stadium, city: club.city });
    if (venues.length >= limit) break;
  }

  if (venues.length > 0) return venues;
  return [deriveNationalTeamVenue(state, countryId)];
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

export function pickFixtureVenue(
  state: GameState,
  hosts: readonly NationalTeamId[],
  home: NationalTeamId,
  away: NationalTeamId,
  rng: Rng,
): { venueHostId: NationalTeamId; venueStadium: string; venueCity: string } | null {
  const venueHostId = pickVenueHost(hosts, home, away, rng);
  if (!venueHostId) return null;

  const host = state.nationalTeams?.[venueHostId];
  if (!host) {
    return {
      venueHostId,
      venueStadium: `${venueHostId} National Stadium`,
      venueCity: venueHostId,
    };
  }

  const venues = deriveCountryVenues(state, host.countryId);
  const picked = rng.pick(venues);
  return {
    venueHostId,
    venueStadium: picked.stadium,
    venueCity: picked.city,
  };
}
