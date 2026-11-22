import { describe, expect, it } from 'vitest';
import { makeFixture, makeMatch } from '../../test/fixtures';
import {
  formatMatchScore,
  getClubFixtureOutcome,
  getClubScoreBadgeClasses,
} from './scoreFormat';

describe('scoreFormat', () => {
  it('formats 90-minute, AET, and penalty shootout scores', () => {
    const regular = makeMatch({ homeScore: 2, awayScore: 1, duration: 90 });
    expect(formatMatchScore(regular)).toEqual({ score: '2–1', suffix: null, display: '2–1' });

    const extraTime = makeMatch({ homeScore: 3, awayScore: 2, duration: 120 });
    expect(formatMatchScore(extraTime)).toEqual({ score: '3–2', suffix: 'AET', display: '3–2 AET' });

    const pens = makeMatch({
      homeScore: 1,
      awayScore: 1,
      duration: 120,
      homePenaltyScore: 5,
      awayPenaltyScore: 4,
    });
    expect(formatMatchScore(pens)).toEqual({
      score: '1–1',
      suffix: '5–4 pens',
      display: '1–1 (5–4 pens)',
    });
  });

  it('determines win/draw/loss including penalty shootouts and maps to green/yellow/red badges', () => {
    const fixture = makeFixture({
      homeClubId: 'club:a',
      awayClubId: 'club:b',
      status: 'completed',
      homeScore: 1,
      awayScore: 1,
    });
    const penMatch = makeMatch({
      homeClubId: 'club:a',
      awayClubId: 'club:b',
      homeScore: 1,
      awayScore: 1,
      duration: 120,
      homePenaltyScore: 4,
      awayPenaltyScore: 2,
    });

    expect(getClubFixtureOutcome('club:a', fixture, null)).toBe('draw');
    expect(getClubFixtureOutcome('club:a', fixture, penMatch)).toBe('win');
    expect(getClubFixtureOutcome('club:b', fixture, penMatch)).toBe('loss');

    expect(getClubScoreBadgeClasses('win')).toContain('bg-[#15803d]');
    expect(getClubScoreBadgeClasses('draw')).toContain('bg-[#facc15]');
    expect(getClubScoreBadgeClasses('loss')).toContain('bg-[#dc2626]');
  });
});
