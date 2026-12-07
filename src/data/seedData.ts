import countriesJson from './seed/countries.json';
import competitionsJson from './seed/competitions.json';
import majorStadiumsJson from './seed/major-stadiums.json';
import type { Club, Competition, Country, CountryId } from '../domain/types';

export { loadNamePools } from './namePools';

export interface SeedStadium {
  countryId: CountryId;
  stadium: string;
  city: string;
  capacity: number;
  aliases?: string[];
}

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

let majorStadiumsByCountryCache: Map<CountryId, readonly SeedStadium[]> | null = null;

export function loadMajorStadiums(): SeedStadium[] {
  return structuredClone(majorStadiumsJson) as SeedStadium[];
}

export function getMajorStadiumsByCountry(countryId: CountryId): readonly SeedStadium[] {
  if (!majorStadiumsByCountryCache) {
    const map = new Map<CountryId, SeedStadium[]>();
    for (const entry of majorStadiumsJson as SeedStadium[]) {
      const list = map.get(entry.countryId);
      if (list) list.push(entry);
      else map.set(entry.countryId, [entry]);
    }
    majorStadiumsByCountryCache = map;
  }
  return majorStadiumsByCountryCache.get(countryId) ?? [];
}
