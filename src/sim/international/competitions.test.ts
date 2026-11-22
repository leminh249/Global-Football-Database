import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import { buildDomesticSlots } from '../schedule/domestic';
import {
  getSummerTournamentsForYear,
  INTERNATIONAL_COMPETITIONS,
  REGIONAL_MEMBERSHIP,
} from './competitions';

describe('sim/international/competitions & FIFA Days calendar', () => {
  it('maps multi-year summer tournaments accurately across 2026-2030', () => {
    const y2026 = getSummerTournamentsForYear(2026).map((t) => t.competitionId);
    expect(y2026).toContain('competition:fifa-world-cup');
    expect(y2026).toContain('competition:aff-championship');
    expect(y2026).toContain('competition:waff-championship');
    expect(y2026).toContain('competition:saff-championship');
    expect(y2026).not.toContain('competition:afc-asian-cup');
    expect(y2026).not.toContain('competition:fifa-u20-world-cup');

    const y2027 = getSummerTournamentsForYear(2027).map((t) => t.competitionId);
    expect(y2027).toContain('competition:afc-asian-cup');
    expect(y2027).toContain('competition:caf-afcon');
    expect(y2027).toContain('competition:concacaf-gold-cup');
    expect(y2027).toContain('competition:fifa-u20-world-cup');
    expect(y2027).not.toContain('competition:fifa-world-cup');
    expect(y2027).not.toContain('competition:aff-championship');

    const y2028 = getSummerTournamentsForYear(2028).map((t) => t.competitionId);
    expect(y2028).toContain('competition:uefa-euro');
    expect(y2028).toContain('competition:conmebol-copa-america');
    expect(y2028).toContain('competition:ofc-nations-cup');
    expect(y2028).toContain('competition:aff-championship');

    const y2029 = getSummerTournamentsForYear(2029).map((t) => t.competitionId);
    expect(y2029).toContain('competition:caf-afcon');
    expect(y2029).toContain('competition:concacaf-gold-cup');
    expect(y2029).toContain('competition:fifa-u20-world-cup');
  });

  it('schedules all 46 domestic rounds while skipping the 4 FIFA break weeks', () => {
    const slots = buildDomesticSlots('competition:eng-championship', 2025, 46);
    expect(slots.length).toBe(46);
    const breakSet = new Set<number>(INTERNATIONAL_BREAK_WEEKS);
    for (const slot of slots) {
      expect(breakSet.has(slot.week)).toBe(false);
    }
  });

  it('validates all regional membership country IDs exist in countries.json', () => {
    const countryIds = new Set(loadCountries().map((c) => c.id));
    for (const [region, members] of Object.entries(REGIONAL_MEMBERSHIP)) {
      expect(members.length, `${region} has members`).toBeGreaterThanOrEqual(4);
      for (const id of members) {
        expect(countryIds.has(id), `${region} includes valid ${id}`).toBe(true);
      }
    }
    expect(INTERNATIONAL_COMPETITIONS.length).toBeGreaterThanOrEqual(18);
  });
});
