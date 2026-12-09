import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import type { NationalTeam } from '../../domain/types';
import { ELITE_COACHING_NATIONS } from '../generation/staff';
import { foreignCoachSourceWeights, getNationalCoachPolicy } from './coachPolicy';

const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function teamFor(countryId: string, fifaRank: number): NationalTeam {
  return {
    id: `nt:senior:${countryId}`,
    countryId,
    tier: 'senior',
    active: true,
    fifaPoints: 1500,
    fifaRank,
    previousFifaRank: fifaRank,
    strengthTier: 'average',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
  };
}

describe('sim/international/coachPolicy', () => {
  it.each(['senior', 'u20'] as const)('rejects unlikely foreign sources for %s vacancies even in a small world', (tier) => {
    const host = 'country:smr';
    const limited = Object.fromEntries([host, 'country:mlt', 'country:vie'].map((id) => [id, countries[id]]));
    const team = { ...teamFor(host, 210), tier };
    expect(foreignCoachSourceWeights(team, limited, namePools)).toEqual([]);
    const malteseTeam = { ...teamFor('country:mlt', 170), tier };
    expect(foreignCoachSourceWeights(malteseTeam, limited, namePools)).toEqual([]);
  });

  it('uses researched overrides and confederation defaults', () => {
    expect(getNationalCoachPolicy(countries['country:bra']).foreignBias).toBe(0.05);
    expect(getNationalCoachPolicy(countries['country:vie']).foreignBias).toBe(0.85);
    expect(getNationalCoachPolicy(countries['country:jpn']).foreignBias).toBe(0);
    expect(getNationalCoachPolicy(countries['country:smr']).foreignBias).toBeGreaterThan(0);
  });

  it('limits Brazil foreign sources to elite coaching nations, never the host', () => {
    const weights = foreignCoachSourceWeights(teamFor('country:bra', 6), countries, namePools);
    expect(weights.length).toBeGreaterThan(0);
    expect(weights.every((w) => w.value !== 'country:bra')).toBe(true);
    expect(weights.every((w) => ELITE_COACHING_NATIONS.includes(w.value))).toBe(true);
  });

  it('weights Vietnam foreign coaches toward Korea/Japan', () => {
    const weights = foreignCoachSourceWeights(teamFor('country:vie', 95), countries, namePools);
    const kor = weights.find((w) => w.value === 'country:kor')?.weight ?? 0;
    const eng = weights.find((w) => w.value === 'country:eng')?.weight ?? 0;
    expect(kor).toBeGreaterThan(eng);
  });

  it.each(['country:vie', 'country:tha', 'country:idn'])(
    'includes regional and international sources for %s U20 staff',
    (countryId) => {
      const team = teamFor(countryId, countries[countryId].fifaRank ?? 211);
      const origins = foreignCoachSourceWeights({ ...team, tier: 'u20' }, countries, namePools)
        .map((candidate) => candidate.value);
      expect(origins).toEqual(expect.arrayContaining(['country:kor', 'country:jpn', 'country:esp', 'country:bra']));
      expect(origins).not.toContain(countryId);
    },
  );
});
