import { describe, expect, it } from 'vitest';
import type { CountryId } from '../domain/types';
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

  it('has name pools with at least 20 first and last names across all covered nations', () => {
    const pools = loadNamePools();
    expect(Object.keys(pools).length).toBeGreaterThanOrEqual(39);
    for (const pool of Object.values(pools)) {
      expect(pool.firstNames.length).toBeGreaterThanOrEqual(20);
      expect(pool.lastNames.length).toBeGreaterThanOrEqual(20);
    }
  });

  it('has a name pool for every one of the 211 countries', () => {
    const pools = loadNamePools();
    const poolKeys = Object.keys(pools);
    expect(poolKeys).toHaveLength(211);
    for (const country of loadCountries()) {
      expect(pools[country.id], `Missing name pool for ${country.id}`).toBeDefined();
    }

    const domestic107 = [
      // 29 original domestic league nations
      'country:eng', 'country:fra', 'country:ger', 'country:ita', 'country:esp',
      'country:por', 'country:ned', 'country:bel', 'country:sco', 'country:tur',
      'country:arg', 'country:bra', 'country:col', 'country:uru', 'country:chi',
      'country:usa', 'country:mex', 'country:crc',
      'country:jpn', 'country:kor', 'country:ksa', 'country:aus', 'country:vie',
      'country:egy', 'country:mar', 'country:alg', 'country:rsa',
      'country:nzl', 'country:fij',
      // 34 wave-1 expansion domestic league nations
      'country:sui', 'country:cro', 'country:den', 'country:aut', 'country:nor', 'country:swe', 'country:pol', 'country:ukr',
      'country:ecu', 'country:par', 'country:ven', 'country:per', 'country:bol',
      'country:can', 'country:pan', 'country:hon', 'country:jam', 'country:cuw', 'country:hai',
      'country:irn', 'country:uzb', 'country:qat', 'country:irq', 'country:uae', 'country:jor', 'country:oma',
      'country:sen', 'country:civ', 'country:nga', 'country:cod', 'country:cmr', 'country:mli',
      'country:sol', 'country:ncl',
      // 19 wave-2 expansion domestic league nations (including Ghana)
      'country:hun', 'country:gre', 'country:srb', 'country:cze', 'country:rou', 'country:cyp',
      'country:gua', 'country:slv', 'country:tri',
      'country:tha', 'country:chn', 'country:idn', 'country:mas',
      'country:tun', 'country:gha', 'country:ang', 'country:tan',
      'country:tah', 'country:png',
      // 25 wave-3 expansion domestic league nations
      'country:wal', 'country:aze', 'country:svk', 'country:svn', 'country:irl', 'country:bih', 'country:isl', 'country:fin',
      'country:ken', 'country:zam', 'country:uga', 'country:bfa', 'country:gui', 'country:cpv',
      'country:ind', 'country:bhr', 'country:tjk', 'country:syr', 'country:lbn',
      'country:nca', 'country:dom', 'country:sur', 'country:cub',
      'country:van', 'country:sam',
    ];

    const curatedNonLeague22 = [
      // UEFA (9)
      'country:nir', 'country:alb', 'country:mkd', 'country:geo', 'country:mne',
      'country:bul', 'country:arm', 'country:kaz', 'country:est',
      // CAF (6)
      'country:gab', 'country:ben', 'country:mad', 'country:gam', 'country:tog', 'country:zim',
      // AFC (5)
      'country:ple', 'country:kgz', 'country:phi', 'country:sgp', 'country:mya',
      // CONCACAF (2)
      'country:guy', 'country:pur',
    ];

    expect(domestic107).toHaveLength(107);
    expect(curatedNonLeague22).toHaveLength(22);
    for (const countryId of [...domestic107, ...curatedNonLeague22]) {
      expect(pools[countryId as CountryId], `Missing name pool for ${countryId}`).toBeDefined();
    }
    for (const countryId of curatedNonLeague22) {
      const pool = pools[countryId as CountryId]!;
      expect(new Set(pool.firstNames).size, `${countryId} unique firstNames count`).toBeGreaterThanOrEqual(24);
      expect(new Set(pool.lastNames).size, `${countryId} unique lastNames count`).toBeGreaterThanOrEqual(24);
    }

    for (const [id, pool] of Object.entries(pools)) {
      expect(pool.firstNames.length, `${id} firstNames count`).toBeGreaterThanOrEqual(20);
      expect(pool.lastNames.length, `${id} lastNames count`).toBeGreaterThanOrEqual(20);
      for (const fn of pool.firstNames) {
        expect(typeof fn).toBe('string');
        expect(fn.trim().length).toBeGreaterThan(0);
      }
      for (const ln of pool.lastNames) {
        expect(typeof ln).toBe('string');
        expect(ln.trim().length).toBeGreaterThan(0);
      }
    }

    const new25ExpansionNations = [
      'country:aut', 'country:pol', 'country:ukr',
      'country:ecu', 'country:par', 'country:ven', 'country:per', 'country:bol',
      'country:can', 'country:pan', 'country:hon', 'country:jam', 'country:cuw', 'country:hai',
      'country:irn', 'country:uzb', 'country:qat', 'country:irq', 'country:uae', 'country:jor', 'country:oma',
      'country:cod', 'country:mli',
      'country:sol', 'country:ncl',
    ];

    expect(new25ExpansionNations).toHaveLength(25);
    for (const countryId of new25ExpansionNations) {
      const pool = pools[countryId as CountryId];
      expect(pool, `Missing new expansion name pool for ${countryId}`).toBeDefined();
      const uniqueFirst = new Set(pool.firstNames);
      const uniqueLast = new Set(pool.lastNames);
      expect(uniqueFirst.size, `${countryId} unique firstNames count`).toBeGreaterThanOrEqual(24);
      expect(uniqueLast.size, `${countryId} unique lastNames count`).toBeGreaterThanOrEqual(24);
    }
  });

  it('assigns a valid and unique fifaRank (1..211) to every country', () => {
    const countries = loadCountries();
    expect(countries).toHaveLength(211);

    const ranks = countries.map((c) => c.fifaRank);
    for (const [idx, rank] of ranks.entries()) {
      expect(typeof rank, `Country ${countries[idx].id} missing valid fifaRank`).toBe('number');
      expect(rank).toBeGreaterThanOrEqual(1);
      expect(rank).toBeLessThanOrEqual(211);
    }

    const uniqueRanks = new Set(ranks);
    expect(uniqueRanks.size).toBe(211);
  });

  it('matches the 18 November 2026 FIFA ranking snapshot for the top nations', () => {
    const countryMap = new Map(loadCountries().map((c) => [c.id, c]));
    const novemberTop10: Record<string, number> = {
      'country:esp': 1,
      'country:arg': 2,
      'country:fra': 3,
      'country:eng': 4,
      'country:mar': 5,
      'country:por': 6,
      'country:bra': 7,
      'country:bel': 8,
      'country:ned': 9,
      'country:col': 10,
    };

    for (const [id, expectedRank] of Object.entries(novemberTop10)) {
      expect(countryMap.get(id as CountryId)?.fifaRank, id).toBe(expectedRank);
    }
  });

});
