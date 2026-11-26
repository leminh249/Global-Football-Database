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

const IDLE_BUDGET_MS = 8;
const MAX_CHUNKS_PER_SLICE = 16;
const BATCH_SIZE = 64;
const SPLIT_THRESHOLD = 64;
const WEB_PART_CHARS = 1024 * 1024;
const NATIVE_PART_CHARS = 256 * 1024;
const STREAM_SLICE_BYTES = 4 * 1024 * 1024;
const MAX_SCALAR_CHARS = 64 * 1024 * 1024;
const REVOKE_URL_DELAY_MS = 60_000;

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
  for (const [key, item] of Object.entries(value)) {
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

function scheduleIdle(run: (deadline?: IdleDeadline) => void): void {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback((deadline) => run(deadline), { timeout: 1000 });
  } else {
    setTimeout(() => run(), 0);
  }
}

/** Estimates export bytes without blocking the UI thread on large worlds. */
export function estimateExportBytesAsync(state: GameState, appVersion = APP_VERSION): Promise<number> {
  const envelope = createExportEnvelope(state, appVersion, '1970-01-01T00:00:00.000Z');
  const iterator = jsonChunks(envelope);

  return new Promise((resolve, reject) => {
    const encoder = new TextEncoder();
    let bytes = 0;
    const run = (deadline?: IdleDeadline) => {
      try {
        const start = performance.now();
        let processed = 0;
        while (true) {
          const next = iterator.next();
          if (next.done) {
            resolve(bytes);
            return;
          }
          bytes += encoder.encode(next.value).byteLength;
          processed += 1;
          if (deadline && processed >= MAX_CHUNKS_PER_SLICE) break;
          const remaining = deadline ? deadline.timeRemaining() : IDLE_BUDGET_MS - (performance.now() - start);
          if (remaining <= 0) break;
        }
        scheduleIdle(run);
      } catch (error) {
        reject(error);
      }
    };
    scheduleIdle(run);
  });
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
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

function downloadExportBlob(parts: BlobPart[], filename: string): void {
  const blob = new Blob(parts, { type: 'application/json' });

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

async function writeNativeExportFile(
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

export async function exportCareer(
  state: GameState,
  worldName = '',
): Promise<CareerExportResult> {
  const exportedAt = new Date();
  const envelope = createExportEnvelope(state, APP_VERSION, exportedAt.toISOString());
  const filename = exportFileName(state.seed, exportedAt);

  if (!Capacitor.isNativePlatform()) {
    const { parts, bytes } = await buildExportBlobParts(envelope);
    downloadExportBlob(parts, filename);
    return { filename, bytes, method: 'download' };
  }

  const { uri, bytes } = await writeNativeExportFile(envelope, `exports/${filename}`);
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

function readBlobBytes(blob: Blob): Promise<Uint8Array> {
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

async function parseJsonBlob(file: Blob): Promise<unknown> {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let offset = 0;
  let eof = file.size === 0;
  let buf = '';
  let pos = 0;
  let lastYield = performance.now();

  const pullMore = async (): Promise<boolean> => {
    if (eof) return false;
    const end = Math.min(file.size, offset + STREAM_SLICE_BYTES);
    const bytes = await readBlobBytes(file.slice(offset, end));
    offset = end;
    eof = offset >= file.size;
    if (pos > 65_536) {
      buf = buf.slice(pos);
      pos = 0;
    }
    buf += decoder.decode(bytes, { stream: !eof });
    if (performance.now() - lastYield >= 12) {
      await yieldToMain();
      lastYield = performance.now();
    }
    return true;
  };

  if (!eof) await pullMore();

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

/** Streams and validates an exported world JSON file without hitting V8's max string limit. */
export async function parseExportFile(file: Blob): Promise<ImportPreview> {
  let raw: unknown;
  try {
    raw = await parseJsonBlob(file);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ImportValidationError(['The file is not valid JSON.']);
    }
    throw error;
  }
  return validateExportEnvelope(raw, file.size);
}
