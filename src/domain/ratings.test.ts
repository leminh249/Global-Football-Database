import { describe, expect, it } from 'vitest';
import { makePlayer } from '../test/fixtures';
import {
  calculateMatchPlayerRating,
  clubBaseOverall,
  expectedReputationForOverall,
  getAverageRating,
  getOverallRating,
  getPositionRating,
} from './ratings';

describe('ratings', () => {
  it('weights attributes by position', () => {
    const keeper = makePlayer({ position: 'GK', attributes: { pace: 40, shooting: 10, passing: 60, dribbling: 20, defending: 30, physical: 70, goalkeeping: 90, potential: 90 } });
    const striker = makePlayer({ position: 'ST', attributes: { pace: 90, shooting: 90, passing: 60, dribbling: 80, defending: 20, physical: 75, goalkeeping: 5, potential: 90 } });
    expect(getOverallRating(keeper)).toBeGreaterThan(70);
    expect(getOverallRating(striker)).toBeGreaterThan(75);
    expect(getPositionRating(striker, 'ST')).toBeGreaterThan(getPositionRating(striker, 'CB'));
  });

  it('uses a precomputed overall rating consistently', () => {
    const player = makePlayer({ position: 'CM', secondaryPositions: ['DM'] });
    const overall = getOverallRating(player);

    for (const position of ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'] as const) {
      expect(getPositionRating(player, position, overall)).toBe(getPositionRating(player, position));
    }
    expect(getPositionRating(player, 'CM', overall + 10)).toBe(overall + 10);
  });

  it('computes average match ratings', () => {
    expect(getAverageRating({ appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0, minutes: 0, ratingSum: 0 })).toBe(0);
    expect(getAverageRating({ appearances: 2, goals: 1, assists: 0, yellowCards: 0, redCards: 0, minutes: 180, ratingSum: 14.4 })).toBe(7.2);
  });

  it('computes Sofascore-inspired match ratings with 6.5 baseline and position-aware adjustments', () => {
    const striker = makePlayer({ position: 'ST' });
    const defender = makePlayer({ position: 'CB' });
    const keeper = makePlayer({ position: 'GK' });

    const baseline = calculateMatchPlayerRating({
      player: striker,
      minutesPlayed: 90,
      duration: 90,
      goals: 0,
      assists: 0,
      penaltyMisses: 0,
      yellowCards: 0,
      redCards: 0,
      teamGoals: 1,
      opponentGoals: 1,
      teamPossession: 50,
      teamXg: 1.0,
      opponentShotsOnTarget: 3,
      rngRoll: 0.5,
    });
    expect(baseline).toBeGreaterThanOrEqual(6.3);
    expect(baseline).toBeLessThanOrEqual(6.8);

    const strikerGoal = calculateMatchPlayerRating({
      player: striker,
      minutesPlayed: 90,
      duration: 90,
      goals: 1,
      assists: 0,
      penaltyMisses: 0,
      yellowCards: 0,
      redCards: 0,
      teamGoals: 1,
      opponentGoals: 1,
      teamPossession: 50,
      teamXg: 1.0,
      opponentShotsOnTarget: 3,
      rngRoll: 0.5,
    });
    const defenderGoal = calculateMatchPlayerRating({
      player: defender,
      minutesPlayed: 90,
      duration: 90,
      goals: 1,
      assists: 0,
      penaltyMisses: 0,
      yellowCards: 0,
      redCards: 0,
      teamGoals: 1,
      opponentGoals: 1,
      teamPossession: 50,
      teamXg: 1.0,
      opponentShotsOnTarget: 3,
      rngRoll: 0.5,
    });
    expect(strikerGoal).toBeGreaterThan(baseline);
    expect(defenderGoal).toBeGreaterThan(strikerGoal);

    const keeperCleanSheetAndSaves = calculateMatchPlayerRating({
      player: keeper,
      minutesPlayed: 90,
      duration: 90,
      goals: 0,
      assists: 0,
      penaltyMisses: 0,
      yellowCards: 0,
      redCards: 0,
      teamGoals: 2,
      opponentGoals: 0,
      teamPossession: 50,
      teamXg: 1.5,
      opponentShotsOnTarget: 6,
      rngRoll: 0.5,
    });
    expect(keeperCleanSheetAndSaves).toBeGreaterThanOrEqual(7.5);

    const redCardAndMissedPen = calculateMatchPlayerRating({
      player: striker,
      minutesPlayed: 60,
      duration: 90,
      goals: 0,
      assists: 0,
      penaltyMisses: 1,
      yellowCards: 0,
      redCards: 1,
      teamGoals: 0,
      opponentGoals: 3,
      teamPossession: 40,
      teamXg: 0.4,
      opponentShotsOnTarget: 7,
      rngRoll: 0.5,
    });
    expect(redCardAndMissedPen).toBeLessThan(5.5);
  });

  it('maps club reputation to EA FC base OVR and inverts cleanly', () => {
    expect(clubBaseOverall(25)).toBeCloseTo(35, 5);
    expect(clubBaseOverall(60)).toBeCloseTo(58.8, 5);
    expect(clubBaseOverall(98)).toBeCloseTo(84.64, 5);
    for (const rep of [25, 45, 65, 80, 98]) {
      expect(expectedReputationForOverall(clubBaseOverall(rep))).toBeCloseTo(rep, 5);
    }
  });
});
