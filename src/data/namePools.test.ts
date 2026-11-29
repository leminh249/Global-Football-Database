import { describe, expect, it } from 'vitest';
import { loadNamePools as loadFromLightweight } from './namePools';
import { loadNamePools as loadFromSeed } from './seedData';

describe('lightweight name pool loader', () => {
  it('returns the same pools as the full seed loader', () => {
    expect(loadFromLightweight()).toEqual(loadFromSeed());
  });

  it('has at least 40 unique non-empty first and last names for every one of the 211 countries', () => {
    const pools = Object.values(loadFromSeed());
    expect(pools).toHaveLength(211);
    for (const pool of pools) {
      expect(pool.firstNames.length, `${pool.countryId} firstNames`).toBeGreaterThanOrEqual(40);
      expect(pool.lastNames.length, `${pool.countryId} lastNames`).toBeGreaterThanOrEqual(40);

      const seenFirst = new Set<string>();
      for (const name of pool.firstNames) {
        expect(name.trim(), `${pool.countryId} blank firstName`).toBe(name);
        expect(name.length, `${pool.countryId} empty firstName`).toBeGreaterThan(0);
        expect(name).not.toMatch(/^[A-Z]\.$/);
        const key = name.toLowerCase();
        expect(seenFirst.has(key), `${pool.countryId} duplicate firstName: ${name}`).toBe(false);
        seenFirst.add(key);
      }

      const seenLast = new Set<string>();
      for (const name of pool.lastNames) {
        expect(name.trim(), `${pool.countryId} blank lastName`).toBe(name);
        expect(name.length, `${pool.countryId} empty lastName`).toBeGreaterThan(0);
        expect(name).not.toMatch(/^[A-Z]\.$/);
        const key = name.toLowerCase();
        expect(seenLast.has(key), `${pool.countryId} duplicate lastName: ${name}`).toBe(false);
        seenLast.add(key);
      }
    }
  });
});

describe('name capitalization', () => {
  it('starts every first and last name with an uppercase letter', () => {
    for (const pool of Object.values(loadFromSeed())) {
      for (const name of [...pool.firstNames, ...pool.lastNames]) {
        expect(name, `${pool.countryId} name: ${name}`).toMatch(/^\p{Lu}/u);
      }
    }
  });
});
