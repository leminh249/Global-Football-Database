import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  createExportEnvelope,
  ImportValidationError,
  validateExportEnvelope,
  type ExportEnvelope,
  type ImportPreview,
} from '../domain/schema';
import type { GameState } from '../domain/types';
import { APP_VERSION } from './version';

export interface CareerExportResult {
  filename: string;
  bytes: number;
  method: 'picker' | 'download' | 'share' | 'canceled';
}

interface WritableFileStreamLike {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

interface SaveFileHandleLike {
  name?: string;
  createWritable(): Promise<WritableFileStreamLike>;
}

interface SaveFilePickerOptionsLike {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

type SaveFilePickerFn = (options?: SaveFilePickerOptionsLike) => Promise<SaveFileHandleLike>;

export function exportFileName(seed: string, date = new Date(), compressed = true): string {
  const safeSeed = seed.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `gfd-career-${safeSeed}-${year}${month}${day}.json${compressed ? '.gz' : ''}`;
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

const BATCH_SIZE = 256;
const SPLIT_THRESHOLD = 64;
const ESTIMATE_SAMPLE_ITEMS = 256;
const WEB_PART_CHARS = 1024 * 1024;
const NATIVE_PART_CHARS = 256 * 1024;
const PICKER_WRITE_BYTES = 256 * 1024;
const STREAM_SLICE_BYTES = 4 * 1024 * 1024;
const MAX_SCALAR_CHARS = 64 * 1024 * 1024;
const REVOKE_URL_DELAY_MS = 60_000;
const NATIVE_GZIP_PART_BYTES = 128 * 1024;
const GZIP_MAGIC_FIRST = 0x1f;
const GZIP_MAGIC_SECOND = 0x8b;

function canCompress(): boolean {
  return typeof CompressionStream !== 'undefined';
}

function getSaveFilePicker(): SaveFilePickerFn | null {
  if (typeof window === 'undefined') return null;
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePickerFn }).showSaveFilePicker;
  return typeof picker === 'function' ? picker.bind(window) : null;
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

function isJsonOmitted(value: unknown): boolean {
  return value === undefined || typeof value === 'function' || typeof value === 'symbol';
}

function exceedsThreshold(value: object): boolean {
  if (Array.isArray(value)) return value.length > SPLIT_THRESHOLD;
  let count = 0;
  for (const key in value) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      count += 1;
      if (count > SPLIT_THRESHOLD) return true;
    }
  }
  return false;
}

function needsContainerSplit(value: unknown, depth: number): value is Record<string, unknown> | unknown[] {
  if (value === null || typeof value !== 'object' || depth >= 5) return false;
  if (depth < 3) return true;
  if (exceedsThreshold(value)) return true;
  if (depth >= 4) return false;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const item = value[i];
      if (item !== null && typeof item === 'object' && exceedsThreshold(item)) return true;
    }
    return false;
  }
  for (const key in value) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== null && typeof item === 'object' && exceedsThreshold(item)) return true;
    }
  }
  return false;
}

// Emits valid UTF-8 JSON fragments whose concatenation matches JSON.stringify(value)
// without ever materializing a monolithic string for multi-season worlds.
function* jsonChunks(value: unknown, depth = 0): Generator<string> {
  if (!needsContainerSplit(value, depth)) {
    const text = JSON.stringify(value);
    if (text !== undefined) yield text;
    return;
  }

  if (Array.isArray(value)) {
    yield '[';
    let wroteAny = false;
    let batch: string[] = [];
    const flush = function* () {
      if (batch.length === 0) return;
      const joined = batch.join(',');
      yield wroteAny ? `,${joined}` : joined;
      wroteAny = true;
      batch = [];
    };
    for (let i = 0; i < value.length; i += 1) {
      const item = value[i];
      if (needsContainerSplit(item, depth + 1)) {
        yield* flush();
        if (wroteAny) yield ',';
        yield* jsonChunks(item, depth + 1);
        wroteAny = true;
      } else {
        batch.push(JSON.stringify(item) ?? 'null');
        if (batch.length >= BATCH_SIZE) yield* flush();
      }
    }
    yield* flush();
    yield ']';
    return;
  }

  yield '{';
  let wroteAny = false;
  let batch: string[] = [];
  const flush = function* () {
    if (batch.length === 0) return;
    const joined = batch.join(',');
    yield wroteAny ? `,${joined}` : joined;
    wroteAny = true;
    batch = [];
  };
  for (const key in value) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    const item = value[key];
    if (isJsonOmitted(item)) continue;
    const encodedKey = JSON.stringify(key);
    if (needsContainerSplit(item, depth + 1)) {
      yield* flush();
      if (wroteAny) yield ',';
      yield `${encodedKey}:`;
      yield* jsonChunks(item, depth + 1);
      wroteAny = true;
    } else {
      const serialized = JSON.stringify(item);
      if (serialized === undefined) continue;
      batch.push(`${encodedKey}:${serialized}`);
      if (batch.length >= BATCH_SIZE) yield* flush();
    }
  }
  yield* flush();
  yield '}';
}

