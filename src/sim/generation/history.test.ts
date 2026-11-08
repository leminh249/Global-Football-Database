import { describe, expect, it } from 'vitest';
import { loadClubs } from '../../data/seedData';
import { makePlayer } from '../../test/fixtures';
import { createRng } from '../rng';
import { seedPreCareerHistory } from './history';

describe('seedPreCareerHistory', () => {
  it('adds 0–3 prior seasons for players aged 24+ and no history for younger players', () => {
    const clubs = loadClubs();
    const rng = createRng('history-seed');
    const older = seedPreCareerHistory(makePlayer({ birthDate: '1995-01-01' }), clubs, rng, 2025);
    expect(older.clubHistory.length).toBeLessThanOrEqual(3);
    expect(older.clubHistory.every((h) => clubs.some((c) => c.id === h.clubId))).toBe(true);
    const younger = seedPreCareerHistory(makePlayer({ birthDate: '2008-01-01' }), clubs, rng, 2025);
    expect(younger.clubHistory).toHaveLength(0);
  });

  it('produces plausible, deterministic history entries', () => {
    const clubs = loadClubs();
    const player = makePlayer({ birthDate: '1990-05-05' });
    const a = seedPreCareerHistory(player, clubs, createRng('history-invariants'), 2025);
    const b = seedPreCareerHistory(player, clubs, createRng('history-invariants'), 2025);
    expect(a.clubHistory).toEqual(b.clubHistory);
    expect(a.clubHistory.length).toBeLessThanOrEqual(3);

    for (const entry of a.clubHistory) {
      expect(entry.seasonId).toMatch(/^season:\d{4}-\d{2}$/);
      expect(Number(entry.seasonId.slice(7, 11))).toBeLessThan(2025);
      expect(entry.appearances).toBeGreaterThanOrEqual(0);
      expect(entry.goals).toBeGreaterThanOrEqual(0);
      expect(entry.goals).toBeLessThanOrEqual(entry.appearances);
      expect(entry.assists).toBeGreaterThanOrEqual(0);
      expect(entry.assists).toBeLessThanOrEqual(entry.appearances);
      expect(entry.ratingSum).toBeDefined();
      if (entry.appearances > 0) {
        expect(entry.ratingSum!).toBeGreaterThanOrEqual(entry.appearances * 5.5);
        expect(entry.ratingSum!).toBeLessThanOrEqual(entry.appearances * 9.5);
      } else {
        expect(entry.ratingSum).toBe(0);
      }
      expect(clubs.some((club) => club.id === entry.clubId)).toBe(true);
    }

    expect(a.transferHistory).toEqual(player.transferHistory);
  });

  it('keeps entries chronological and always covers the most recent prior season', () => {
    const clubs = loadClubs();
    for (let seedIndex = 0; seedIndex < 50; seedIndex += 1) {
      const result = seedPreCareerHistory(makePlayer({ birthDate: '1995-01-01' }), clubs, createRng(`recent-history-${seedIndex}`), 2025);
      if (result.clubHistory.length === 0) {
        continue;
      }
      expect(result.clubHistory.some((entry) => entry.seasonId === 'season:2024-25')).toBe(true);
      const years = result.clubHistory.map((entry) => Number(entry.seasonId.slice(7, 11)));
      expect(years).toEqual([...years].sort((a, b) => a - b));
      const bySeason = new Map<string, string[]>();
      for (const entry of result.clubHistory) {
        const clubIds = bySeason.get(entry.seasonId) ?? [];
        clubIds.push(entry.clubId);
        bySeason.set(entry.seasonId, clubIds);
        expect(entry.ratingSum).toBeDefined();
        if (entry.appearances > 0) {
          expect(entry.ratingSum!).toBeGreaterThanOrEqual(entry.appearances * 5.5);
          expect(entry.ratingSum!).toBeLessThanOrEqual(entry.appearances * 9.5);
        } else {
          expect(entry.ratingSum).toBe(0);
        }
      }
      for (const clubIds of bySeason.values()) {
        expect(new Set(clubIds).size).toBe(clubIds.length);
      }
    }
  });
});
