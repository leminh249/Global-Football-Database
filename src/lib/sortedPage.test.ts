import { describe, expect, it } from 'vitest';
import { sortedPage } from './sortedPage';

describe('sorted pages from large lists', () => {
  const rows = Array.from({ length: 1001 }, (_, i) => ({ id: i, score: (i * 37) % 19 }));
  const compare = (a: typeof rows[number], b: typeof rows[number]) => b.score - a.score;
  it.each([1, 2, 7, 21, 999])('matches stable full sorting on page %s without changing the input', page => {
    const original = [...rows];
    const safePage = Math.min(page, Math.ceil(rows.length / 50));
    expect(sortedPage(rows, compare, page, 50)).toEqual([...rows].sort(compare).slice((safePage - 1) * 50, safePage * 50));
    expect(rows).toEqual(original);
  });
  it('returns an empty page for an empty list', () => {
    expect(sortedPage([], compare, 1, 50)).toEqual([]);
  });
  it('selects the first page with far fewer comparisons than sorting every row', () => {
    let comparisons = 0;
    const large = Array.from({ length: 100_000 }, (_, i) => (i * 997) % 100_003);
    expect(sortedPage(large, (a, b) => { comparisons++; return a - b; }, 1, 50)).toEqual([...large].sort((a, b) => a - b).slice(0, 50));
    expect(comparisons).toBeLessThan(200_000);
  });
});
