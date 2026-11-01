import { describe, expect, it } from 'vitest';
import { getEuropeanDate, getMidweekWeeks, getWeekDate } from './calendar';

describe('calendar', () => {
  it('anchors week 1 on Saturday 9 August 2025', () => {
    expect(getWeekDate(2025, 1, 'weekend')).toBe('2025-08-09');
    expect(getWeekDate(2025, 4, 'weekend')).toBe('2025-08-30');
    expect(getWeekDate(2025, 4, 'midweek')).toBe('2025-08-27');
    expect(getEuropeanDate(2025, 3, 'tue')).toBe('2025-08-19');
    expect(getEuropeanDate(2025, 3, 'wed')).toBe('2025-08-20');
  });

  it('uses the required midweek rounds per competition', () => {
    expect(getMidweekWeeks('competition:eng-premier-league')).toEqual([4, 8, 12, 16]);
    expect(getMidweekWeeks('competition:eng-championship')).toHaveLength(12);
    expect(getMidweekWeeks('competition:esp-laliga-hypermotion')).toHaveLength(8);
    expect(getMidweekWeeks('competition:ita-serie-b')).toEqual([5, 9, 13, 17]);
    expect(getMidweekWeeks('competition:ger-bundesliga')).toEqual([]);
  });
});
