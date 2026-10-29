import countriesJson from './seed/countries.json';
import namePoolsJson from './seed/name-pools.json';
import type { Country, CountryId, NamePool } from '../domain/types';

export function loadCountries(): Country[] {
  return countriesJson as Country[];
}

export function loadNamePools(): Record<CountryId, NamePool> {
  return Object.fromEntries((namePoolsJson as NamePool[]).map((pool) => [pool.countryId, pool]));
}
