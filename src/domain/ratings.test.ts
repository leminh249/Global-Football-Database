import { describe, expect, it } from 'vitest';
import { makePlayer } from '../test/fixtures';
import { getAverageRating, getOverallRating, getPositionRating } from './ratings';

describe('ratings', () => {
  it('weights attributes by position', () => {
    const keeper = makePlayer({ position: 'GK', attributes: { pace: 40, shooting: 10, passing: 60, dribbling: 20, defending: 30, physical: 70, goalkeeping: 90, potential: 90 } });
    const striker = makePlayer({ position: 'ST', attributes: { pace: 90, shooting: 90, passing: 60, dribbling: 80, defending: 20, physical: 75, goalkeeping: 5, potential: 90 } });
    expect(getOverallRating(keeper)).toBeGreaterThan(70);
    expect(getOverallRating(striker)).toBeGreaterThan(75);
    expect(getPositionRating(striker, 'ST')).toBeGreaterThan(getPositionRating(striker, 'CB'));
  });

  it('computes average match ratings', () => {
    expect(getAverageRating({ appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0, minutes: 0, ratingSum: 0 })).toBe(0);
    expect(getAverageRating({ appearances: 2, goals: 1, assists: 0, yellowCards: 0, redCards: 0, minutes: 180, ratingSum: 14.4 })).toBe(7.2);
  });
});
