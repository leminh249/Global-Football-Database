import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { FOOTBALL_POWERS } from '../../domain/constants';
import { buildDisplayName } from '../../domain/personName';
import { createRng } from '../rng';
import { generateReferees } from './referees';

describe('generateReferees', () => {
  it('creates the requested number with valid attributes', () => {
    const countries = loadCountries();
    const namePools = loadNamePools();
    const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
    const refs = generateReferees(60, { countries: countryMap, namePools, rng: createRng('ref-seed') });
    expect(refs).toHaveLength(60);
    expect(new Set(refs.map((r) => r.id)).size).toBe(60);
    expect(refs.every((r) => r.strictness >= 30 && r.strictness <= 95)).toBe(true);
    expect(refs.every((r) => r.matches === 0 && r.yellowCards === 0 && r.redCards === 0 && r.penalties === 0)).toBe(true);
  });

  it('satisfies the referee invariants and is deterministic', () => {
    const countries = loadCountries();
    const namePools = loadNamePools();
    const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
    const input = { countries: countryMap, namePools, rng: createRng('ref-invariants') };
    const refs = generateReferees(60, input);
    expect(refs).toEqual(generateReferees(60, { ...input, rng: createRng('ref-invariants') }));
    expect(new Set(refs.map((referee) => referee.id)).size).toBe(60);
    for (const referee of refs) {
      expect(referee.id).toMatch(/^referee:[a-z]{3}-\d{3}$/);
      expect(FOOTBALL_POWERS).toContain(referee.nationalityId);
      expect(referee.displayName).toBe(buildDisplayName(
        referee, namePools[referee.nationalityId]!.nameOrder ?? 'given-first',
      ));
      const age = 2025 - Number(referee.birthDate.slice(0, 4));
      expect(age).toBeGreaterThanOrEqual(28);
      expect(age).toBeLessThanOrEqual(55);
      expect(referee.strictness).toBeGreaterThanOrEqual(30);
      expect(referee.strictness).toBeLessThanOrEqual(95);
      expect(referee.consistency).toBeGreaterThanOrEqual(40);
      expect(referee.consistency).toBeLessThanOrEqual(95);
    }
    expect(() => generateReferees(-1, input)).toThrow(RangeError);
    expect(() => generateReferees(1.5, input)).toThrow(RangeError);
  });

  it('generates 150 referees covering all 39 football powers and all 6 confederations', () => {
    const countries = loadCountries();
    const namePools = loadNamePools();
    const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
    const refs = generateReferees(150, { countries: countryMap, namePools, rng: createRng('global-refs') });
    expect(refs).toHaveLength(150);
    const refCountries = new Set(refs.map((r) => r.nationalityId));
    expect(refCountries.size).toBe(39);
    const confederations = new Set(refs.map((r) => countryMap[r.nationalityId]?.confederation));
    expect(confederations).toEqual(new Set(['UEFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'CAF', 'OFC']));
  });
});
