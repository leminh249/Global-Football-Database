import { describe, expect, it } from 'vitest';
import { makeMatch, makePlayer } from '../../test/fixtures';
import { createRng } from '../rng';
import { aggregateBeforeSecondLeg, getMatchWinner, shouldPlayExtraTime, simulatePenaltyShootout } from './knockout';

const takers = Array.from({ length: 11 }, (_, i) => makePlayer({
  id: `player:taker-${i}`,
  position: i === 0 ? 'GK' : 'ST',
  attributes: { pace: 60, shooting: 75, passing: 60, dribbling: 70, defending: 40, physical: 65, goalkeeping: i === 0 ? 80 : 5, potential: 80 },
}));

describe('knockout helpers', () => {
  it('orients the first-leg aggregate for the second-leg home team', () => {
    const firstLeg = makeMatch({ homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    expect(aggregateBeforeSecondLeg(firstLeg, 'club:b')).toEqual({ home: 1, away: 2 });
    expect(aggregateBeforeSecondLeg(firstLeg, 'club:a')).toEqual({ home: 2, away: 1 });
  });

  it('plays extra time only when the aggregate is level', () => {
    expect(shouldPlayExtraTime({ home: 1, away: 1 })).toBe(true);
    expect(shouldPlayExtraTime({ home: 2, away: 1 })).toBe(false);
  });

  it('always resolves a shootout and records every kick', () => {
    for (let i = 0; i < 100; i += 1) {
      const result = simulatePenaltyShootout({
        homeClubId: 'club:a',
        awayClubId: 'club:b',
        homePlayers: takers,
        awayPlayers: takers,
        rng: createRng(`shootout-${i}`),
      });
      expect(result.homeScore).not.toBe(result.awayScore);
      expect([result.homeScore, result.awayScore].every((score) => score >= 0)).toBe(true);
      expect(result.events.filter((event) => event.type === 'penalty_shootout_goal' || event.type === 'penalty_shootout_miss').length).toBeGreaterThanOrEqual(6);
      expect(result.events.at(-1)?.type).toBe('penalty_shootout_end');
      expect([result.winnerClubId]).toContainEqual(expect.stringMatching(/^club:/));
    }
  });

  it('finds a winner from normal time or penalties', () => {
    expect(getMatchWinner(makeMatch({ homeScore: 2, awayScore: 1 }))).toBe('club:eng-arsenal');
    expect(getMatchWinner(makeMatch({ homeScore: 1, awayScore: 1, homePenaltyScore: 4, awayPenaltyScore: 3 }))).toBe('club:eng-arsenal');
    expect(getMatchWinner(makeMatch({ homeScore: 1, awayScore: 1, homePenaltyScore: null, awayPenaltyScore: null }))).toBeNull();
  });
});
