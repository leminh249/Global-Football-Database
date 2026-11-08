import { createExportEnvelope, type ExportEnvelope } from '../domain/schema';
import type { GameState } from '../domain/types';
import { APP_VERSION } from './version';

export function exportFileName(seed: string, date = new Date()): string {
  const safeSeed = seed.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `gfd-career-${safeSeed}-${year}${month}${day}.json`;
}

export function serializeExport(envelope: ExportEnvelope): string {
  return JSON.stringify(envelope);
}

export function estimateExportBytes(state: GameState, appVersion = APP_VERSION): number {
  const envelope = createExportEnvelope(state, appVersion, '1970-01-01T00:00:00.000Z');
  return new TextEncoder().encode(serializeExport(envelope)).byteLength;
}

export function downloadCareerExport(state: GameState): { filename: string; bytes: number } {
  const exportedAt = new Date();
  const envelope = createExportEnvelope(state, APP_VERSION, exportedAt.toISOString());
  const text = serializeExport(envelope);
  const filename = exportFileName(state.seed, exportedAt);
  const blob = new Blob([text], { type: 'application/json' });

  if (typeof URL.createObjectURL !== 'function') {
    throw new Error('File downloads are not supported in this browser');
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return { filename, bytes: new TextEncoder().encode(text).byteLength };
}
