import { describe, expect, it, vi } from 'vitest';
import { makeFixture, makeGameState, makeMatch, makePlayer, makeSeason } from '../test/fixtures';
import { buildSimulationDelta, captureStateCheckpoint } from '../sim/delta';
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

  it.each([
    { type: 'new-game' as const, seed: 'slow-world' },
    { type: 'simulate-weeks' as const, weeks: 10 },
  ])('keeps a slow $type request alive while progress arrives', async (command) => {
    vi.useFakeTimers();
    try {
      const worker = fakeWorker();
      const client = createSimulationClient(() => worker);

      const promise = client.request(command);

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

  it('applies a compact delta wire response onto the held client state and exposes the delta', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);

    const fixture = makeFixture({ id: 'fixture:1', status: 'scheduled', week: 1 });
    const player = makePlayer({ id: 'player:1', fitness: 95 });
    const season = makeSeason({ id: 'season:2025-26', currentWeek: 1, fixtures: [fixture], matches: {} });
    const baseState = makeGameState({
      seed: 'delta-client',
      players: { [player.id]: player },
      seasons: [season],
      currentSeasonId: season.id,
    });
    const workerCopy = structuredClone(baseState);

    client.syncState(baseState);
    const promise = client.request({ type: 'simulate-weeks', weeks: 1 });

    // Mutate workerCopy and build compact delta
    const checkpoint = captureStateCheckpoint(workerCopy);
    const match = makeMatch({ id: 'match:1', fixtureId: fixture.id, homeScore: 2, awayScore: 1 });
    workerCopy.seasons[0].matches[match.id] = match;
    workerCopy.seasons[0].fixtures[0].status = 'completed';
    workerCopy.seasons[0].fixtures[0].homeScore = 2;
    workerCopy.seasons[0].fixtures[0].awayScore = 1;
    workerCopy.seasons[0].fixtures[0].matchId = match.id;
    workerCopy.seasons[0].currentWeek = 2;
    workerCopy.players[player.id].fitness = 80;
    const delta = buildSimulationDelta(workerCopy, checkpoint)!;

    worker.emit({ id: 1, ok: true, delta });
    const result = await promise;

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.state).toEqual(workerCopy);
    expect(result.delta).toBe(delta);
    client.dispose();
  });
});
