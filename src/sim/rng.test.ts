import { describe, expect, it } from 'vitest';
import { createRng, weightedPick } from './rng';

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

  it('matches weighted draws without a mapped list', () => {
    const items = [
      { value: 'a', weight: 0 },
      { value: 'b', weight: 2 },
      { value: 'c', weight: -1 },
      { value: 'd', weight: 3 },
    ];
    const expectedRng = createRng('weighted-parity');
    const actualRng = createRng('weighted-parity');

    const expected = Array.from({ length: 100 }, () => expectedRng.weighted(items));
    const actual = Array.from({ length: 100 }, () => weightedPick(actualRng, items, (item) => item.weight).value);

    expect(actual).toEqual(expected);
  });

  it('throws before consuming randomness when no weight is positive', () => {
    const rng = createRng('weighted-empty');
    const reference = createRng('weighted-empty');
    const items = [{ weight: 0 }, { weight: -1 }];

    expect(() => weightedPick(rng, items, (item) => item.weight)).toThrow(RangeError);
    expect(rng.next()).toBe(reference.next());
  });
});