export function estimateExportBytes(state: GameState, appVersion = APP_VERSION): number {
  const envelope = createExportEnvelope(state, appVersion, '1970-01-01T00:00:00.000Z');
  const encoder = new TextEncoder();
  let bytes = 0;
  for (const chunk of jsonChunks(envelope)) {
    bytes += encoder.encode(chunk).byteLength;
  }
  return bytes;
}

async function measureChunksBytes(
  chunks: Iterable<string>,
  compressed: boolean,
): Promise<number> {
  const encoder = new TextEncoder();
  if (!compressed) {
    let bytes = 0;
    for (const chunk of chunks) bytes += encoder.encode(chunk).byteLength;
    return bytes;
  }

  const iterator = chunks[Symbol.iterator]();
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const parts: string[] = [];
      let len = 0;
      while (len < WEB_PART_CHARS) {
        const next = iterator.next();
        if (next.done) {
          if (len > 0) {
            controller.enqueue(encoder.encode(parts.length === 1 ? parts[0] : parts.join('')));
          }
          controller.close();
          return;
        }
        parts.push(next.value);
        len += next.value.length;
      }
      controller.enqueue(encoder.encode(parts.length === 1 ? parts[0] : parts.join('')));
    },
  }, { highWaterMark: 2 }).pipeThrough(new CompressionStream('gzip'));

  const reader = stream.getReader();
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) bytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return bytes;
}

async function measureSampleBytes(
  sample: unknown[] | Record<string, unknown>,
  depth: number,
  compressed: boolean,
): Promise<number> {
  const items = Array.isArray(sample) ? sample : Object.values(sample);
  const hasLargeChild = items.some((item) => needsContainerSplit(item, depth + 1));
  if (hasLargeChild) {
    return measureChunksBytes(jsonChunks(sample, depth + 1), compressed);
  }
  return measureChunksBytes([JSON.stringify(sample)], compressed);
}

async function estimateContainerSampledBytes(
  value: unknown,
  depth: number,
  compressed: boolean,
  smallChunks: string[],
): Promise<number> {
  if (!needsContainerSplit(value, depth)) {
    const serialized = JSON.stringify(value);
    if (serialized !== undefined) smallChunks.push(serialized);
    return 0;
  }

  if (Array.isArray(value)) {
    if (depth >= 2 && value.length > ESTIMATE_SAMPLE_ITEMS) {
      const sample: unknown[] = [];
      const step = value.length / ESTIMATE_SAMPLE_ITEMS;
      for (let i = 0; i < ESTIMATE_SAMPLE_ITEMS; i += 1) {
        sample.push(value[Math.floor(i * step)]);
      }
      const sampleBytes = await measureSampleBytes(sample, depth, compressed);
      return Math.round(sampleBytes * (value.length / ESTIMATE_SAMPLE_ITEMS));
    }
    let total = 0;
    for (let i = 0; i < value.length; i += 1) {
      total += await estimateContainerSampledBytes(value[i], depth + 1, compressed, smallChunks);
    }
    return total;
  }

  const keys = Object.keys(value);
  if (depth >= 2 && keys.length > ESTIMATE_SAMPLE_ITEMS) {
    const sample: Record<string, unknown> = {};
    const step = keys.length / ESTIMATE_SAMPLE_ITEMS;
    for (let i = 0; i < ESTIMATE_SAMPLE_ITEMS; i += 1) {
      const key = keys[Math.floor(i * step)];
      const item = value[key];
      if (!isJsonOmitted(item)) sample[key] = item;
    }
    const sampleBytes = await measureSampleBytes(sample, depth, compressed);
    return Math.round(sampleBytes * (keys.length / ESTIMATE_SAMPLE_ITEMS));
  }

  let total = 0;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const item = value[key];
    if (isJsonOmitted(item)) continue;
    if (needsContainerSplit(item, depth + 1)) {
      smallChunks.push(`${JSON.stringify(key)}:`);
      total += await estimateContainerSampledBytes(item, depth + 1, compressed, smallChunks);
    } else {
      const serialized = JSON.stringify(item);
      if (serialized !== undefined) smallChunks.push(`${JSON.stringify(key)}:${serialized}`);
    }
  }
  return total;
}

