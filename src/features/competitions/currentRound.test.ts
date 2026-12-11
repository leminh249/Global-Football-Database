import { describe, expect, it } from 'vitest';
import { makeCompetition, makeFixture, makeSeason } from '../../test/fixtures';
import type { Fixture } from '../../domain/types';
import { getCurrentRoundValue } from './currentRound';

const league = makeCompetition({ id: 'competition:league', type: 'league', tier: 1 });
const cup = makeCompetition({ id: 'competition:cup', type: 'cup', tier: 1 });
const intl = makeCompetition({ id: 'competition:intl', type: 'international_tournament' });

function fx(partial: Partial<Fixture>): Fixture {
  return makeFixture({ competitionId: league.id, ...partial });
}

function seasonWith(fixtures: Fixture[]) {
  return makeSeason({ fixtures });
}

describe('getCurrentRoundValue', () => {
  it('returns the first league round that is not fully played', () => {
    const season = seasonWith([
      fx({ id: 'r1', round: 1, stage: null, status: 'completed' }),
      fx({ id: 'r2a', round: 2, stage: null, status: 'completed' }),
      fx({ id: 'r2b', round: 2, stage: null, status: 'scheduled' }),
      fx({ id: 'r3', round: 3, stage: null, status: 'scheduled' }),
    ]);
    expect(getCurrentRoundValue(season, league)).toBe('2');
  });

  it('returns round 1 before anything is played and the last round when the league is complete', () => {
    const notStarted = seasonWith([
      fx({ id: 'r1', round: 1, stage: null }),
      fx({ id: 'r2', round: 2, stage: null }),
    ]);
    expect(getCurrentRoundValue(notStarted, league)).toBe('1');

    const complete = seasonWith([
      fx({ id: 'r1', round: 1, stage: null, status: 'completed' }),
      fx({ id: 'r2', round: 2, stage: null, status: 'completed' }),
    ]);
    expect(getCurrentRoundValue(complete, league)).toBe('2');
  });

  it('moves from a finished group stage to the next unplayed knockout stage', () => {
    const season = seasonWith([
      fx({ id: 'g1', competitionId: intl.id, stage: 'group_stage', round: 1, status: 'completed' }),
      fx({ id: 'g2', competitionId: intl.id, stage: 'group_stage', round: 2, status: 'completed' }),
      fx({ id: 'g3', competitionId: intl.id, stage: 'group_stage', round: 3, status: 'scheduled' }),
    ]);
    expect(getCurrentRoundValue(season, intl)).toBe('3');

    const knockout = seasonWith([
      ...season.fixtures.map((f) => ({ ...f, status: 'completed' as const })),
      fx({ id: 'r16', competitionId: intl.id, stage: 'round_of_16', round: 1 }),
      fx({ id: 'qf', competitionId: intl.id, stage: 'quarter_final', round: 1 }),
    ]);
    expect(getCurrentRoundValue(knockout, intl)).toBe('round_of_16');
  });

  it('returns the final stage once a knockout competition is complete', () => {
    const season = seasonWith([
      fx({ id: 'sf', competitionId: cup.id, stage: 'semi_final', round: 1, status: 'completed' }),
      fx({ id: 'f', competitionId: cup.id, stage: 'final', round: 1, status: 'completed' }),
    ]);
    expect(getCurrentRoundValue(season, cup)).toBe('final');
  });

  it('returns null when the competition has no fixtures this season', () => {
    expect(getCurrentRoundValue(seasonWith([]), league)).toBeNull();
    expect(getCurrentRoundValue(seasonWith([fx({ id: 'x', competitionId: cup.id })]), league)).toBeNull();
  });
});
