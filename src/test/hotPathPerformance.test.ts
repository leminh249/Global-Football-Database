import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { getAge } from '../domain/format';
import { currentSeason } from '../domain/selectors';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';
import { advanceOffseasonWeek, startNextSeason } from '../sim/season/offseason';

describe('season hot paths', () => {
  it('keeps injury history intact when weekly recovery decrements weeksOut', () => {
    const game = createNewGame('injury-weekly');
    const player = Object.values(game.players)[0];
    player.injury = { type: 'Hamstring', weeksOut: 3, occurredWeek: 0 };
    player.injuryHistory = [player.injury];
    advanceWeek(game);
    expect(player.injury?.weeksOut).toBe(2);
    expect(player.injuryHistory[0].weeksOut).toBe(3);
  }, 120_000);

  it('keeps injury history intact during off-season healing', () => {
    const game = createNewGame('injury-offseason');
    const player = Object.values(game.players)[0];
    player.injury = { type: 'Hamstring', weeksOut: 3, occurredWeek: 1 };
    player.injuryHistory = [player.injury];
    const season = currentSeason(game);
    season.phase = 'offseason';
    season.offseasonWeek = 0;
    advanceOffseasonWeek(game);
    expect(player.injury?.weeksOut).toBe(2);
    expect(player.injuryHistory[0].weeksOut).toBe(3);
  }, 120_000);

  it('computes ages without repeated string splitting', () => {
    const start = performance.now();
    for (let i = 0; i < 200_000; i += 1) {
      getAge('1985-04-12', '2026-07-01');
    }
    const elapsed = performance.now() - start;
    console.info(`200k getAge calls: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(200);
  }, 30_000);

  it('sorts the large player roster once per season rollover', () => {
    const game = createNewGame('hot-path-rollover');
    const season = currentSeason(game);
    season.phase = 'offseason';
    season.offseasonWeek = 0;
    for (let i = 0; i < 8; i += 1) advanceOffseasonWeek(game);

    const originalSort = Array.prototype.sort;
    let largeSorts = 0;
    Array.prototype.sort = function patchedSort(this: unknown[], ...args: Parameters<typeof originalSort>) {
      if (this.length > 10_000) largeSorts += 1;
      return originalSort.apply(this, args);
    };
    try {
      startNextSeason(game);
    } finally {
      Array.prototype.sort = originalSort;
    }
    console.info(`large sorts during rollover: ${largeSorts}`);
    expect(largeSorts).toBeLessThanOrEqual(2);
  }, 120_000);
});