/**
 * Estimates the on-disk export size quickly without blocking the UI thread.
 * Samples large collections so opening the Data page never compresses the whole world twice.
 */
export async function estimateExportBytesAsync(
  state: GameState,
  appVersion = APP_VERSION,
): Promise<number> {
  // Yield once so callers (such as DataPage) render their initial state before sampling runs.
  await yieldToMain();
  const envelope = createExportEnvelope(state, appVersion, '1970-01-01T00:00:00.000Z');
  const compressed = canCompress();
  const smallChunks: string[] = [];
  const sampledBytes = await estimateContainerSampledBytes(envelope, 0, compressed, smallChunks);
  const smallBytes = smallChunks.length > 0
    ? await measureChunksBytes(smallChunks, compressed)
    : 0;
  return sampledBytes + smallBytes;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Streams coalesced JSON chunks through gzip via a pipelined ReadableStream so
 * JS serialization overlaps with native compression without timer-throttled stalls.
 */
async function compressExport(
  envelope: ExportEnvelope,
  sink: (chunk: Uint8Array<ArrayBuffer>) => void | Promise<void>,
): Promise<void> {
  if (!canCompress()) throw new Error('Gzip compression is not supported in this browser.');

  const encoder = new TextEncoder();
  const iterator = jsonChunks(envelope);
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const parts: string[] = [];
      let len = 0;
      while (len < WEB_PART_CHARS) {
        const next = iterator.next();
        if (next.done) {
          if (len > 0) {
            controller.enqueue(encoder.encode(parts.length === 1 ? parts[0] : parts.join('')));
          }
          controller.close();
          return;
        }
        parts.push(next.value);
        len += next.value.length;
      }
      controller.enqueue(encoder.encode(parts.length === 1 ? parts[0] : parts.join('')));
    },
  }, { highWaterMark: 2 });

  const reader = source.pipeThrough(new CompressionStream('gzip')).getReader();
  let completed = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) await sink(new Uint8Array(value));
    }
    completed = true;
  } finally {
    if (!completed) {
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function buildExportBlobParts(
  envelope: ExportEnvelope,
): Promise<{ parts: BlobPart[]; bytes: number }> {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  let buffer = '';
  let bytes = 0;
  let sliceStart = performance.now();

  const flush = () => {
    if (!buffer) return;
    const encoded = encoder.encode(buffer);
    parts.push(encoded);
    bytes += encoded.byteLength;
    buffer = '';
  };

  for (const chunk of jsonChunks(envelope)) {
    if (buffer.length > 0 && buffer.length + chunk.length > WEB_PART_CHARS) {
      flush();
    }
    buffer += chunk;
    if (buffer.length >= WEB_PART_CHARS) {
      flush();
    }
    if (performance.now() - sliceStart >= 12) {
      flush();
      await yieldToMain();
      sliceStart = performance.now();
    }
  }
  flush();
  return { parts, bytes };
}

async function buildCompressedBlobParts(
  envelope: ExportEnvelope,
): Promise<{ parts: BlobPart[]; bytes: number }> {
  const parts: BlobPart[] = [];
  let bytes = 0;
  await compressExport(envelope, (chunk) => {
    parts.push(chunk);
    bytes += chunk.byteLength;
  });
  return { parts, bytes };
}

function downloadExportBlob(parts: BlobPart[], filename: string, mimeType: string): void {
  const blob = new Blob(parts, { type: mimeType });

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
  // Browsers and Tauri WebView2 start reading the blob URL asynchronously after click().
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_URL_DELAY_MS);
}

async function writeNativeJsonFile(
  envelope: ExportEnvelope,
  path: string,
): Promise<{ uri: string; bytes: number }> {
  const encoder = new TextEncoder();
  let buffer = '';
  let bytes = 0;
  let uri = '';
  let wroteFirst = false;

  const flush = async (chunkText: string) => {
    bytes += encoder.encode(chunkText).byteLength;
    if (!wroteFirst) {
      const res = await Filesystem.writeFile({
        path,
        data: chunkText,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      uri = res.uri;
      wroteFirst = true;
    } else {
      await Filesystem.appendFile({
        path,
        data: chunkText,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
    }
  };

  for (const chunk of jsonChunks(envelope)) {
    if (buffer.length > 0 && buffer.length + chunk.length > NATIVE_PART_CHARS) {
      await flush(buffer);
      buffer = '';
    }
    buffer += chunk;
    if (buffer.length >= NATIVE_PART_CHARS) {
      await flush(buffer);
      buffer = '';
    }
  }
  if (buffer.length > 0 || !wroteFirst) {
    await flush(buffer);
  }
  return { uri, bytes };
}

async function writeNativeGzipFile(
  envelope: ExportEnvelope,
  path: string,
): Promise<{ uri: string; bytes: number }> {
  let uri = '';
  let bytes = 0;
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;

  const flush = async () => {
    if (pendingBytes === 0) return;
    const merged = new Uint8Array(pendingBytes);
    let offset = 0;
    for (const part of pending) {
      merged.set(part, offset);
      offset += part.byteLength;
    }
    pending = [];
    pendingBytes = 0;

    // Capacitor writes binary when encoding is omitted; each slice is a
    // self-contained base64 string, so padding at slice edges is fine.
    const data = bytesToBase64(merged);
    if (!uri) {
      const result = await Filesystem.writeFile({
        path,
        data,
        directory: Directory.Cache,
        recursive: true,
      });
      uri = result.uri;
    } else {
      await Filesystem.appendFile({ path, data, directory: Directory.Cache });
    }
    bytes += merged.byteLength;
  };

  await compressExport(envelope, async (chunk) => {
    pending.push(chunk);
    pendingBytes += chunk.byteLength;
    if (pendingBytes >= NATIVE_GZIP_PART_BYTES) await flush();
  });
  await flush();

  if (!uri) {
    const result = await Filesystem.writeFile({
      path,
      data: '',
      directory: Directory.Cache,
      recursive: true,
    });
    uri = result.uri;
  }
  return { uri, bytes };
}

async function writeExportToHandle(
  handle: SaveFileHandleLike,
  envelope: ExportEnvelope,
  compressed: boolean,
): Promise<number> {
  const writable = await handle.createWritable();
  let bytes = 0;
  let pending: Uint8Array<ArrayBuffer>[] = [];
  let pendingBytes = 0;

  const flush = async () => {
    if (pendingBytes === 0) return;
    const payload = pending.length === 1 ? pending[0] : (() => {
      const merged = new Uint8Array(pendingBytes);
      let offset = 0;
      for (const part of pending) {
        merged.set(part, offset);
        offset += part.byteLength;
      }
      return merged;
    })();
    pending = [];
    pendingBytes = 0;
    await writable.write(payload);
    bytes += payload.byteLength;
  };

  try {
    if (compressed) {
      await compressExport(envelope, async (chunk) => {
        pending.push(chunk);
        pendingBytes += chunk.byteLength;
        if (pendingBytes >= PICKER_WRITE_BYTES) await flush();
      });
    } else {
      const encoder = new TextEncoder();
      let buffer = '';
      for (const chunk of jsonChunks(envelope)) {
        if (buffer.length > 0 && buffer.length + chunk.length > WEB_PART_CHARS) {
          const encoded = encoder.encode(buffer);
          await writable.write(encoded);
          bytes += encoded.byteLength;
          buffer = '';
        }
        buffer += chunk;
      }
      if (buffer.length > 0) {
        const encoded = encoder.encode(buffer);
        await writable.write(encoded);
        bytes += encoded.byteLength;
      }
    }
    await flush();
    await writable.close();
    return bytes;
  } catch (error) {
    try {
      await writable.abort(error);
    } catch {
      // Ignore abort cleanup failure.
    }
    throw error;
  }
}

export async function exportCareer(
  state: GameState,
  worldName = '',
): Promise<CareerExportResult> {
  const exportedAt = new Date();
  const envelope = createExportEnvelope(state, APP_VERSION, exportedAt.toISOString());
  const compressed = canCompress();
  const filename = exportFileName(state.seed, exportedAt, compressed);

  if (!Capacitor.isNativePlatform()) {
    const picker = getSaveFilePicker();
    if (picker) {
      let handle: SaveFileHandleLike | null = null;
      try {
        // Must run before any await so Chromium and WebView2 keep transient user activation.
        handle = await picker({
          suggestedName: filename,
          types: [
            compressed
              ? { description: 'Compressed world backup (.json.gz)', accept: { 'application/gzip': ['.gz'] } }
              : { description: 'World backup (.json)', accept: { 'application/json': ['.json'] } },
          ],
        });
      } catch (error) {
        if (isAbortError(error)) {
          return { filename, bytes: 0, method: 'canceled' };
        }
      }

      if (handle) {
        const bytes = await writeExportToHandle(handle, envelope, compressed);
        return { filename: handle.name || filename, bytes, method: 'picker' };
      }
    }

    const { parts, bytes } = compressed
      ? await buildCompressedBlobParts(envelope)
      : await buildExportBlobParts(envelope);
    downloadExportBlob(parts, filename, compressed ? 'application/gzip' : 'application/json');
    return { filename, bytes, method: 'download' };
  }

  const { uri, bytes } = compressed
    ? await writeNativeGzipFile(envelope, `exports/${filename}`)
    : await writeNativeJsonFile(envelope, `exports/${filename}`);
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

function readBlobBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the selected file.'));
    reader.readAsArrayBuffer(blob);
  });
}

function assignParsedEntries(target: Record<string, unknown>, parsed: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(parsed)) {
    if (key === '__proto__') {
      Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    } else {
      target[key] = value;
    }
  }
}

function setOwnProperty(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  } else {
    target[key] = value;
  }
}

function scanStringEnd(buf: string, start: number): number {
  let escaped = false;
  for (let i = start + 1; i < buf.length; i += 1) {
    const code = buf.charCodeAt(i);
    if (escaped) {
      escaped = false;
    } else if (code === 92 /* \ */) {
      escaped = true;
    } else if (code === 34 /* " */) {
      return i + 1;
    }
  }
  return -1;
}

function scanEntries(
  buf: string,
  start: number,
  closeChar: number,
): { closedAt: number; lastComma: number } {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let lastComma = -1;

  for (let i = start; i < buf.length; i += 1) {
    const code = buf.charCodeAt(i);
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (code === 92 /* \ */) {
        escaped = true;
      } else if (code === 34 /* " */) {
        inString = false;
      }
      continue;
    }
    if (code === 34 /* " */) {
      inString = true;
    } else if (code === 123 /* { */ || code === 91 /* [ */) {
      depth += 1;
    } else if (code === 125 /* } */ || code === 93 /* ] */) {
      if (depth === 0) {
        if (code !== closeChar) throw new SyntaxError('Mismatched JSON bracket');
        return { closedAt: i, lastComma };
      }
      depth -= 1;
    } else if (code === 44 /* , */ && depth === 0) {
      lastComma = i;
    }
  }
  return { closedAt: -1, lastComma };
}

