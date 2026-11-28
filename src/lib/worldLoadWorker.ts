import { loadWorld } from './storage';
import { splitWorldState, type WorldChunk } from './worldChunks';
import type { WorldLoadMessage } from './worldLoader';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
// JSON avoids Chromium's costly structured cloning of hundreds of thousands of nested objects.
const send = (message: WorldLoadMessage) => ctx.postMessage(JSON.stringify(message));
let chunks: WorldChunk[] = [];
let nextChunk = 0;
const sendNext = () => {
  if (nextChunk === chunks.length) {
    send({ type: 'complete' });
    return;
  }
  for (let i = 0; i < 8 && nextChunk < chunks.length; i++) {
    send({ type: 'chunk', chunk: chunks[nextChunk] });
    delete chunks[nextChunk++];
  }
};
ctx.onmessage = async (event: MessageEvent<{ worldId: string } | { type: 'next' }>) => {
  if ('type' in event.data) {
    sendNext();
    return;
  }
  try {
    const loaded = await loadWorld(event.data.worldId);
    if (loaded) {
      const snapshot = splitWorldState(loaded.record.state);
      chunks = snapshot.chunks;
      nextChunk = 0;
      send({ type: 'header', record: { ...loaded.record, state: snapshot.state }, chunks: snapshot.chunks.length, restoredFromBackup: loaded.restoredFromBackup });
      // Wait for each chunk to be consumed instead of queuing another entire world in memory.
      sendNext();
      return;
    }
    send({ type: 'complete' });
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
