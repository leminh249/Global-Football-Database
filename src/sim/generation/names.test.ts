import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import type { Country, NamePool } from '../../domain/types';
import { createRng } from '../rng';
import {
  generatePersonName,
  HYPHENATED_SURNAME_COUNTRIES,
  hyphenatedSurnameChanceFor,
  supportsHyphenatedSurname,
} from './names';

describe('generatePersonName', () => {
  it.each([
    ['country:jpn', 'Ritsu', 'Doan'],
    ['country:jpn', 'Ritsu', 'Dōan'],
    ['country:srb', 'Vanja', 'Milinković-Savić'],
    ['country:srb', 'Vanja', 'Milinkovic Savic'],
    ['country:esp', 'Pep', 'Guardiola'],
    ['country:eng', 'Michael', 'Oliver'],
    ['country:arg', 'Lionel', 'Messi'],
  ])('avoids real football people in %s: %s %s', (countryId, firstName, lastName) => {
    const country = loadCountries().find((c) => c.id === countryId)!;
    const pool: NamePool = { countryId, firstNames: [firstName, 'FictionalGiven'], lastNames: [lastName] };
    // This seed draws the first given name before the alternative.
    const name = generatePersonName(country, pool, createRng('real-name-0'));
    expect(name.firstName).toBe('FictionalGiven');
    expect(name.fullName).toContain('FictionalGiven');
    expect(name.displayName).toContain('FictionalGiven');
  });

  it('fails clearly when a custom pool can only produce real names', () => {
    const country = loadCountries().find((c) => c.id === 'country:srb')!;
    const pool: NamePool = { countryId: country.id, firstNames: ['Vanja'], lastNames: ['Milinković-Savić'] };
    expect(() => generatePersonName(country, pool, createRng('exhausted')))
      .toThrow(/fictional name/i);
  });

  it('keeps name components available for fictional combinations without mutating the pool', () => {
    const country = loadCountries().find((c) => c.id === 'country:jpn')!;
    const pool: NamePool = {
      countryId: country.id,
      firstNames: ['Ritsu', 'FictionalGiven'],
      lastNames: ['Doan', 'FictionalFamily'],
    };
    const before = structuredClone(pool);
    const rng = createRng('keep-components');
    const results = Array.from({ length: 100 }, () => generatePersonName(country, pool, rng));
    expect(results.some((name) => name.firstName === 'Ritsu')).toBe(true);
    expect(results.some((name) => name.lastName === 'Doan')).toBe(true);
    expect(results.some((name) => name.firstName === 'Ritsu' && name.lastName === 'Doan')).toBe(false);
    expect(pool).toEqual(before);
  });

  it('finds a safe combination even when random draws repeatedly pick a real name', () => {
    const country = loadCountries().find((c) => c.id === 'country:jpn')!;
    const pool: NamePool = { countryId: country.id, firstNames: ['Ritsu', 'FictionalGiven'], lastNames: ['Doan'] };
    const rng = { ...createRng('stuck'), pick: <T,>(items: readonly T[]): T => items[0] };
    expect(generatePersonName(country, pool, rng).firstName).toBe('FictionalGiven');
  });

  it('never generates the Chinese surname Zhang for Japanese players', () => {
    const country = loadCountries().find((c) => c.id === 'country:jpn')!;
    const pool = loadNamePools()['country:jpn'];
    expect(pool.lastNames).not.toContain('Zhang');
    // Non-Chinese countries must not carry the Chinese surname either
    // (China/Hong Kong/Macau/Taiwan pools legitimately do).
    for (const countryId of ['country:kor', 'country:prk', 'country:mng']) {
      expect(loadNamePools()[countryId]?.lastNames ?? [], countryId).not.toContain('Zhang');
    }
    const rng = createRng('jpn-no-zhang');
    for (let i = 0; i < 500; i += 1) {
      expect(generatePersonName(country, pool, rng).lastName).not.toBe('Zhang');
    }
  });

  it.each([['country:bra', 0.03, 0.09], ['country:idn', 0.01, 0.05]] as const)(
    'occasionally uses a one-word football name for %s while retaining the full name',
    (countryId, minimum, maximum) => {
      const country = loadCountries().find((c) => c.id === countryId)!;
      // Measure the mononym roll using fictional names; real mononyms are rejected.
      const pool = { ...loadNamePools()[countryId], firstNames: ['FictionalGiven', 'InventedGiven'] };
      const rng = createRng(`mononyms-${countryId}`);
      let mononyms = 0;
      for (let i = 0; i < 4000; i += 1) {
        const name = generatePersonName(country, pool, rng);
        if (!name.displayName.includes(' ')) {
          mononyms += 1;
          expect(name.displayName).toBe(name.firstName);
          expect(name.fullName).toContain(name.lastName);
        }
      }
      expect(mononyms / 4000).toBeGreaterThan(minimum);
      expect(mononyms / 4000).toBeLessThan(maximum);
    },
  );

  it.each(['country:vie', 'country:bra', 'country:por', 'country:esp', 'country:mex', 'country:arg'])(
    'occasionally generates four-part names for %s, keeping ordinary names dominant',
    (countryId) => {
      const country = loadCountries().find((c) => c.id === countryId)!;
      const pool = loadNamePools()[countryId];
      const rng = createRng(`four-parts-${countryId}`);
      let fourParts = 0;
      for (let i = 0; i < 2000; i += 1) {
        const name = generatePersonName(country, pool, rng);
        const parts = name.fullName.split(' ');
        expect(parts.length).toBeLessThanOrEqual(4);
        if (parts.length === 4) {
          fourParts += 1;
          expect(name.displayName).toBe(name.fullName);
          if (countryId === 'country:vie') expect(parts[0]).toBe(name.lastName);
        }
      }
      const rate = fourParts / 2000;
      if (countryId === 'country:vie') {
        expect(rate).toBeGreaterThan(0.015);
        expect(rate).toBeLessThan(0.12);
      } else {
        expect(rate).toBeGreaterThan(0);
        expect(rate).toBeLessThan(0.02);
      }
    },
  );

  it('caps all seeded names at four words even with naturalization and hyphenation', () => {
    const pools = loadNamePools();
    const rng = createRng('all-country-name-lengths');
    for (const country of loadCountries()) {
      for (let i = 0; i < 100; i += 1) {
        const name = generatePersonName(country, pools[country.id], rng, {
          naturalized: true, hyphenatedSurnameChance: 1,
        });
        expect(name.fullName.split(/\s+/).length, `${country.id}: ${name.fullName}`).toBeLessThanOrEqual(4);
        expect(name.displayName.split(/\s+/).length).toBeLessThanOrEqual(4);
      }
    }
  });

  it.each(['country:eng', 'country:fra', 'country:ger', 'country:jpn', 'country:kor', 'country:chn', 'country:tha'])(
    'does not introduce mononyms or extra given names in %s',
    (countryId) => {
      const country = loadCountries().find((c) => c.id === countryId)!;
      const pool = loadNamePools()[countryId];
      const rng = createRng(`ordinary-names-${countryId}`);
      for (let i = 0; i < 1000; i += 1) {
        const name = generatePersonName(country, pool, rng);
        expect(pool.firstNames).toContain(name.firstName);
        expect(name.displayName).toContain(' ');
      }
    },
  );

  it('produces a full two-part display name and a full name', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:fra')!;
    const name = generatePersonName(country, pools[country.id], createRng('name-seed'));
    expect(name.fullName.length).toBeGreaterThan(0);
    expect(name.displayName).toBe(`${name.firstName} ${name.lastName}`);
    expect(name.displayName).not.toMatch(/^[A-Z]\./);
    expect(name.firstName.length).toBeGreaterThan(0);
    expect(name.lastName.length).toBeGreaterThan(0);
  });

  it('builds Vietnamese names in family-middle-given order', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((candidate) => candidate.id === 'country:vie')!;
    const pool = pools[country.id];

    for (let seed = 0; seed < 20; seed += 1) {
      const name = generatePersonName(country, pool, createRng(`vietnamese-name-${seed}`));
      const parts = name.fullName.split(' ');
      expect(parts.length).toBeGreaterThanOrEqual(3);
      expect(parts.length).toBeLessThanOrEqual(4);
      expect(parts[0]).toBe(name.lastName);
      expect(parts[1]).not.toBe(name.firstName);
      expect(name.fullName.endsWith(` ${name.firstName}`)).toBe(true);
      expect(name.displayName).toBe(name.fullName);
    }
  });

  it('keeps naturalized Vietnamese names family-first with a three-part display name', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((candidate) => candidate.id === 'country:vie')!;
    const name = generatePersonName(country, pools[country.id], createRng('vietnamese-naturalized'), {
      naturalized: true,
    });

    const parts = name.fullName.split(' ');
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe(name.lastName);
    expect(parts[3]).toBe(name.firstName);
    expect(name.displayName).toBe(`${name.lastName} ${parts[2]} ${name.firstName}`);
  });

  it.each(['country:mya', 'country:tpe', 'country:mac', 'country:hkg'] as const)(
    'builds three-part names for %s in family-middle-given order',
    (countryId) => {
      const countries = loadCountries();
      const pools = loadNamePools();
      const country = countries.find((candidate) => candidate.id === countryId)!;
      const pool = pools[country.id];

      for (let seed = 0; seed < 20; seed += 1) {
        const name = generatePersonName(country, pool, createRng(`${countryId}-name-${seed}`));
        const parts = name.fullName.split(' ');
        expect(parts).toHaveLength(3);
        expect(parts[0]).toBe(name.lastName);
        expect(parts[1]).not.toBe(name.firstName);
        expect(parts[1]).not.toBe(name.lastName);
        expect(parts[2]).toBe(name.firstName);
        expect(name.displayName).toBe(name.fullName);
        expect(name.displayName.split(' ')).toHaveLength(3);
      }

      const naturalized = generatePersonName(country, pool, createRng(`${countryId}-naturalized`), {
        naturalized: true,
      });
      const natParts = naturalized.fullName.split(' ');
      expect(natParts).toHaveLength(4);
      expect(naturalized.displayName).toBe(`${naturalized.lastName} ${natParts[2]} ${naturalized.firstName}`);
    },
  );

  it('can produce a long naturalized full name while keeping the display name short', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:bra')!;
    const name = generatePersonName(country, pools[country.id], createRng('naturalized-seed'), { naturalized: true });
    expect(name.fullName.split(' ').length).toBeGreaterThanOrEqual(2);
    expect([name.firstName, `${name.firstName} ${name.lastName}`]).toContain(name.displayName);
    expect(name.displayName).not.toMatch(/^[A-Z]\./);
  });

  it('generates valid non-empty names across all 25 new expansion nations', () => {
    const countries = loadCountries();
    const countryMap = new Map(countries.map((c) => [c.id, c]));
    const pools = loadNamePools();

    const new25ExpansionNations = [
      'country:aut', 'country:pol', 'country:ukr',
      'country:ecu', 'country:par', 'country:ven', 'country:per', 'country:bol',
      'country:can', 'country:pan', 'country:hon', 'country:jam', 'country:cuw', 'country:hai',
      'country:irn', 'country:uzb', 'country:qat', 'country:irq', 'country:uae', 'country:jor', 'country:oma',
      'country:cod', 'country:mli',
      'country:sol', 'country:ncl',
    ];

    for (const countryId of new25ExpansionNations) {
      const country = countryMap.get(countryId);
      expect(country, `Missing country in countryMap: ${countryId}`).toBeDefined();
      const pool = pools[countryId];
      expect(pool, `Missing name pool for ${countryId}`).toBeDefined();

      for (let i = 0; i < 10; i++) {
        const rng = createRng(`test-gen-${countryId}-${i}`);
        const name = generatePersonName(country!, pool, rng);
        expect(name.firstName.trim().length, `${countryId} empty firstName`).toBeGreaterThan(0);
        expect(name.lastName.trim().length, `${countryId} empty lastName`).toBeGreaterThan(0);
        expect(name.fullName.trim().length, `${countryId} empty fullName`).toBeGreaterThan(0);
        expect(name.displayName.trim().length, `${countryId} empty displayName`).toBeGreaterThan(0);
        expect(name.displayName).not.toMatch(/^[A-Z]\./);
      }
    }
  });

  it('uses realistic 3-tier hyphenated surname rates and excludes Spain, Latin America, Italy, Eastern Europe, and Asia (except Australia)', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const byId = new Map(countries.map((c) => [c.id, c]));

    for (const countryId of HYPHENATED_SURNAME_COUNTRIES) {
      const country = byId.get(countryId);
      expect(country, `Unknown country in HYPHENATED_SURNAME_COUNTRIES: ${countryId}`).toBeDefined();
      expect(pools[countryId]?.nameOrder).not.toBe('family-first');
      expect(supportsHyphenatedSurname(countryId, pools[countryId])).toBe(true);
    }

    // High tier (~14%): UK, Ireland, Anglophone Caribbean
    expect(hyphenatedSurnameChanceFor('country:eng')).toBe(0.14);
    expect(hyphenatedSurnameChanceFor('country:jam')).toBe(0.14);
    // Medium tier (~6%): USA, Canada, Australia, New Zealand
    expect(hyphenatedSurnameChanceFor('country:usa')).toBe(0.06);
    expect(hyphenatedSurnameChanceFor('country:aus')).toBe(0.06);
    expect(hyphenatedSurnameChanceFor('country:nzl')).toBe(0.06);
    // Low tier (~3%): Western/Nordic Europe, select Anglo/Franco Africa & Pacific
    expect(hyphenatedSurnameChanceFor('country:fra')).toBe(0.03);
    expect(hyphenatedSurnameChanceFor('country:ger')).toBe(0.03);
    expect(hyphenatedSurnameChanceFor('country:rsa')).toBe(0.03);
    expect(hyphenatedSurnameChanceFor('country:fij')).toBe(0.03);

    // Excluded (0%): Hispanic/Lusophone (space-separated, not hyphenated), Italy, Eastern Europe, Asia (non-AUS), Arab North Africa
    for (const excludedId of [
      'country:esp', 'country:bra', 'country:arg', 'country:mex', 'country:por',
      'country:ita', 'country:pol', 'country:jpn', 'country:kor', 'country:chn',
      'country:vie', 'country:ind', 'country:idn', 'country:egy', 'country:mar',
    ]) {
      expect(supportsHyphenatedSurname(excludedId, pools[excludedId]), excludedId).toBe(false);
      expect(hyphenatedSurnameChanceFor(excludedId, pools[excludedId]), excludedId).toBe(0);
    }
  });

  it('generates Callum Lewis-Potter style hyphenated surnames when enabled and skips when chance is 0', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const eng = countries.find((c) => c.id === 'country:eng')!;
    const engPool = pools[eng.id];

    const forced = generatePersonName(eng, engPool, createRng('hyphen-on'), {
      hyphenatedSurnameChance: 1,
    });
    const surnameParts = forced.lastName.split('-');
    expect(surnameParts).toHaveLength(2);
    expect(surnameParts[0]).not.toBe(surnameParts[1]);
    expect(forced.displayName).toBe(`${forced.firstName} ${forced.lastName}`);
    expect(forced.fullName).toBe(`${forced.firstName} ${forced.lastName}`);

    const cleanPool: NamePool = {
      countryId: 'country:eng',
      firstNames: ['Callum'],
      lastNames: ['Lewis', 'Potter'],
    };
    const disabled = generatePersonName(eng, cleanPool, createRng('hyphen-off'), {
      hyphenatedSurnameChance: 0,
    });
    expect(disabled.lastName).not.toContain('-');
  });

  it('never double-hyphenates existing hyphenated surnames or throws on single-surname pools', () => {
    const eng: Country = {
      id: 'country:eng',
      name: 'England',
      code: 'ENG',
      flagCode: 'gb-eng',
      confederation: 'UEFA',
      strength: 5,
    };
    const alreadyHyphenPool: NamePool = {
      countryId: 'country:eng',
      firstNames: ['Callum'],
      lastNames: ['Lewis-Potter', 'Smith-Rowe'],
    };
    const existing = generatePersonName(eng, alreadyHyphenPool, createRng('already-hyphen'), {
      hyphenatedSurnameChance: 1,
    });
    expect(existing.lastName.split('-')).toHaveLength(2);

    const singlePool: NamePool = {
      countryId: 'country:eng',
      firstNames: ['Callum'],
      lastNames: ['Potter'],
    };
    const single = generatePersonName(eng, singlePool, createRng('single-surname'), {
      hyphenatedSurnameChance: 1,
    });
    expect(single.lastName).toBe('Potter');
  });

  it('does not append a third surname to naturalized players who already get a hyphenated surname', () => {
    const countries = loadCountries();
    const eng = countries.find((c) => c.id === 'country:eng')!;
    const cleanEngPool: NamePool = {
      countryId: eng.id,
      firstNames: ['Callum'],
      lastNames: ['Lewis', 'Potter', 'Walker'],
    };
    const nat = generatePersonName(eng, cleanEngPool, createRng('nat-hyphen'), {
      naturalized: true,
      hyphenatedSurnameChance: 1,
    });
    expect(nat.lastName).toContain('-');
    expect(nat.fullName).toBe(`${nat.firstName} ${nat.lastName}`);
    expect(nat.displayName).toBe(`${nat.firstName} ${nat.lastName}`);
  });

  it('generates hyphenated surnames at realistic tier rates (England > Australia > France > Spain=0)', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const byId = new Map(countries.map((c) => [c.id, c]));

    const measureRate = (countryId: string, samples: number): number => {
      const country = byId.get(countryId)!;
      const cleanPool: NamePool = {
        ...pools[countryId],
        lastNames: pools[countryId].lastNames.filter((s) => !s.includes('-')),
      };
      const rng = createRng(`tier-rate-${countryId}`);
      let hyphenated = 0;
      for (let i = 0; i < samples; i += 1) {
        if (generatePersonName(country, cleanPool, rng).lastName.includes('-')) {
          hyphenated += 1;
        }
      }
      return hyphenated / samples;
    };

    const engRate = measureRate('country:eng', 1500);
    const ausRate = measureRate('country:aus', 1500);
    const fraRate = measureRate('country:fra', 1500);
    const espRate = measureRate('country:esp', 500);

    expect(engRate).toBeGreaterThanOrEqual(0.11);
    expect(engRate).toBeLessThanOrEqual(0.18);
    expect(ausRate).toBeGreaterThanOrEqual(0.04);
    expect(ausRate).toBeLessThanOrEqual(0.09);
    expect(fraRate).toBeGreaterThanOrEqual(0.015);
    expect(fraRate).toBeLessThanOrEqual(0.055);
    expect(espRate).toBe(0);
    expect(engRate).toBeGreaterThan(ausRate);
    expect(ausRate).toBeGreaterThan(fraRate);
  });
});
