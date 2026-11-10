import { FOOTBALL_POWERS } from '../../domain/constants';
import type { Club, Country, CountryId, NamePool } from '../../domain/types';

export interface ForeignOriginInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
}

/**
 * Country strength is a 1–5 FIFA-tier rating (5 = strongest football nations,
 * 1 = lowest ranked). Elite clubs should not field randomly generated players
 * from low-ranked football nations; those players belong at mid and lower clubs.
 */
export function minimumForeignOriginStrength(club: Club): number {
  if (club.reputation >= 90) return 4;
  if (club.reputation >= 80) return 3;
  return 1;
}

export function foreignOriginChoices(
  input: ForeignOriginInput,
): Array<{ value: CountryId; weight: number }> {
  const minimumStrength = minimumForeignOriginStrength(input.club);
  return FOOTBALL_POWERS
    .filter((countryId) => (
      countryId !== input.club.countryId
      && Boolean(input.countries[countryId])
      && Boolean(input.namePools[countryId])
      && input.countries[countryId].strength >= minimumStrength
    ))
    .map((countryId) => ({
      value: countryId,
      weight: input.countries[countryId].strength,
    }));
}

