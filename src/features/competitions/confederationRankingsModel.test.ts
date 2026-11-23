import { describe, expect, it } from 'vitest';
import type { Competition, CompetitionId } from '../../domain/types';
import type { LeagueCoefficientRow } from '../../sim/schedule/coefficients';
import { makeCompetition } from '../../test/fixtures';
import {
  computeSlotTotals,
  getConfederationTierMeta,
  getRowSlotTotal,
} from './confederationRankingsModel';

function makeCompetitionsRecord(list: Competition[]): Record<CompetitionId, Competition> {
  return Object.fromEntries(list.map((c) => [c.id, c])) as Record<CompetitionId, Competition>;
}

describe('getConfederationTierMeta', () => {
  it('resolves UEFA competition names, shortNames, clubCount, and qualifyingTies', () => {
    const competitions = makeCompetitionsRecord([
      makeCompetition({
        id: 'competition:uefa-champions-league',
        name: 'UEFA Champions League',
        shortName: 'Champions League',
        type: 'continental',
        countryId: null,
      }),
      makeCompetition({
        id: 'competition:uefa-europa-league',
        name: 'UEFA Europa League',
        shortName: 'Europa League',
        type: 'continental',
        countryId: null,
      }),
      makeCompetition({
        id: 'competition:uefa-conference-league',
        name: 'UEFA Conference League',
        shortName: 'Conference League',
        type: 'continental',
        countryId: null,
      }),
    ]);

    const tiers = getConfederationTierMeta('UEFA', competitions);
    expect(tiers).toHaveLength(3);
    expect(tiers[0]).toMatchObject({
      tier: 'c1',
      code: 'C1',
      competitionId: 'competition:uefa-champions-league',
      name: 'UEFA Champions League',
      shortName: 'Champions League',
      clubCount: 36,
      qualifyingTies: 7,
    });
    expect(tiers[0].competition?.id).toBe('competition:uefa-champions-league');
    expect(tiers[1]).toMatchObject({
      tier: 'c2',
      code: 'C2',
      competitionId: 'competition:uefa-europa-league',
      name: 'UEFA Europa League',
      shortName: 'Europa League',
      clubCount: 36,
      qualifyingTies: 8,
    });
    expect(tiers[2]).toMatchObject({
      tier: 'c3',
      code: 'C3',
      competitionId: 'competition:uefa-conference-league',
      name: 'UEFA Conference League',
      shortName: 'Conference League',
      clubCount: 36,
      qualifyingTies: 8,
    });
  });

  it('falls back cleanly to C1/C2/C3 labels when continental competitions are missing', () => {
    const tiers = getConfederationTierMeta('CONMEBOL', {});
    expect(tiers).toEqual([
      {
        tier: 'c1',
        code: 'C1',
        competitionId: null,
        name: 'C1',
        shortName: 'C1',
        competition: null,
        clubCount: 24,
        qualifyingTies: 4,
      },
      {
        tier: 'c2',
        code: 'C2',
        competitionId: null,
        name: 'C2',
        shortName: 'C2',
        competition: null,
        clubCount: 24,
        qualifyingTies: 4,
      },
      {
        tier: 'c3',
        code: 'C3',
        competitionId: null,
        name: 'C3',
        shortName: 'C3',
        competition: null,
        clubCount: 24,
        qualifyingTies: 4,
      },
    ]);
  });
});

describe('getRowSlotTotal and computeSlotTotals', () => {
  it('sums all six direct and qualifying slot counts for a single row', () => {
    expect(
      getRowSlotTotal({
        c1Direct: 3,
        c1Qual: 1,
        c2Direct: 2,
        c2Qual: 0,
        c3Direct: 1,
        c3Qual: 1,
      }),
    ).toBe(8);
  });

  it('computes column totals and grand total across rows', () => {
    const rows: LeagueCoefficientRow[] = [
      {
        rank: 1,
        competitionId: 'competition:eng-premier-league',
        competitionName: 'Premier League',
        countryId: 'country:eng',
        confederation: 'UEFA',
        seasonPoints: [{ year: 2025, points: 100 }],
        totalPoints: 100,
        slots: { c1Direct: 3, c1Qual: 0, c2Direct: 3, c2Qual: 0, c3Direct: 2, c3Qual: 0 },
      },
      {
        rank: 2,
        competitionId: 'competition:tur-super-lig',
        competitionName: 'Süper Lig',
        countryId: 'country:tur',
        confederation: 'UEFA',
        seasonPoints: [{ year: 2025, points: 60 }],
        totalPoints: 60,
        slots: { c1Direct: 0, c1Qual: 1, c2Direct: 0, c2Qual: 1, c3Direct: 0, c3Qual: 1 },
      },
    ];

    expect(computeSlotTotals(rows)).toEqual({
      c1Direct: 3,
      c1Qual: 1,
      c2Direct: 3,
      c2Qual: 1,
      c3Direct: 2,
      c3Qual: 1,
      total: 11,
    });
  });

  it('returns all zeros for an empty row list', () => {
    expect(computeSlotTotals([])).toEqual({
      c1Direct: 0,
      c1Qual: 0,
      c2Direct: 0,
      c2Qual: 0,
      c3Direct: 0,
      c3Qual: 0,
      total: 0,
    });
  });
});
