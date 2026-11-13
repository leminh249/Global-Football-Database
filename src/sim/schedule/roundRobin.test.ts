import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import { generateRoundRobin } from './roundRobin';

const ids = Array.from({ length: 20 }, (_, i) => `club:test-${i}`);

describe('generateRoundRobin', () => {
  it('creates a complete double round robin with balanced home and away games', () => {
    const rounds = generateRoundRobin(ids, createRng('rr'));
    expect(rounds).toHaveLength(38);
    expect(rounds.every((round) => round.length === 10)).toBe(true);

    const games = new Map<string, number>();
    const home = new Map(ids.map((id) => [id, 0]));
    const away = new Map(ids.map((id) => [id, 0]));
    for (const round of rounds) {
      const seen = new Set<string>();
      for (const pair of round) {
        expect(seen.has(pair.homeClubId)).toBe(false);
        expect(seen.has(pair.awayClubId)).toBe(false);
        seen.add(pair.homeClubId);
        seen.add(pair.awayClubId);
        const key = [pair.homeClubId, pair.awayClubId].sort().join('|');
        games.set(key, (games.get(key) ?? 0) + 1);
        home.set(pair.homeClubId, home.get(pair.homeClubId)! + 1);
        away.set(pair.awayClubId, away.get(pair.awayClubId)! + 1);
      }
    }
    expect(games.size).toBe(190);
    expect([...games.values()].every((count) => count === 2)).toBe(true);
    expect([...home.values()].every((count) => count === 19)).toBe(true);
    expect([...away.values()].every((count) => count === 19)).toBe(true);
  });

  it('is deterministic and rejects fewer than 2 clubs', () => {
    expect(generateRoundRobin(ids, createRng('same'))).toEqual(generateRoundRobin(ids, createRng('same')));
    expect(() => generateRoundRobin(['club:only-one'], createRng('one'))).toThrow();
  });

  it('supports odd and even club counts from 3 to 24 without emitting bye IDs', () => {
    for (const [count, expectedRounds, expectedFixturesPerRound] of [
      [3, 6, 1],
      [19, 38, 9],
      [24, 46, 12],
    ] as const) {
      const clubIds = Array.from({ length: count }, (_, i) => `club:test-${i}`);
      const clubSet = new Set(clubIds);
      const rounds = generateRoundRobin(clubIds, createRng(`rr-${count}`));
      expect(rounds).toHaveLength(expectedRounds);
      expect(rounds.every((round) => round.length === expectedFixturesPerRound)).toBe(true);

      const games = new Map<string, number>();
      const home = new Map(clubIds.map((id) => [id, 0]));
      const away = new Map(clubIds.map((id) => [id, 0]));
      for (const round of rounds) {
        const seen = new Set<string>();
        for (const pair of round) {
          expect(clubSet.has(pair.homeClubId)).toBe(true);
          expect(clubSet.has(pair.awayClubId)).toBe(true);
          expect(pair.homeClubId).not.toBe(pair.awayClubId);
          expect(seen.has(pair.homeClubId)).toBe(false);
          expect(seen.has(pair.awayClubId)).toBe(false);
          seen.add(pair.homeClubId);
          seen.add(pair.awayClubId);
          const key = [pair.homeClubId, pair.awayClubId].sort().join('|');
          games.set(key, (games.get(key) ?? 0) + 1);
          home.set(pair.homeClubId, home.get(pair.homeClubId)! + 1);
          away.set(pair.awayClubId, away.get(pair.awayClubId)! + 1);
        }
      }
      expect(games.size).toBe((count * (count - 1)) / 2);
      expect([...games.values()].every((total) => total === 2)).toBe(true);
      expect([...home.values()].every((total) => total === count - 1)).toBe(true);
      expect([...away.values()].every((total) => total === count - 1)).toBe(true);
    }
  });
});
