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

  it('returns engine failures without throwing', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);
    const promise = client.request({ type: 'new-game', seed: 'abc' });
    worker.emit({ id: 1, ok: false, error: 'boom' });
    await expect(promise).resolves.toMatchObject({ ok: false, error: 'boom' });
  });
});
