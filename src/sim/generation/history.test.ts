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
      expect(clubs.some((club) => club.id === entry.clubId)).toBe(true);
    }

    expect(a.transferHistory).toEqual(player.transferHistory);
  });
});
