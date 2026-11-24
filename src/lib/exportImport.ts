import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { createExportEnvelope, type ExportEnvelope } from '../domain/schema';
import type { GameState } from '../domain/types';
import { APP_VERSION } from './version';

export interface CareerExportResult {
  filename: string;
  bytes: number;
  method: 'download' | 'share';
}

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

export function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the selected file.'));
    reader.readAsText(file);
  });
}

export function estimateExportBytes(state: GameState, appVersion = APP_VERSION): number {
  const envelope = createExportEnvelope(state, appVersion, '1970-01-01T00:00:00.000Z');
  return new TextEncoder().encode(serializeExport(envelope)).byteLength;
}

interface ExportFile {
  text: string;
  filename: string;
  bytes: number;
}

function buildExportFile(state: GameState, exportedAt = new Date()): ExportFile {
  const envelope = createExportEnvelope(state, APP_VERSION, exportedAt.toISOString());
  const text = serializeExport(envelope);
  return {
    text,
    filename: exportFileName(state.seed, exportedAt),
    bytes: new TextEncoder().encode(text).byteLength,
  };
}

function downloadExportFile(text: string, filename: string): void {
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
}

export async function exportCareer(
  state: GameState,
  worldName = '',
): Promise<CareerExportResult> {
  const { text, filename, bytes } = buildExportFile(state);

  if (!Capacitor.isNativePlatform()) {
    downloadExportFile(text, filename);
    return { filename, bytes, method: 'download' };
  }

  const { uri } = await Filesystem.writeFile({
    path: `exports/${filename}`,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  try {
    await Share.share({
      title: worldName.trim() || filename,
      url: uri,
      dialogTitle: 'Export world',
    });
  } catch (error) {
    // Dismissing the share sheet is not an export failure; the file stays in cache.
    if (!(error instanceof Error) || !/cancel/i.test(error.message)) throw error;
  }
  return { filename, bytes, method: 'share' };
}
