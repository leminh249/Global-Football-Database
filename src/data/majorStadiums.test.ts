import { describe, expect, it } from 'vitest';
import { getMajorStadiumsByCountry, loadClubs, loadCountries, loadMajorStadiums } from './seedData';

function norm(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

describe('seed/major-stadiums.json', () => {
  it('contains valid countryIds, positive capacities, and no duplicate names per country', () => {
    const validCountries = new Set(loadCountries().map((c) => c.id));
    const stadiums = loadMajorStadiums();
    expect(stadiums.length).toBeGreaterThanOrEqual(80);

    const seenByCountry = new Map<string, Set<string>>();
    for (const s of stadiums) {
      expect(validCountries.has(s.countryId), `Invalid countryId ${s.countryId}`).toBe(true);
      expect(s.stadium.trim().length).toBeGreaterThan(0);
      expect(s.city.trim().length).toBeGreaterThan(0);
      expect(s.capacity).toBeGreaterThanOrEqual(5_000);
      const key = norm(s.stadium);
      const set = seenByCountry.get(s.countryId) ?? new Set<string>();
      expect(set.has(key), `Duplicate stadium ${s.stadium} in ${s.countryId}`).toBe(false);
      set.add(key);
      seenByCountry.set(s.countryId, set);
    }
  });

  it('supplies major non-club stadiums so real World Cup and continental hosts meet capacity tiers', () => {
    const clubsByCountry = new Map<string, Array<{ stadium: string; capacity: number }>>();
    for (const c of loadClubs()) {
      const list = clubsByCountry.get(c.countryId) ?? [];
      list.push({ stadium: c.stadium, capacity: c.capacity });
      clubsByCountry.set(c.countryId, list);
    }

    const combinedCount = (countryId: string, minCap: number) => {
      const seen = new Map<string, number>();
      const aliasToKey = new Map<string, string>();
      for (const s of getMajorStadiumsByCountry(countryId)) {
        const k = norm(s.stadium);
        aliasToKey.set(k, k);
        for (const a of s.aliases ?? []) aliasToKey.set(norm(a), k);
        seen.set(k, Math.max(seen.get(k) ?? 0, s.capacity));
      }
      for (const c of clubsByCountry.get(countryId) ?? []) {
        const raw = norm(c.stadium);
        const k = aliasToKey.get(raw) ?? raw;
        seen.set(k, Math.max(seen.get(k) ?? 0, c.capacity));
      }
      return [...seen.values()].filter((cap) => cap >= minCap).length;
    };

    expect(combinedCount('country:usa', 40_000)).toBeGreaterThanOrEqual(11);
    expect(combinedCount('country:usa', 80_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:can', 40_000)).toBeGreaterThanOrEqual(2);
    expect(combinedCount('country:mex', 40_000)).toBeGreaterThanOrEqual(7);
    expect(combinedCount('country:eng', 80_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:fra', 80_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:qat', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:ksa', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:aus', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:nzl', 40_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:nzl', 30_000)).toBeGreaterThanOrEqual(2);
    expect(combinedCount('country:mar', 40_000)).toBeGreaterThanOrEqual(6);
    expect(combinedCount('country:egy', 40_000)).toBeGreaterThanOrEqual(4);
    expect(combinedCount('country:jpn', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:kor', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:esp', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:ita', 40_000)).toBeGreaterThanOrEqual(8);
  });
});