type ContainerFrame =
  | {
    kind: 'object';
    target: Record<string, unknown>;
    needEntry: boolean;
    afterChild: boolean;
  }
  | {
    kind: 'array';
    target: unknown[];
    needEntry: boolean;
    afterChild: boolean;
  };

interface ChunkReader {
  read(): Promise<Uint8Array | null>;
}

function createBlobReader(blob: Blob): ChunkReader {
  let offset = 0;
  return {
    async read() {
      if (offset >= blob.size) return null;
      const end = Math.min(blob.size, offset + STREAM_SLICE_BYTES);
      const bytes = await readBlobBytes(blob.slice(offset, end));
      offset = end;
      return bytes;
    },
  };
}

function createGzipReader(blob: Blob): ChunkReader {
  if (typeof DecompressionStream === 'undefined') {
    throw new ImportValidationError([
      'This is a compressed .json.gz file, but this browser cannot decompress it. '
      + 'Update your browser or import an uncompressed .json backup.',
    ]);
  }

  const decompression = new DecompressionStream('gzip');
  const writer = decompression.writable.getWriter();
  const reader = decompression.readable.getReader();
  let started = false;

  const pump = async () => {
    try {
      for (let offset = 0; offset < blob.size; offset += STREAM_SLICE_BYTES) {
        const end = Math.min(blob.size, offset + STREAM_SLICE_BYTES);
        await writer.write(await readBlobBytes(blob.slice(offset, end)));
      }
      await writer.close();
    } catch (error) {
      try {
        await writer.abort(error);
      } catch {
        // The decompression stream already failed.
      }
      throw error;
    }
  };

  let pumpPromise: Promise<void> | null = null;
  return {
    async read() {
      if (!started) {
        started = true;
        pumpPromise = pump();
        pumpPromise.catch(() => undefined);
      }
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          await pumpPromise;
          return null;
        }
        if (value && value.byteLength > 0) return value;
      }
    },
  };
}

