import { describe, expect, it } from 'vitest';
import { makeCompetition, makeFixture } from '../../test/fixtures';
import type { Fixture } from '../../domain/types';
import {
  filterFixturesByRound,
  getCompetitionOptions,
  getRoundOptions,
  shouldShowRoundFilter,
} from './matchHistoryFilters';

const wc = makeCompetition({ id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup', type: 'international_tournament' });
const friendly = makeCompetition({ id: 'competition:friendly', name: 'International Friendlies', shortName: 'Friendlies', type: 'international_friendly' });

const ENG = 'nt:senior:country:eng';
const FRA = 'nt:senior:country:fra';

function fx(partial: Partial<Fixture>): Fixture {
  return makeFixture({ competitionId: wc.id, homeClubId: ENG, awayClubId: FRA, ...partial });
}

const wcFixtures: Fixture[] = [
  fx({ id: 'g1', stage: 'group_stage', round: 1, status: 'completed' }),
  fx({ id: 'g2', stage: 'group_stage', round: 2, status: 'completed' }),
  fx({ id: 'g3', stage: 'group_stage', round: 3, status: 'completed' }),
  fx({ id: 'r16', stage: 'round_of_16', round: 1, status: 'completed' }),
  fx({ id: 'qf', stage: 'quarter_final', round: 1, status: 'completed' }),
  fx({ id: 'f', stage: 'final', round: 1, status: 'completed' }),
];

describe('matchHistoryFilters', () => {
  it('builds numeric round options followed by knockout stage options', () => {
    expect(getRoundOptions(wcFixtures, wc)).toEqual([
      { value: '1', label: 'Round 1' },
      { value: '2', label: 'Round 2' },
      { value: '3', label: 'Round 3' },
      { value: 'round_of_16', label: 'Round of 16' },
      { value: 'quarter_final', label: 'Quarter-final' },
      { value: 'final', label: 'Final' },
    ]);
    expect(shouldShowRoundFilter(wcFixtures, wc)).toBe(true);
  });

  it('hides the round filter for a single-round competition like friendlies', () => {
    const friendlies = [
      fx({ id: 'fr1', competitionId: friendly.id, stage: 'group_stage', round: 1 }),
      fx({ id: 'fr2', competitionId: friendly.id, stage: 'group_stage', round: 1 }),
    ];
    expect(getRoundOptions(friendlies, friendly)).toEqual([{ value: '1', label: 'Round 1' }]);
    expect(shouldShowRoundFilter(friendlies, friendly)).toBe(false);
  });

  it('filters by numeric round and by knockout stage', () => {
    expect(filterFixturesByRound(wcFixtures, wc, '2').map((f) => f.id)).toEqual(['g2']);
    expect(filterFixturesByRound(wcFixtures, wc, 'quarter_final').map((f) => f.id)).toEqual(['qf']);
    expect(filterFixturesByRound(wcFixtures, wc, 'all')).toHaveLength(6);
  });

  it('lists only competitions present in the fixtures, sorted by name', () => {
    const fixtures = [
      ...wcFixtures,
      fx({ id: 'fr1', competitionId: friendly.id, stage: 'group_stage', round: 1 }),
    ];
    expect(getCompetitionOptions(fixtures, { [wc.id]: wc, [friendly.id]: friendly })).toEqual([
      { value: wc.id, label: 'FIFA World Cup' },
      { value: friendly.id, label: 'International Friendlies' },
    ]);
  });
});
