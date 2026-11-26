import namePoolsJson from './seed/name-pools.json';
import type { CountryId, NamePool } from '../domain/types';

/** Kept separate from seedData so the main bundle never pulls in every club JSON. */
export function loadNamePools(): Record<CountryId, NamePool> {
  return Object.fromEntries(
    structuredClone(namePoolsJson as NamePool[]).map((pool) => [pool.countryId, pool]),
  );
}
