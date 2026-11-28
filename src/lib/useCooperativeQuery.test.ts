import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useCooperativeQuery } from './useCooperativeQuery';

afterEach(() => vi.useRealTimers());

it('runs small queries immediately and large queries between UI turns', async () => {
  vi.useFakeTimers();
  const query = function* () { yield; yield; return 42; };
  const { result } = renderHook(() => useCooperativeQuery(query, 0));
  expect(result.current).toEqual({ result: 0, pending: true });
  await act(async () => { await vi.runAllTimersAsync(); });
  expect(result.current).toEqual({ result: 42, pending: false });
});

it('cancels obsolete work when a newer filter arrives', async () => {
  vi.useFakeTimers();
  const slow = function* () { yield; yield; return 1; };
  const fast = function* () { yield* []; return 9; };
  const { result, rerender } = renderHook(({ query }) => useCooperativeQuery(query, 0), { initialProps: { query: slow as () => Generator<void, number> } });
  rerender({ query: fast });
  await act(async () => { await vi.runAllTimersAsync(); });
  expect(result.current).toEqual({ result: 9, pending: false });
});
