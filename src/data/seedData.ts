import countriesJson from './seed/countries.json';
import competitionsJson from './seed/competitions.json';
import namePoolsJson from './seed/name-pools.json';
import type { Club, Competition, Country, CountryId, NamePool } from '../domain/types';

// Eager glob so every seed/clubs/*.json file is bundled automatically;
// future tasks only add new JSON files, no change needed here.
const clubModules = import.meta.glob('./seed/clubs/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, Club[]>;

// Each caller owns its copy: simulation mutates these objects in place, so sharing
// the imported JSON would leak one world's results into every world created after it.
export function loadCountries(): Country[] {
  return structuredClone(countriesJson) as Country[];
}

export function loadCompetitions(): Competition[] {
  return structuredClone(competitionsJson) as Competition[];
}

export function loadClubs(): Club[] {
  return structuredClone(
    Object.keys(clubModules)
      .sort()
      .flatMap((path) => clubModules[path] ?? []),
  );
}

export function loadNamePools(): Record<CountryId, NamePool> {
  return Object.fromEntries(
    structuredClone(namePoolsJson as NamePool[]).map((pool) => [pool.countryId, pool]),
  );
}
