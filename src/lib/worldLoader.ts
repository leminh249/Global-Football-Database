import type { SavedWorldRecord } from './storage';
import { restoreWorldChunk, type WorldChunk } from './worldChunks';

export type WorldLoadMessage =
  | { type: 'header'; record: SavedWorldRecord; chunks: number; restoredFromBackup: boolean }
  | { type: 'chunk'; chunk: WorldChunk }
  | { type: 'complete' }
  | { type: 'error'; message: string };

export async function loadWorldForBrowser(worldId: string) {
  if (typeof Worker !== 'undefined') return loadWorldInBackground(worldId);
  return (await import('./storage')).loadWorld(worldId);
}

export function loadWorldInBackground(
  worldId: string,
  createWorker = () => new Worker(new URL('./worldLoadWorker.ts', import.meta.url), { type: 'module' }),
): Promise<{ record: SavedWorldRecord; restoredFromBackup: boolean } | null> {
  return new Promise((resolve, reject) => {
    const worker = createWorker();
    let record: SavedWorldRecord | null = null;
    let expected = 0;
    let received = 0;
    let restoredFromBackup = false;
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      worker.terminate();
      if (error) reject(error);
      else resolve(record ? { record, restoredFromBackup } : null);
    };
    const timeout = setTimeout(() => finish(new Error('Loading world timed out. Please try again.')), 120_000);
    worker.onerror = event => finish(new Error(event.message || 'Could not load world in the background.'));
    worker.onmessage = (event: MessageEvent<WorldLoadMessage | string>) => {
      try {
        const message: WorldLoadMessage = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (message.type === 'header') {
          record = message.record;
          expected = message.chunks;
          restoredFromBackup = message.restoredFromBackup;
        } else if (message.type === 'chunk') {
          if (!record) throw new Error('World snapshot header is missing.');
          restoreWorldChunk(record.state, message.chunk);
          received++;
          if (received % 8 === 0 || received === expected) worker.postMessage({ type: 'next' });
        } else if (message.type === 'error') finish(new Error(message.message));
        else if (message.type === 'complete') {
          if (received !== expected) throw new Error('World snapshot is incomplete.');
          finish();
        }
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    };
    worker.postMessage({ worldId });
  });
}
