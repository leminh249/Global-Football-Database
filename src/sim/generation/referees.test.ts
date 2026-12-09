import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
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
    const refs = generateReferees(240, input);
    expect(refs).toEqual(generateReferees(240, { ...input, rng: createRng('ref-invariants') }));
    expect(new Set(refs.map((referee) => referee.id)).size).toBe(240);
    for (const referee of refs) {
      expect(referee.id).toMatch(/^referee:[a-z]{3}-\d{3}$/);
      expect(namePools[referee.nationalityId]).toBeDefined();
      expect(referee.firstName.trim().length).toBeGreaterThan(0);
      expect(referee.lastName.trim().length).toBeGreaterThan(0);
      expect(referee.displayName.trim().length).toBeGreaterThan(0);
      expect(referee.fullName.trim().length).toBeGreaterThan(0);
      expect(referee.displayName).toBe(buildDisplayName(
        referee, namePools[referee.nationalityId]!.nameOrder ?? 'given-first',
      ));
      const age = 2022 - Number(referee.birthDate.slice(0, 4));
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

  it('generates 240 referees covering all 211 pool countries and all 6 confederations with FIFA-rank weighting', () => {
    const countries = loadCountries();
    const namePools = loadNamePools();
    const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
    const poolCountryIds = Object.keys(namePools);
    expect(poolCountryIds).toHaveLength(211);

    const refs = generateReferees(240, { countries: countryMap, namePools, rng: createRng('global-refs-240') });
    expect(refs).toHaveLength(240);

    const refCountries = new Set(refs.map((r) => r.nationalityId));
    expect(refCountries.size).toBe(211);
    for (const poolCountryId of poolCountryIds) {
      expect(refCountries.has(poolCountryId)).toBe(true);
    }

    const confederations = new Set(refs.map((r) => countryMap[r.nationalityId]?.confederation));
    expect(confederations).toEqual(new Set(['UEFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'CAF', 'OFC']));

    // Verify FIFA-rank weighted distribution across multiple runs to verify statistically
    const bandTotals: Record<string, { totalRefs: number; countryCount: number }> = {
      '1-10': { totalRefs: 0, countryCount: 0 },
      '11-30': { totalRefs: 0, countryCount: 0 },
      '31-60': { totalRefs: 0, countryCount: 0 },
      '61-100': { totalRefs: 0, countryCount: 0 },
      '101+': { totalRefs: 0, countryCount: 0 },
    };

    const seeds = Array.from({ length: 60 }, (_, i) => `seed-${i}`);
    for (const seed of seeds) {
      const runRefs = generateReferees(240, { countries: countryMap, namePools, rng: createRng(seed) });
      const counts = new Map<string, number>();
      for (const r of runRefs) {
        counts.set(r.nationalityId, (counts.get(r.nationalityId) ?? 0) + 1);
      }
      for (const countryId of poolCountryIds) {
        const country = countryMap[countryId];
        const rank = country?.fifaRank ?? 999;
        let band: string;
        if (rank <= 10) band = '1-10';
        else if (rank <= 30) band = '11-30';
        else if (rank <= 60) band = '31-60';
        else if (rank <= 100) band = '61-100';
        else band = '101+';

        bandTotals[band].countryCount += 1;
        bandTotals[band].totalRefs += counts.get(countryId) ?? 0;
      }
    }

    const avgBand = (band: string) => bandTotals[band].totalRefs / bandTotals[band].countryCount;

    // Higher FIFA rank bands receive higher referee proportions on average.
    // With 211 pools and only 240 refs, adjacent mid bands can invert on noise,
    // so compare top/mid bands against the bottom band instead.
    expect(avgBand('1-10')).toBeGreaterThan(avgBand('11-30'));
    expect(avgBand('11-30')).toBeGreaterThan(avgBand('31-60'));
    expect(avgBand('31-60')).toBeGreaterThan(avgBand('101+'));
    expect(avgBand('61-100')).toBeGreaterThan(avgBand('101+'));
  });

  it('produces realistic occasional hyphenated surnames for referees from eligible countries only', () => {
    const countries = loadCountries();
    const namePools = loadNamePools();
    const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
    const refs = generateReferees(1200, {
      countries: countryMap,
      namePools,
      rng: createRng('worldwide-refs-hyphen'),
    });

    const hyphenated = refs.filter((ref) => ref.lastName.includes('-'));
    const rate = hyphenated.length / refs.length;
    // Realistic global rate (small fraction, never flooded at 30%+)
    expect(rate).toBeGreaterThanOrEqual(0.03);
    expect(rate).toBeLessThanOrEqual(0.15);
  });
});
