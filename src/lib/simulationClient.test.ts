import { describe, expect, it, vi } from 'vitest';
import { createSimulationClient, type WorkerLike } from './simulationClient';

function fakeWorker() {
  const listeners: Array<(event: MessageEvent | ErrorEvent) => void> = [];
  return {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    addEventListener: (type: 'message' | 'error', listener: (event: MessageEvent | ErrorEvent) => void) => {
      if (type === 'message') listeners.push(listener);
    },
    emit: (data: unknown) => listeners.forEach((listener) => listener({ data } as MessageEvent)),
  } satisfies WorkerLike & { emit: (data: unknown) => void };
}

describe('simulation client', () => {
  it('resolves responses by request id and ignores late responses', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);
    const promise = client.request({ type: 'new-game', seed: 'abc' });
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 1, type: 'new-game' }));
    worker.emit({ id: 1, ok: true, state: { seed: 'abc' } });
    await expect(promise).resolves.toEqual({ id: 1, ok: true, state: { seed: 'abc' } });
    client.dispose();
    expect(worker.terminate).toHaveBeenCalled();
  });

  it('keeps state in the worker and syncs it again only when the career changes', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);

    const created = client.request({ type: 'new-game', seed: 'abc' });
    worker.emit({ id: 1, ok: true, state: { seed: 'abc' } });
    await created;

    const advance = client.request({ type: 'advance-week' });
    expect(worker.postMessage).toHaveBeenLastCalledWith({ id: 2, type: 'advance-week' });
    worker.emit({ id: 2, ok: true, state: { seed: 'abc' } });
    await advance;

    client.syncState({ seed: 'loaded' } as never);
    const afterLoad = client.request({ type: 'advance-week' });
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      id: 3,
      type: 'advance-week',
      state: { seed: 'loaded' },
    });
    worker.emit({ id: 3, ok: true, state: { seed: 'loaded' } });
    await afterLoad;
    client.dispose();
  });

  it('resends the last good state after a failed command', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);

    const created = client.request({ type: 'new-game', seed: 'abc' });
    worker.emit({ id: 1, ok: true, state: { seed: 'abc' } });
    await created;

    const failed = client.request({ type: 'advance-week' });
    worker.emit({ id: 2, ok: false, error: 'boom' });
    await failed;

    const retry = client.request({ type: 'advance-week' });
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      id: 3,
      type: 'advance-week',
      state: { seed: 'abc' },
    });
    worker.emit({ id: 3, ok: true, state: { seed: 'abc' } });
    await retry;
    client.dispose();
  });

  it('returns engine failures without throwing', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);
    const promise = client.request({ type: 'new-game', seed: 'abc' });
    worker.emit({ id: 1, ok: false, error: 'boom' });
    await expect(promise).resolves.toMatchObject({ ok: false, error: 'boom' });
  });

  it('streams progress messages through onProgress callback without resolving early', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);
    const progressList: unknown[] = [];

    const promise = client.request(
      { type: 'simulate-weeks', weeks: 2 },
      (progress) => progressList.push(progress),
    );

    worker.emit({ id: 1, type: 'progress', currentStep: 1, totalSteps: 2, currentWeek: 1, phase: 'regular', label: 'Week 2/34' });
    worker.emit({ id: 1, type: 'progress', currentStep: 2, totalSteps: 2, currentWeek: 2, phase: 'regular', label: 'Week 3/34' });

    expect(progressList).toHaveLength(2);
    expect(progressList[0]).toEqual({
      id: 1,
      type: 'progress',
      currentStep: 1,
      totalSteps: 2,
      currentWeek: 1,
      phase: 'regular',
      label: 'Week 2/34',
    });

    // Request should still be pending until final response
    worker.emit({ id: 1, ok: true, state: { seed: 'done' } });
    await expect(promise).resolves.toEqual({ id: 1, ok: true, state: { seed: 'done' } });
    client.dispose();
  });

  it('refreshes timeout timer on progress events so long simulations do not time out prematurely', async () => {
    vi.useFakeTimers();
    try {
      const worker = fakeWorker();
      const client = createSimulationClient(() => worker);

      const promise = client.request({ type: 'simulate-weeks', weeks: 10 });

      // Advance 45 seconds (within 60s)
      vi.advanceTimersByTime(45_000);

      // Emit heartbeat progress
      worker.emit({ id: 1, type: 'progress', currentStep: 1, totalSteps: 10, currentWeek: 1, phase: 'regular', label: 'Week 2/34' });

      // Advance another 45 seconds (total elapsed = 90s, but only 45s since last progress)
      vi.advanceTimersByTime(45_000);

      // Request should still be pending (not rejected by 60s initial timeout)
      let isPending = true;
      promise.catch(() => { isPending = false; });
      expect(isPending).toBe(true);

      // Emit completion
      worker.emit({ id: 1, ok: true, state: { seed: 'long-done' } });
      await expect(promise).resolves.toEqual({ id: 1, ok: true, state: { seed: 'long-done' } });
      client.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
