import { describe, expect, it } from 'vitest';
import { loadClubs } from '../../data/seedData';
import { makePlayer } from '../../test/fixtures';
import { createRng } from '../rng';
import { seedPreCareerHistory } from './history';

describe('seedPreCareerHistory', () => {
  it('adds prior seasons and transfer records for players aged 20+ and no history for younger players', () => {
    const clubs = loadClubs();
    const rng = createRng('history-seed');
    const older = seedPreCareerHistory(makePlayer({ birthDate: '1995-01-01' }), clubs, rng, 2025);
    expect(older.clubHistory.length).toBeGreaterThan(0);
    expect(older.clubHistory.every((h) => clubs.some((c) => c.id === h.clubId))).toBe(true);
    expect(older.transferHistory.length).toBeGreaterThan(0);
    expect(older.transferHistory.every((t) => t.fee >= 0)).toBe(true);

    const younger = seedPreCareerHistory(makePlayer({ birthDate: '2007-01-01' }), clubs, rng, 2025);
    expect(younger.clubHistory).toHaveLength(0);
    expect(younger.transferHistory).toHaveLength(0);
  });

  it('produces plausible, deterministic history entries with multi-year tenures', () => {
    const clubs = loadClubs();
    const player = makePlayer({ birthDate: '1990-05-05', nationalityId: 'country:england' });
    const a = seedPreCareerHistory(player, clubs, createRng('history-invariants'), 2025);
    const b = seedPreCareerHistory(player, clubs, createRng('history-invariants'), 2025);
    expect(a.clubHistory).toEqual(b.clubHistory);
    expect(a.transferHistory).toEqual(b.transferHistory);
    expect(a.clubHistory.length).toBeGreaterThan(0);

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

    // Verify transfer history reflects transfers between clubs
    for (const transfer of a.transferHistory) {
      expect(transfer.transferId).toBeDefined();
      expect(transfer.toClubId).toBeDefined();
      expect(clubs.some((club) => club.id === transfer.toClubId)).toBe(true);
    }
  });

  it('keeps entries chronological and ends at the most recent prior season', () => {
    const clubs = loadClubs();
    for (let seedIndex = 0; seedIndex < 20; seedIndex += 1) {
      const result = seedPreCareerHistory(
        makePlayer({ birthDate: '1995-01-01', nationalityId: 'country:england' }),
        clubs,
        createRng(`recent-history-${seedIndex}`),
        2025,
      );
      if (result.clubHistory.length === 0) {
        continue;
      }
      expect(result.clubHistory[result.clubHistory.length - 1].seasonId).toBe('season:2024-25');
      const years = result.clubHistory.map((entry) => Number(entry.seasonId.slice(7, 11)));
      expect(years).toEqual([...years].sort((a, b) => a - b));
    }
  });

  it('keeps goalkeeper career assists ultra-rare and zero when appearances are zero', () => {
    const clubs = loadClubs();
    let totalActiveSeasons = 0;
    let totalAssists = 0;

    for (let i = 0; i < 100; i += 1) {
      const keeper = seedPreCareerHistory(
        makePlayer({ birthDate: '1990-01-01', position: 'GK', nationalityId: 'country:england' }),
        clubs,
        createRng(`gk-history-${i}`),
        2025,
      );
      for (const entry of keeper.clubHistory) {
        expect(entry.goals).toBe(0);
        expect(entry.assists).toBeLessThanOrEqual(1);
        if (entry.appearances === 0) {
          expect(entry.assists).toBe(0);
        } else {
          totalActiveSeasons += 1;
          totalAssists += entry.assists;
        }
      }
    }

    expect(totalActiveSeasons).toBeGreaterThan(100);
    expect(totalAssists / totalActiveSeasons).toBeLessThan(0.12);
  });
});
