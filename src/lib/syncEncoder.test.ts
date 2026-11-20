import { Blob as NodeBlob } from 'node:buffer';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../domain/types';
import { makeGameState } from '../test/fixtures';
import { encodeWorldStateInMemory, sha256Hex } from './syncEncoder';

type EncoderModule = typeof import('./syncEncoder');

describe('sync encoder', () => {
  let encoder: EncoderModule;

  beforeEach(async () => {
    vi.resetModules();
    encoder = await import('./syncEncoder');
    // jsdom's Blob has no .stream(); Node's Blob implements the same web API.
    vi.stubGlobal('Blob', NodeBlob);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('sha256Hex', () => {
    it('returns the lowercase hex SHA-256 digest', async () => {
      expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
    });

    it('fails loudly when crypto.subtle is unavailable', async () => {
      vi.stubGlobal('crypto', undefined);
      await expect(sha256Hex(new Uint8Array([1]))).rejects.toThrow(/crypto\.subtle/);
    });
  });

  describe('encodeWorldStateInMemory', () => {
    it('gzip-encodes the exact JSON bytes with matching hashes and size', async () => {
      const state = makeGameState();
      const encoded = await encodeWorldStateInMemory(state);
      const raw = new TextEncoder().encode(JSON.stringify(state));

      expect(encoded.encoding).toBe('gzip');
      const body = encoded.encoding === 'gzip' ? gunzipSync(encoded.body) : encoded.body;
      expect(Array.from(body)).toEqual(Array.from(raw));
      expect(encoded.stateSha256).toBe(await sha256Hex(raw));
      expect(encoded.contentSha256).toBe(await sha256Hex(encoded.body));
      expect(encoded.sizeBytes).toBe(raw.byteLength);
      expect(encoded.body.byteOffset).toBe(0);
    });

    it('uses identity encoding when CompressionStream is unavailable', async () => {
      vi.stubGlobal('CompressionStream', undefined);
      const state = makeGameState();
      const encoded = await encodeWorldStateInMemory(state);

      expect(encoded.encoding).toBe('identity');
      expect(encoded.body).toEqual(new TextEncoder().encode(JSON.stringify(state)));
      expect(encoded.contentSha256).toBe(await sha256Hex(encoded.body));
      expect(encoded.sizeBytes).toBe(new TextEncoder().encode(JSON.stringify(state)).byteLength);
    });

    it('rejects a state that cannot be JSON serialized', async () => {
      const bad = { ...makeGameState(), broken: 1n } as unknown as GameState;
      await expect(encodeWorldStateInMemory(bad)).rejects.toThrow();
    });
  });

  describe('encodeWorldState fallback', () => {
    it('encodes in memory when Worker is undefined', async () => {
      vi.stubGlobal('Worker', undefined);
      const state = makeGameState();
      const expected = await encodeWorldStateInMemory(state);

      await expect(encoder.encodeWorldState(state)).resolves.toMatchObject({
        stateSha256: expected.stateSha256,
        contentSha256: expected.contentSha256,
        encoding: expected.encoding,
      });
    });

    it('encodes in memory when Worker construction throws', async () => {
      vi.stubGlobal(
        'Worker',
        class {
          constructor() {
            throw new Error('worker blocked');
          }
        },
      );
      const state = makeGameState();
      const expected = await encodeWorldStateInMemory(state);

      await expect(encoder.encodeWorldState(state)).resolves.toMatchObject({
        stateSha256: expected.stateSha256,
      });
    });
  });

  describe('encodeWorldState worker protocol', () => {
    type Listener = (event: MessageEvent | ErrorEvent) => void;

    function fakeWorkerClass(failFirstPost = false) {
      const instances: Array<{
        postMessage: ReturnType<typeof vi.fn>;
        emit: (data: unknown) => void;
        emitError: (message: string) => void;
      }> = [];
      let posts = 0;

      class FakeWorker {
        onmessage: ((event: MessageEvent) => void) | null = null;
        postMessage = vi.fn(() => {
          posts += 1;
          if (failFirstPost && posts === 1) throw new Error('clone failed');
        });
        terminate = vi.fn();
        private listeners: Record<'message' | 'error', Listener[]> = { message: [], error: [] };

        constructor(_url: URL, _options: { type: string }) {
          instances.push({
            postMessage: this.postMessage,
            emit: (data) => {
              this.onmessage?.({ data } as MessageEvent);
              this.listeners.message.forEach((listener) => listener({ data } as MessageEvent));
            },
            emitError: (message) => {
              this.listeners.error.forEach((listener) => listener({ message } as ErrorEvent));
            },
          });
        }

        addEventListener(type: 'message' | 'error', listener: Listener) {
          this.listeners[type].push(listener);
        }
      }

      return { FakeWorker, instances };
    }

    it('reuses one worker and resolves responses by request id, copying the body', async () => {
      const { FakeWorker, instances } = fakeWorkerClass();
      vi.stubGlobal('Worker', FakeWorker);
      const state = makeGameState();

      const first = encoder.encodeWorldState(state);
      const second = encoder.encodeWorldState(state);
      expect(instances).toHaveLength(1);

      const worker = instances[0];
      expect(worker.postMessage.mock.calls[0][0]).toMatchObject({ id: 1, state });
      expect(worker.postMessage.mock.calls[1][0]).toMatchObject({ id: 2, state });

      const expected = await encodeWorldStateInMemory(state);
      const bodyBuffer = expected.body.slice().buffer;
      const success = {
        ok: true as const,
        body: bodyBuffer,
        encoding: expected.encoding,
        contentSha256: expected.contentSha256,
        stateSha256: expected.stateSha256,
        sizeBytes: expected.sizeBytes,
      };
      worker.emit({ id: 1, ...success });
      worker.emit({ id: 2, ...success });

      const resolved = await first;
      await expect(second).resolves.toMatchObject({ stateSha256: expected.stateSha256 });
      expect(resolved).toMatchObject({
        encoding: expected.encoding,
        contentSha256: expected.contentSha256,
        stateSha256: expected.stateSha256,
        sizeBytes: expected.sizeBytes,
      });
      // The result must be a detached-buffer-safe copy, not a view of the message.
      new Uint8Array(bodyBuffer)[0] = 0xff;
      expect(resolved.body).toEqual(expected.body);
    });

    it('rejects ok:false responses without leaving a pending request', async () => {
      const { FakeWorker, instances } = fakeWorkerClass();
      vi.stubGlobal('Worker', FakeWorker);
      const state = makeGameState();

      const first = encoder.encodeWorldState(state);
      instances[0].emit({ id: 1, ok: false, error: 'boom' });
      await expect(first).rejects.toThrow('boom');

      const second = encoder.encodeWorldState(state);
      expect(instances[0].postMessage.mock.calls[1][0]).toMatchObject({ id: 2 });
      const expected = await encodeWorldStateInMemory(state);
      instances[0].emit({
        id: 2,
        ok: true,
        body: expected.body.slice().buffer,
        encoding: expected.encoding,
        contentSha256: expected.contentSha256,
        stateSha256: expected.stateSha256,
        sizeBytes: expected.sizeBytes,
      });
      await expect(second).resolves.toMatchObject({ stateSha256: expected.stateSha256 });
    });

    it('rejects worker error events and discards the dead worker', async () => {
      const { FakeWorker, instances } = fakeWorkerClass();
      vi.stubGlobal('Worker', FakeWorker);
      const state = makeGameState();
      const expected = await encodeWorldStateInMemory(state);

      const first = encoder.encodeWorldState(state);
      instances[0].emitError('crashed');
      await expect(first).rejects.toThrow(/crashed/);

      // A worker that emitted an error is discarded; later calls use the fallback.
      const second = encoder.encodeWorldState(state);
      await expect(second).resolves.toMatchObject({ stateSha256: expected.stateSha256 });
      expect(instances).toHaveLength(1);
    });

    it('times out a stalled worker, resolves in memory, and never reuses it', async () => {
      const state = makeGameState();
      vi.stubGlobal('CompressionStream', undefined);
      const expected = await encodeWorldStateInMemory(state);

      vi.useFakeTimers();
      try {
        const { FakeWorker, instances } = fakeWorkerClass();
        vi.stubGlobal('Worker', FakeWorker);

        const first = encoder.encodeWorldState(state);
        expect(instances).toHaveLength(1);
        // The fake worker never replies, so the 30 s per-request timeout must fire.
        vi.advanceTimersByTime(30_000);
        await expect(first).resolves.toMatchObject({ stateSha256: expected.stateSha256 });

        const second = encoder.encodeWorldState(state);
        await expect(second).resolves.toMatchObject({ stateSha256: expected.stateSha256 });
        expect(instances).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('accepts an ArrayBufferView body and copies only its bytes', async () => {
      const { FakeWorker, instances } = fakeWorkerClass();
      vi.stubGlobal('Worker', FakeWorker);
      const state = makeGameState();
      const expected = await encodeWorldStateInMemory(state);
      const padded = new Uint8Array(expected.body.byteLength + 4);
      padded.set(expected.body, 2);
      const view = padded.subarray(2, 2 + expected.body.byteLength);

      const promise = encoder.encodeWorldState(state);
      instances[0].emit({
        id: 1,
        ok: true,
        body: view,
        encoding: expected.encoding,
        contentSha256: expected.contentSha256,
        stateSha256: expected.stateSha256,
        sizeBytes: expected.sizeBytes,
      });

      const resolved = await promise;
      expect(Array.from(resolved.body)).toEqual(Array.from(expected.body));
      expect(resolved.body.byteLength).toBe(expected.body.byteLength);
    });

    it('rejects a body that is not an ArrayBuffer or view instead of coercing it', async () => {
      const { FakeWorker, instances } = fakeWorkerClass();
      vi.stubGlobal('Worker', FakeWorker);
      const state = makeGameState();

      const first = encoder.encodeWorldState(state);
      instances[0].emit({
        id: 1,
        ok: true,
        body: 'not bytes',
        encoding: 'gzip',
        contentSha256: 'x',
        stateSha256: 'y',
        sizeBytes: 1,
      });
      await expect(first).rejects.toThrow(/body/i);

      const second = encoder.encodeWorldState(state);
      expect(instances[0].postMessage.mock.calls[1][0]).toMatchObject({ id: 2 });
      const expected = await encodeWorldStateInMemory(state);
      instances[0].emit({
        id: 2,
        ok: true,
        body: expected.body.slice().buffer,
        encoding: expected.encoding,
        contentSha256: expected.contentSha256,
        stateSha256: expected.stateSha256,
        sizeBytes: expected.sizeBytes,
      });
      await expect(second).resolves.toMatchObject({ stateSha256: expected.stateSha256 });
    });

    it('clears the pending request when postMessage itself throws', async () => {
      const { FakeWorker, instances } = fakeWorkerClass(true);
      vi.stubGlobal('Worker', FakeWorker);
      const state = makeGameState();

      // Simulate structured-clone failure (e.g. a non-serializable field).
      await expect(encoder.encodeWorldState(state)).rejects.toThrow('clone failed');

      const second = encoder.encodeWorldState(state);
      expect(instances[0].postMessage.mock.calls[1][0]).toMatchObject({ id: 2 });
      const expected = await encodeWorldStateInMemory(state);
      instances[0].emit({
        id: 2,
        ok: true,
        body: expected.body.slice().buffer,
        encoding: expected.encoding,
        contentSha256: expected.contentSha256,
        stateSha256: expected.stateSha256,
        sizeBytes: expected.sizeBytes,
      });
      await expect(second).resolves.toMatchObject({ stateSha256: expected.stateSha256 });
    });
  });
});
