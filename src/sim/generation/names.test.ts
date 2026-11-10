import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generatePersonName } from './names';

describe('generatePersonName', () => {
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

  it('builds three-part Vietnamese names in family-middle-given order', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((candidate) => candidate.id === 'country:vie')!;
    const pool = pools[country.id];

    for (let seed = 0; seed < 20; seed += 1) {
      const name = generatePersonName(country, pool, createRng(`vietnamese-name-${seed}`));
      const parts = name.fullName.split(' ');
      expect(parts).toHaveLength(3);
      expect(parts[0]).toBe(name.lastName);
      expect(parts[1]).not.toBe(name.firstName);
      expect(parts[2]).toBe(name.firstName);
      expect(name.displayName).toBe(name.fullName);
      expect(name.displayName.split(' ')).toHaveLength(3);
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

  it('can produce a long naturalized full name while keeping the display name short', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:bra')!;
    const name = generatePersonName(country, pools[country.id], createRng('naturalized-seed'), { naturalized: true });
    expect(name.fullName.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(name.displayName).toBe(`${name.firstName} ${name.lastName}`);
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
      const country = countryMap.get(countryId as any);
      expect(country, `Missing country in countryMap: ${countryId}`).toBeDefined();
      const pool = pools[countryId as any];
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
});
