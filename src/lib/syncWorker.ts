/// <reference lib="webworker" />
import type { GameState } from '../domain/types';
import { encodeWorldStateInMemory } from './syncEncoder';

type EncodeRequest = { id: number; state: GameState };

const ctx = (typeof self !== 'undefined' ? self : undefined) as unknown as DedicatedWorkerGlobalScope | undefined;

if (ctx && typeof ctx.addEventListener === 'function') {
  ctx.onmessage = async (event: MessageEvent<EncodeRequest>) => {
    const { id, state } = event.data;
    try {
      const encoded = await encodeWorldStateInMemory(state);
      const buffer = encoded.body.buffer as ArrayBuffer;
      ctx.postMessage(
        {
          id,
          ok: true as const,
          body: buffer,
          encoding: encoded.encoding,
          contentSha256: encoded.contentSha256,
          stateSha256: encoded.stateSha256,
          sizeBytes: encoded.sizeBytes,
        },
        [buffer],
      );
    } catch (error) {
      ctx.postMessage({ id, ok: false as const, error: error instanceof Error ? error.message : String(error) });
    }
  };
}
