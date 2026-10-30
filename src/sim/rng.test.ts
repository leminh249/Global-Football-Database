import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

describe('createRng', () => {
  it('is deterministic for the same seed', () => {
    const a = createRng('test-seed');
    const b = createRng('test-seed');
    expect(Array.from({ length: 10 }, () => a.next())).toEqual(Array.from({ length: 10 }, () => b.next()));
  });

  it('supports integers, chances, picks, and weighted picks', () => {
    const rng = createRng('test-seed');
    for (let i = 0; i < 100; i += 1) {
      const n = rng.int(1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(['a', 'b']).toContain(rng.pick(['a', 'b']));
    expect(['a', 'b']).toContain(rng.weighted([{ value: 'a', weight: 1 }, { value: 'b', weight: 1 }]));
  });
});
