import { describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';

describe('phase-1 performance', () => {
  it('creates a world and simulates one week within the interaction budget', () => {
    const createStart = performance.now();
    const game = createNewGame('perf-career');
    const createMs = performance.now() - createStart;

    const weekStart = performance.now();
    advanceWeek(game);
    const weekMs = performance.now() - weekStart;

    console.info(`createNewGame: ${createMs.toFixed(0)} ms; advanceWeek: ${weekMs.toFixed(0)} ms`);
    expect(weekMs).toBeLessThan(4_000);
  }, 120_000);
});
