import { describe, expect, it } from 'vitest';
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

  it('has exactly 128 name pools covering all 82 domestic league nations and 46 curated non-league nations', () => {
    const pools = loadNamePools();
    const poolKeys = Object.keys(pools);
    expect(poolKeys).toHaveLength(128);

    const domestic82 = [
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
    ];

    const curatedNonLeague46 = [
      // UEFA (16)
      'country:wal', 'country:svk', 'country:svn', 'country:irl', 'country:bih', 'country:nir',
      'country:alb', 'country:mkd', 'country:isl', 'country:geo', 'country:fin', 'country:mne',
      'country:bul', 'country:arm', 'country:kaz', 'country:est',
      // CAF (12)
      'country:bfa', 'country:cpv', 'country:gui', 'country:gab', 'country:uga', 'country:ben',
      'country:zam', 'country:mad', 'country:gam', 'country:ken', 'country:tog', 'country:zim',
      // AFC (10)
      'country:syr', 'country:ple', 'country:bhr', 'country:tjk', 'country:kgz', 'country:lbn',
      'country:phi', 'country:ind', 'country:sgp', 'country:mya',
      // CONCACAF (6)
      'country:sur', 'country:dom', 'country:nca', 'country:guy', 'country:pur', 'country:cub',
      // OFC (2)
      'country:van', 'country:sam',
    ];

    expect(domestic82).toHaveLength(82);
    expect(curatedNonLeague46).toHaveLength(46);
    for (const countryId of [...domestic82, ...curatedNonLeague46]) {
      expect(pools[countryId as any], `Missing name pool for ${countryId}`).toBeDefined();
    }
    for (const countryId of curatedNonLeague46) {
      const pool = pools[countryId as any]!;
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
      const pool = pools[countryId as any];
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
