import { describe, expect, it } from 'vitest';
import {
  cn, formatBytes, formatDate, formatMoney, formatRating, getAge, getInitials, makeId, seasonIdFor,
} from './format';

describe('format', () => {
  it('formats money compactly in euros', () => {
    expect(formatMoney(42_000_000)).toBe('€42.0m');
    expect(formatMoney(90_000)).toBe('€90k');
    expect(formatMoney(0)).toBe('€0');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('formats dates and ages in English', () => {
    expect(formatDate('2026-08-15')).toBe('15 Aug 2026');
    expect(getAge('2001-04-18', '2026-10-29')).toBe(25);
  });

  it('formats ratings and initials', () => {
    expect(formatRating(7.44)).toBe('7.4');
    expect(getInitials('Paris Saint-Germain')).toBe('PSG');
    expect(getInitials('Arsenal')).toBe('ARS');
  });

  it('builds stable slugs and joins classes', () => {
    expect(makeId('club', 'Premier League', 'Arsenal')).toBe('club:premier-league-arsenal');
    expect(cn('a', false, 'b', undefined)).toBe('a b');
  });

  it('formats season IDs from the starting year', () => {
    expect(seasonIdFor(2025)).toBe('season:2025-26');
    expect(seasonIdFor(2029)).toBe('season:2029-30');
  });
});
