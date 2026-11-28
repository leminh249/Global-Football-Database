import { describe, expect, it, vi } from 'vitest';
import { makeGameState, makePlayer } from '../test/fixtures';
import { splitWorldState } from './worldChunks';
import { loadWorldInBackground, type WorldLoadMessage } from './worldLoader';

function workerHarness() {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null } as unknown as Worker;
  return { worker, send: (data: WorldLoadMessage) => worker.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) })) };
}

describe('background world loading', () => {
  it('returns the complete world after all chunks arrive and releases its worker', async () => {
    const { worker, send } = workerHarness();
    const state = makeGameState();
    state.players = Object.fromEntries(Array.from({ length: 501 }, (_, i) => {
      const player = makePlayer({ id: `player:${i}` });
      return [player.id, player];
    }));
    const snapshot = splitWorldState(state);
    const record = { id: 'world', name: 'World', seed: state.seed, updatedAt: state.updatedAt, seasonYear: 2025, currentWeek: 1, clubCount: 1, state: snapshot.state };
    const pending = loadWorldInBackground('world', () => worker);
    send({ type: 'header', record, chunks: snapshot.chunks.length, restoredFromBackup: false });
    for (const chunk of snapshot.chunks) send({ type: 'chunk', chunk: structuredClone(chunk) });
    send({ type: 'complete' });
    const loaded = await pending;
    expect(loaded?.record.state).toEqual(state);
    expect(worker.postMessage).toHaveBeenCalledWith({ worldId: 'world' });
    expect(worker.postMessage).toHaveBeenCalledTimes(Math.ceil(snapshot.chunks.length / 8) + 1);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('reports a loading failure instead of returning a partial world', async () => {
    const { worker, send } = workerHarness();
    const pending = loadWorldInBackground('world', () => worker);
    send({ type: 'error', message: 'World snapshot is incomplete.' });
    await expect(pending).rejects.toThrow('World snapshot is incomplete.');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('returns null when no world is saved', async () => {
    const { worker, send } = workerHarness();
    const pending = loadWorldInBackground('missing', () => worker);
    send({ type: 'complete' });
    await expect(pending).resolves.toBeNull();
  });
});
