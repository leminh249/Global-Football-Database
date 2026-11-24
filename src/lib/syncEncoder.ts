import type { GameState } from '../domain/types';

export type WorldEncoding = 'gzip' | 'identity';

export type EncodedWorldState = {
  body: Uint8Array;
  encoding: WorldEncoding;
  contentSha256: string;
  stateSha256: string;
  sizeBytes: number;
};

type WorkerSuccess = {
  id: number;
  ok: true;
  body: ArrayBuffer | ArrayBufferView;
  encoding: WorldEncoding;
  contentSha256: string;
  stateSha256: string;
  sizeBytes: number;
};

type WorkerFailure = { id: number; ok: false; error: string };

type WorkerResponse = WorkerSuccess | WorkerFailure;

const WORKER_TIMEOUT_MS = 30_000;

type PendingRequest = {
  state: GameState;
  resolve: (encoded: EncodedWorldState) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

const pending = new Map<number, PendingRequest>();
let nextId = 1;
let worker: Worker | null | undefined;

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('crypto.subtle is required for SHA-256 hashing');
  }
  const data = new Uint8Array(bytes.byteLength);
  data.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function encodeWorldStateInMemory(state: GameState): Promise<EncodedWorldState> {
  const raw = new TextEncoder().encode(JSON.stringify(state));
  const stateSha256 = await sha256Hex(raw);

  let body: Uint8Array;
  let encoding: WorldEncoding;
  if (typeof CompressionStream === 'undefined') {
    body = raw;
    encoding = 'identity';
  } else {
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
    const buffer = await new Response(stream).arrayBuffer();
    // Own the bytes: the worker transfers body.buffer, so never return a view.
    body = new Uint8Array(buffer.slice(0));
    encoding = 'gzip';
  }

  return {
    body,
    encoding,
    contentSha256: await sha256Hex(body),
    stateSha256,
    sizeBytes: raw.byteLength,
  };
}

function isBody(value: unknown): value is ArrayBuffer | ArrayBufferView {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

function copyBody(body: ArrayBuffer | ArrayBufferView): Uint8Array {
  const view = body instanceof ArrayBuffer
    ? new Uint8Array(body)
    : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  return view.slice();
}

function discardWorker(): void {
  const instance = worker;
  worker = null;
  try {
    instance?.terminate();
  } catch {
    // The worker is already discarded; termination is best-effort.
  }
}

function onTimeout(id: number): void {
  const entry = pending.get(id);
  if (!entry) return;
  clearTimeout(entry.timeout);
  pending.delete(id);
  discardWorker();
  void encodeWorldStateInMemory(entry.state).then(entry.resolve, entry.reject);
}

function onMessage(event: MessageEvent): void {
  const message = event.data as WorkerResponse | undefined;
  if (!message || typeof message.id !== 'number') return;

  const entry = pending.get(message.id);
  if (!entry) return;
  clearTimeout(entry.timeout);
  pending.delete(message.id);

  if (!message.ok) {
    entry.reject(new Error(message.error || 'Sync encoder failed'));
    return;
  }

  try {
    if (!isBody(message.body)) throw new Error('Sync encoder returned an invalid body');
    entry.resolve({
      body: copyBody(message.body),
      encoding: message.encoding,
      contentSha256: message.contentSha256,
      stateSha256: message.stateSha256,
      sizeBytes: message.sizeBytes,
    });
  } catch (error) {
    entry.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

function onError(event: ErrorEvent): void {
  const detail = event.message || 'unknown error';
  for (const [id, entry] of pending) {
    clearTimeout(entry.timeout);
    pending.delete(id);
    entry.reject(new Error(`Sync encoder worker failed: ${detail}`));
  }
  discardWorker();
}

function ensureWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined') {
    worker = null;
    return null;
  }

  try {
    const instance = new Worker(new URL('./syncWorker.ts', import.meta.url), { type: 'module' });
    instance.addEventListener('message', onMessage);
    instance.addEventListener('error', onError);
    worker = instance;
  } catch {
    worker = null;
  }
  return worker;
}

export function encodeWorldState(state: GameState): Promise<EncodedWorldState> {
  const instance = ensureWorker();
  if (!instance) return encodeWorldStateInMemory(state);

  const id = nextId;
  nextId += 1;
  return new Promise<EncodedWorldState>((resolve, reject) => {
    const timeout = setTimeout(() => onTimeout(id), WORKER_TIMEOUT_MS);
    pending.set(id, { state, resolve, reject, timeout });
    try {
      instance.postMessage({ id, state });
    } catch (error) {
      clearTimeout(timeout);
      pending.delete(id);
      reject(error);
    }
  });
}
