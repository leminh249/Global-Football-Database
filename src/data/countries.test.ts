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

  it('assigns a valid and unique fifaRank (1..211) to every country', () => {
    const countries = loadCountries();
    expect(countries).toHaveLength(211);

    const ranks = countries.map((c) => (c as any).fifaRank);
    for (const [idx, rank] of ranks.entries()) {
      expect(typeof rank, `Country ${countries[idx].id} missing valid fifaRank`).toBe('number');
      expect(rank).toBeGreaterThanOrEqual(1);
      expect(rank).toBeLessThanOrEqual(211);
    }

    const uniqueRanks = new Set(ranks);
    expect(uniqueRanks.size).toBe(211);
  });

  it('matches expected FIFA rankings for all 34 expansion countries', () => {
    const countries = loadCountries();
    const countryMap = new Map(countries.map((c) => [c.id, c]));

    const expected34: Record<string, number> = {
      'country:sui': 12,
      'country:cro': 14,
      'country:den': 21,
      'country:aut': 22,
      'country:nor': 19,
      'country:swe': 34,
      'country:pol': 37,
      'country:ukr': 36,
      'country:ecu': 24,
      'country:par': 33,
      'country:ven': 49,
      'country:per': 53,
      'country:bol': 78,
      'country:can': 27,
      'country:pan': 46,
      'country:hon': 67,
      'country:jam': 69,
      'country:cuw': 80,
      'country:hai': 84,
      'country:irn': 23,
      'country:uzb': 59,
      'country:qat': 60,
      'country:irq': 63,
      'country:uae': 65,
      'country:jor': 72,
      'country:oma': 81,
      'country:sen': 18,
      'country:civ': 29,
      'country:nga': 30,
      'country:cod': 40,
      'country:cmr': 42,
      'country:mli': 47,
      'country:sol': 152,
      'country:ncl': 156,
    };

    for (const [id, expectedRank] of Object.entries(expected34)) {
      const country = countryMap.get(id as any);
      expect(country, `Missing country ${id}`).toBeDefined();
      expect((country as any)?.fifaRank, `Unexpected fifaRank for ${id}`).toBe(expectedRank);
    }
  });

  it('matches expected FIFA rankings for existing league nations and Ghana', () => {
    const countries = loadCountries();
    const countryMap = new Map(countries.map((c) => [c.id, c]));

    const expectedExisting: Record<string, number> = {
      'country:arg': 1,
      'country:fra': 2,
      'country:esp': 3,
      'country:eng': 4,
      'country:bra': 5,
      'country:bel': 6,
      'country:ned': 7,
      'country:por': 8,
      'country:col': 9,
      'country:ita': 10,
      'country:uru': 11,
      'country:ger': 13,
      'country:mar': 15,
      'country:jpn': 16,
      'country:mex': 17,
      'country:usa': 20,
      'country:aus': 25,
      'country:kor': 26,
      'country:egy': 28,
      'country:tur': 31,
      'country:alg': 32,
      'country:sco': 35,
      'country:crc': 48,
      'country:ksa': 54,
      'country:rsa': 64,
      'country:gha': 70,
      'country:nzl': 95,
      'country:vie': 116,
      'country:fij': 148,
    };

    for (const [id, expectedRank] of Object.entries(expectedExisting)) {
      const country = countryMap.get(id as any);
      expect(country, `Missing country ${id}`).toBeDefined();
      expect((country as any)?.fifaRank, `Unexpected fifaRank for ${id}`).toBe(expectedRank);
    }
  });
});
