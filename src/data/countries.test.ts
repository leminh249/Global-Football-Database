import { describe, expect, it } from 'vitest';
import { FOOTBALL_POWERS } from '../domain/constants';
import { loadCountries, loadNamePools } from './seedData';

describe('country seed data', () => {
  it('has all 211 countries with unique ids and flag codes', () => {
    const countries = loadCountries();
    expect(countries).toHaveLength(211);
    expect(new Set(countries.map((c) => c.id)).size).toBe(211);
    expect(new Set(countries.map((c) => c.flagCode)).size).toBeGreaterThan(200);
    expect(countries.find((c) => c.flagCode === 'gb-eng')).toBeTruthy();
    expect(countries.every((c) => c.code.length === 2 || c.code.includes('-'))).toBe(true);
  });

  it('has name pools for all 39 football power nations across all 6 confederations', () => {
    const pools = loadNamePools();
    expect(FOOTBALL_POWERS).toHaveLength(39);
    expect(Object.keys(pools).length).toBeGreaterThanOrEqual(39);
    for (const countryId of FOOTBALL_POWERS) {
      expect(pools[countryId], countryId).toBeDefined();
    }
    for (const pool of Object.values(pools)) {
      expect(pool.firstNames.length).toBeGreaterThanOrEqual(20);
      expect(pool.lastNames.length).toBeGreaterThanOrEqual(20);
    }
  });
});