async function parseJsonReader(reader: ChunkReader): Promise<unknown> {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let eof = false;
  let buf = '';
  let pos = 0;
  let lastYield = performance.now();

  const pullMore = async (): Promise<boolean> => {
    if (eof) return false;
    const bytes = await reader.read();
    if (bytes === null) {
      eof = true;
      buf += decoder.decode();
      return true;
    }
    if (pos > 65_536) {
      buf = buf.slice(pos);
      pos = 0;
    }
    buf += decoder.decode(bytes, { stream: true });
    if (performance.now() - lastYield >= 12) {
      await yieldToMain();
      lastYield = performance.now();
    }
    return true;
  };

  await pullMore();

  const skipWs = async (): Promise<number> => {
    while (true) {
      while (pos < buf.length) {
        const code = buf.charCodeAt(pos);
        if (code === 32 || code === 9 || code === 10 || code === 13) {
          pos += 1;
        } else {
          return code;
        }
      }
      if (!(await pullMore())) return -1;
    }
  };

  const first = await skipWs();
  if (first === -1) throw new SyntaxError('Empty JSON input');
  if (first !== 123 /* { */ && first !== 91 /* [ */) {
    while (!eof && buf.length - pos < MAX_SCALAR_CHARS) {
      await pullMore();
    }
    return JSON.parse(buf.slice(pos)) as unknown;
  }

  const root: Record<string, unknown> | unknown[] = first === 123 ? {} : [];
  pos += 1;
  const stack: ContainerFrame[] = [
    first === 123
      ? { kind: 'object', target: root as Record<string, unknown>, needEntry: false, afterChild: false }
      : { kind: 'array', target: root as unknown[], needEntry: false, afterChild: false },
  ];

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const closeChar = top.kind === 'object' ? 125 /* } */ : 93 /* ] */;
    const ch = await skipWs();
    if (ch === -1) throw new SyntaxError('Unexpected end of JSON input');

    if (top.afterChild) {
      if (ch === closeChar) {
        pos += 1;
        stack.pop();
        continue;
      }
      if (ch === 44 /* , */) {
        pos += 1;
        top.afterChild = false;
        top.needEntry = true;
        continue;
      }
      throw new SyntaxError('Expected comma or closing bracket');
    }

    if (ch === closeChar) {
      if (top.needEntry) throw new SyntaxError('Trailing comma in JSON');
      pos += 1;
      stack.pop();
      continue;
    }

    if (buf.length - pos < STREAM_SLICE_BYTES && !eof) {
      await pullMore();
    }

    const { closedAt, lastComma } = scanEntries(buf, pos, closeChar);
    if (closedAt !== -1) {
      const rawEntries = buf.slice(pos, closedAt);
      if (top.kind === 'object') {
        const parsed = JSON.parse(`{${rawEntries}}`) as Record<string, unknown>;
        assignParsedEntries(top.target, parsed);
      } else {
        const parsed = JSON.parse(`[${rawEntries}]`) as unknown[];
        for (let i = 0; i < parsed.length; i += 1) top.target.push(parsed[i]);
      }
      pos = closedAt + 1;
      stack.pop();
      continue;
    }

    if (lastComma !== -1) {
      const rawEntries = buf.slice(pos, lastComma);
      if (top.kind === 'object') {
        const parsed = JSON.parse(`{${rawEntries}}`) as Record<string, unknown>;
        assignParsedEntries(top.target, parsed);
      } else {
        const parsed = JSON.parse(`[${rawEntries}]`) as unknown[];
        for (let i = 0; i < parsed.length; i += 1) top.target.push(parsed[i]);
      }
      pos = lastComma + 1;
      top.needEntry = true;
      continue;
    }

    if (eof) {
      throw new SyntaxError('Unexpected end of JSON input');
    }

    // A single entry exceeds the current buffer window: descend if it is a nested container.
    if (top.kind === 'object') {
      if (ch !== 34 /* " */) throw new SyntaxError('Expected JSON object key');
      let keyEnd = scanStringEnd(buf, pos);
      while (keyEnd === -1) {
        if (!(await pullMore()) || buf.length - pos > MAX_SCALAR_CHARS) {
          throw new SyntaxError('Unterminated JSON key');
        }
        keyEnd = scanStringEnd(buf, pos);
      }
      const key = JSON.parse(buf.slice(pos, keyEnd)) as string;
      pos = keyEnd;
      const colon = await skipWs();
      if (colon !== 58 /* : */) throw new SyntaxError('Expected colon after JSON key');
      pos += 1;
      const valCh = await skipWs();
      if (valCh === -1) throw new SyntaxError('Unexpected end of JSON input');
      if (valCh === 123 /* { */ || valCh === 91 /* [ */) {
        const child: Record<string, unknown> | unknown[] = valCh === 123 ? {} : [];
        setOwnProperty(top.target, key, child);
        top.afterChild = true;
        top.needEntry = false;
        pos += 1;
        stack.push(
          valCh === 123
            ? { kind: 'object', target: child as Record<string, unknown>, needEntry: false, afterChild: false }
            : { kind: 'array', target: child as unknown[], needEntry: false, afterChild: false },
        );
        continue;
      }
      // Large scalar value: pull another slice until delimiter appears.
      if (buf.length - pos > MAX_SCALAR_CHARS || !(await pullMore())) {
        throw new SyntaxError('Unterminated JSON value');
      }
    } else if (ch === 123 /* { */ || ch === 91 /* [ */) {
      const child: Record<string, unknown> | unknown[] = ch === 123 ? {} : [];
      top.target.push(child);
      top.afterChild = true;
      top.needEntry = false;
      pos += 1;
      stack.push(
        ch === 123
          ? { kind: 'object', target: child as Record<string, unknown>, needEntry: false, afterChild: false }
          : { kind: 'array', target: child as unknown[], needEntry: false, afterChild: false },
      );
    } else if (buf.length - pos > MAX_SCALAR_CHARS || !(await pullMore())) {
      throw new SyntaxError('Unterminated JSON array value');
    }
  }

  const trailing = await skipWs();
  if (trailing !== -1) throw new SyntaxError('Unexpected trailing characters after JSON');
  return root;
}

async function isGzipBlob(file: Blob): Promise<boolean> {
  if (file.size < 2) return false;
  const bytes = await readBlobBytes(file.slice(0, 2));
  return bytes.length >= 2
    && bytes[0] === GZIP_MAGIC_FIRST
    && bytes[1] === GZIP_MAGIC_SECOND;
}

/** Streams and validates an exported world JSON or .json.gz file without hitting V8's max string limit. */
export async function parseExportFile(file: Blob): Promise<ImportPreview> {
  let compressed = false;
  let raw: unknown;
  try {
    compressed = await isGzipBlob(file);
    raw = await parseJsonReader(compressed ? createGzipReader(file) : createBlobReader(file));
  } catch (error) {
    if (error instanceof ImportValidationError) throw error;
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ImportValidationError([
        compressed
          ? 'The .json.gz file is not valid JSON or is corrupt.'
          : 'The file is not valid JSON.',
      ]);
    }
    throw error;
  }
  return validateExportEnvelope(raw, file.size);
}
