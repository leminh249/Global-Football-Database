import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generatePersonName } from './names';

describe('generatePersonName', () => {
  it('produces a short display name and a full name', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:fra')!;
    const name = generatePersonName(country, pools[country.id], createRng('name-seed'));
    expect(name.fullName.length).toBeGreaterThan(0);
    expect(name.displayName.length).toBeLessThanOrEqual(20);
    expect(name.firstName.length).toBeGreaterThan(0);
    expect(name.lastName.length).toBeGreaterThan(0);
  });

  it('can produce a long naturalized full name while keeping the display name short', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:bra')!;
    const name = generatePersonName(country, pools[country.id], createRng('naturalized-seed'), { naturalized: true });
    expect(name.fullName.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(name.displayName.length).toBeLessThanOrEqual(20);
  });
});
