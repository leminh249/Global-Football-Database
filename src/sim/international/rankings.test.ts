import { describe, expect, it } from 'vitest';
import {
  calculateFifaPointDelta,
  getMatchImportanceWeight,
  recalculateAllFifaRanks,
  seedFifaPoints,
  updateFifaRankingsForMatch,
} from './rankings';
import type { Country, GameState, NationalTeam } from '../../domain/types';

function makeCountry(id: string, name: string, fifaRank: number): Country {
  return {
    id,
    name,
    code: id.slice(-2),
    flagCode: id.slice(-2),
    confederation: 'AFC',
    strength: 3,
    fifaRank,
  };
}

function makeNt(countryId: string, fifaRank: number, fifaPoints: number): NationalTeam {
  return {
    id: `nt:senior:${countryId}`,
    countryId,
    tier: 'senior',
    active: true,
    fifaPoints,
    fifaRank,
    previousFifaRank: fifaRank,
    strengthTier: fifaRank <= 30 ? 'strong' : fifaRank <= 100 ? 'average' : 'weak',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
  };
}

describe('sim/international/rankings', () => {
  it('seeds FIFA points monotonically from rank 1 to 211', () => {
    const p1 = seedFifaPoints(1);
    const p50 = seedFifaPoints(50);
    const p211 = seedFifaPoints(211);
    expect(p1).toBeGreaterThan(1800);
    expect(p1).toBeGreaterThan(p50);
    expect(p50).toBeGreaterThan(p211);
    expect(p211).toBeGreaterThanOrEqual(750);
  });

  it('returns correct FIFA importance weights', () => {
    expect(getMatchImportanceWeight('international_friendly', null)).toBe(10);
    expect(getMatchImportanceWeight('international_nations_league', 'group_stage')).toBe(15);
    expect(getMatchImportanceWeight('international_nations_league', 'semi_final')).toBe(25);
    expect(getMatchImportanceWeight('international_nations_league', 'final')).toBe(25);
    expect(getMatchImportanceWeight('international_qualifier', 'group_stage')).toBe(25);
    expect(getMatchImportanceWeight('international_regional', 'final')).toBe(25);
    expect(getMatchImportanceWeight('international_tournament', 'group_stage', false)).toBe(35);
    expect(getMatchImportanceWeight('international_tournament', 'quarter_final', false)).toBe(40);
    expect(getMatchImportanceWeight('international_tournament', 'group_stage', true)).toBe(50);
    expect(getMatchImportanceWeight('international_tournament', 'final', true)).toBe(60);
    expect(getMatchImportanceWeight('international_u20', 'group_stage')).toBe(0);
    expect(getMatchImportanceWeight('international_u20', 'final')).toBe(0);
  });

  it('never moves FIFA points for U20 competition types, even between senior teams', () => {
    const c1 = makeCountry('country:aaa', 'Team A', 1);
    const c2 = makeCountry('country:bbb', 'Team B', 2);
    const nt1 = makeNt('country:aaa', 1, 1500);
    const nt2 = makeNt('country:bbb', 2, 1495);
    const state = {
      countries: { [c1.id]: c1, [c2.id]: c2 },
      nationalTeams: { [nt1.id]: nt1, [nt2.id]: nt2 },
    } as unknown as GameState;

    updateFifaRankingsForMatch(
      state,
      nt1.id,
      nt2.id,
      0,
      5,
      null,
      null,
      'international_u20',
      'group_stage',
      false,
    );

    expect(state.nationalTeams![nt1.id].fifaPoints).toBe(1500);
    expect(state.nationalTeams![nt2.id].fifaPoints).toBe(1495);
    expect(state.nationalTeams![nt1.id].fifaRank).toBe(1);
    expect(state.nationalTeams![nt2.id].fifaRank).toBe(2);
  });

  it('awards more points to underdog beating favorite and protects knockout losers', () => {
    const underdogGain = calculateFifaPointDelta(1200, 1800, 'win', 50, false);
    const favoriteGain = calculateFifaPointDelta(1800, 1200, 'win', 50, false);
    expect(underdogGain).toBeGreaterThan(favoriteGain);
    expect(underdogGain).toBeGreaterThan(35);

    const knockoutLoss = calculateFifaPointDelta(1700, 1500, 'loss', 60, true);
    expect(knockoutLoss).toBe(0);

    const groupLoss = calculateFifaPointDelta(1700, 1500, 'loss', 50, false);
    expect(groupLoss).toBeLessThan(0);
  });

  it('updates FIFA points, re-sorts ranks, syncs country.fifaRank, and updates strengthTier', () => {
    const c1 = makeCountry('country:aaa', 'Team A', 1);
    const c2 = makeCountry('country:bbb', 'Team B', 2);
    const nt1 = makeNt('country:aaa', 1, 1500);
    const nt2 = makeNt('country:bbb', 2, 1495);

    const state = {
      countries: { [c1.id]: c1, [c2.id]: c2 },
      nationalTeams: { [nt1.id]: nt1, [nt2.id]: nt2 },
    } as unknown as GameState;

    updateFifaRankingsForMatch(
      state,
      nt1.id,
      nt2.id,
      0,
      2,
      null,
      null,
      'international_qualifier',
      'group_stage',
      false,
    );

    expect(state.nationalTeams![nt2.id].fifaPoints).toBeGreaterThan(state.nationalTeams![nt1.id].fifaPoints);
    expect(state.nationalTeams![nt2.id].fifaRank).toBe(1);
    expect(state.nationalTeams![nt2.id].previousFifaRank).toBe(2);
    expect(state.nationalTeams![nt1.id].fifaRank).toBe(2);
    expect(state.countries['country:bbb'].fifaRank).toBe(1);
    expect(state.countries['country:aaa'].fifaRank).toBe(2);
  });

  it('recalculates strengthTier when crossing rank 30 / 100', () => {
    const countries: Record<string, Country> = {};
    const nationalTeams: Record<string, NationalTeam> = {};
    for (let i = 1; i <= 35; i += 1) {
      const cid = `country:t${String(i).padStart(3, '0')}`;
      countries[cid] = makeCountry(cid, `Team ${i}`, i);
      nationalTeams[`nt:senior:${cid}`] = makeNt(cid, i, 2000 - i * 10);
    }
    // Boost team 32 above team 30
    nationalTeams['nt:senior:country:t032'].fifaPoints = 1715;
    const state = { countries, nationalTeams } as unknown as GameState;

    recalculateAllFifaRanks(state);

    expect(nationalTeams['nt:senior:country:t032'].fifaRank).toBeLessThanOrEqual(30);
    expect(nationalTeams['nt:senior:country:t032'].strengthTier).toBe('strong');
  });
});
