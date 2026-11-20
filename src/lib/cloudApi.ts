import type { GameState } from '../domain/types';
import { sha256Hex, type WorldEncoding } from './syncEncoder';

export type CloudUser = { id: string; email: string };

export type CloudWorldSummary = {
  id: string;
  name: string;
  seed: string;
  seasonYear: number;
  currentWeek: number;
  clubCount: number;
  revision: number;
  sizeBytes: number;
  updatedAt: string;
};

export type DownloadedCloudWorld = {
  summary: CloudWorldSummary;
  state: GameState;
  isPrevious: boolean;
};

export type UploadCloudWorldInput = {
  id: string;
  name: string;
  seed: string;
  seasonYear: number;
  currentWeek: number;
  clubCount: number;
  body: Uint8Array;
  encoding: WorldEncoding;
  contentSha256: string;
  stateSha256: string;
  baseRevision?: number;
  overwriteRevision?: number;
};

export type CloudApiErrorCode =
  | 'conflict'
  | 'unauthorized'
  | 'not-found'
  | 'integrity'
  | 'network'
  | 'server'
  | 'unknown';

export class CloudApiError extends Error {
  readonly status: number;
  readonly code: CloudApiErrorCode;
  readonly world?: CloudWorldSummary;

  constructor(status: number, code: CloudApiErrorCode, message: string, world?: CloudWorldSummary) {
    super(message);
    this.name = 'CloudApiError';
    this.status = status;
    this.code = code;
    if (world !== undefined) this.world = world;
  }
}

type ErrorBody = { message?: unknown; world?: unknown };

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, credentials: 'same-origin' });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new CloudApiError(0, 'network', `Network request failed: ${detail}`);
  }
  if (!response.ok) await rejectWithApiError(response);
  return response;
}

function errorCodeForStatus(status: number): CloudApiErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  if (status >= 500) return 'server';
  return 'unknown';
}

async function rejectWithApiError(response: Response): Promise<never> {
  let body: ErrorBody | undefined;
  try {
    const parsed: unknown = JSON.parse(await response.text());
    if (typeof parsed === 'object' && parsed !== null) body = parsed as ErrorBody;
  } catch {
    // A body that is not our JSON error envelope is a server/proxy failure.
  }
  if (!body) {
    throw new CloudApiError(response.status, 'server', `Server returned ${response.status}`);
  }
  const message =
    typeof body.message === 'string' ? body.message : `Server returned ${response.status}`;
  const world = isWorldSummary(body.world) ? body.world : undefined;
  throw new CloudApiError(response.status, errorCodeForStatus(response.status), message, world);
}

async function readJson<T>(response: Response): Promise<T> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    throw new CloudApiError(response.status, 'integrity', 'Could not read response body');
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new CloudApiError(response.status, 'integrity', 'Response body was not valid JSON');
  }
}

function isWorldSummary(value: unknown): value is CloudWorldSummary {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<CloudWorldSummary>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.seed === 'string' &&
    typeof candidate.revision === 'number'
  );
}

function isUser(value: unknown): value is CloudUser {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<CloudUser>;
  return typeof candidate.id === 'string' && typeof candidate.email === 'string';
}

async function readUser(response: Response): Promise<CloudUser> {
  const body = await readJson<{ user?: unknown }>(response);
  if (!isUser(body.user)) {
    throw new CloudApiError(response.status, 'integrity', 'Response missing user');
  }
  return body.user;
}

function jsonRequest(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

export async function registerAccount(email: string, password: string): Promise<CloudUser> {
  const response = await request('/api/auth/register', jsonRequest('POST', { email, password }));
  return readUser(response);
}

export async function loginAccount(email: string, password: string): Promise<CloudUser> {
  const response = await request('/api/auth/login', jsonRequest('POST', { email, password }));
  return readUser(response);
}

export async function logoutAccount(): Promise<void> {
  await request('/api/auth/logout', { method: 'POST' });
}

export async function fetchCurrentUser(): Promise<CloudUser> {
  const response = await request('/api/auth/me');
  return readUser(response);
}

export async function listCloudWorlds(): Promise<CloudWorldSummary[]> {
  const response = await request('/api/worlds');
  const body = await readJson<{ worlds?: unknown }>(response);
  if (!Array.isArray(body.worlds)) {
    throw new CloudApiError(response.status, 'integrity', 'Response missing worlds');
  }
  return body.worlds as CloudWorldSummary[];
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>, status: number): Promise<Uint8Array> {
  try {
    const source = new ReadableStream<BufferSource>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const stream = source.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new CloudApiError(status, 'integrity', 'Could not decompress world state');
  }
}

function summaryFromDownloadHeaders(
  headers: Headers,
  sizeBytes: number,
  fallbackId: string,
  status: number,
): CloudWorldSummary {
  try {
    return {
      id: headers.get('x-world-id') ?? fallbackId,
      name: decodeURIComponent(headers.get('x-world-name') ?? ''),
      seed: decodeURIComponent(headers.get('x-world-seed') ?? ''),
      seasonYear: Number(headers.get('x-world-season-year')),
      currentWeek: Number(headers.get('x-world-current-week')),
      clubCount: Number(headers.get('x-world-club-count')),
      revision: Number(headers.get('x-world-revision')),
      sizeBytes,
      updatedAt: headers.get('x-world-updated-at') ?? '',
    };
  } catch (cause) {
    if (cause instanceof CloudApiError) throw cause;
    throw new CloudApiError(status, 'integrity', 'Cloud world metadata is malformed');
  }
}

export async function downloadCloudWorld(
  id: string,
  options: { previous?: boolean } = {},
): Promise<DownloadedCloudWorld> {
  const params = new URLSearchParams();
  if (options.previous) params.set('version', 'previous');
  // Browsers without DecompressionStream ask the server for the uncompressed fallback.
  if (typeof DecompressionStream === 'undefined') params.set('encoding', 'identity');

  const query = params.toString();
  const path = `/api/worlds/${encodeURIComponent(id)}${query ? `?${query}` : ''}`;
  const response = await request(path);
  const status = response.status;
  const headers = response.headers;
  let received: Uint8Array<ArrayBuffer>;
  try {
    received = new Uint8Array(await response.arrayBuffer());
  } catch (cause) {
    if (cause instanceof CloudApiError) throw cause;
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new CloudApiError(status, 'network', `Could not read response body: ${detail}`);
  }
  const encoding = headers.get('x-world-encoding');
  const stateSha256 = (headers.get('x-world-state-sha256') ?? '').toLowerCase();

  let stateBytes: Uint8Array;
  if (encoding === 'identity') {
    if ((await sha256Hex(received)) !== stateSha256) {
      throw new CloudApiError(status, 'integrity', 'World state hash mismatch');
    }
    stateBytes = received;
  } else if (encoding === 'gzip') {
    if (typeof DecompressionStream === 'undefined') {
      throw new CloudApiError(status, 'integrity', 'Gzip world cannot be decompressed');
    }
    const contentSha256 = (headers.get('x-world-content-sha256') ?? '').toLowerCase();
    if ((await sha256Hex(received)) !== contentSha256) {
      throw new CloudApiError(status, 'integrity', 'World content hash mismatch');
    }
    stateBytes = await gunzip(received, status);
    if ((await sha256Hex(stateBytes)) !== stateSha256) {
      throw new CloudApiError(status, 'integrity', 'World state hash mismatch');
    }
  } else {
    throw new CloudApiError(status, 'integrity', `Unknown world encoding: ${encoding ?? 'none'}`);
  }

  let state: GameState;
  try {
    state = JSON.parse(new TextDecoder().decode(stateBytes)) as GameState;
  } catch {
    throw new CloudApiError(status, 'integrity', 'World state is not valid JSON');
  }

  return {
    summary: summaryFromDownloadHeaders(headers, stateBytes.byteLength, id, status),
    state,
    isPrevious: headers.get('x-world-is-previous') === '1',
  };
}

export async function uploadCloudWorld(input: UploadCloudWorldInput): Promise<CloudWorldSummary> {
  const params = new URLSearchParams({
    name: input.name,
    seed: input.seed,
    seasonYear: String(input.seasonYear),
    currentWeek: String(input.currentWeek),
    clubCount: String(input.clubCount),
  });
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-content-sha256': input.contentSha256,
    'x-state-sha256': input.stateSha256,
  };
  if (input.encoding === 'gzip') {
    headers['content-encoding'] = 'gzip';
    headers['x-world-encoding'] = 'gzip';
  }
  if (input.baseRevision !== undefined) {
    headers['x-base-revision'] = String(input.baseRevision);
  }
  if (input.overwriteRevision !== undefined) {
    headers['x-overwrite-revision'] = String(input.overwriteRevision);
  }

  const response = await request(`/api/worlds/${encodeURIComponent(input.id)}?${params.toString()}`, {
    method: 'PUT',
    headers,
    body: input.body as BodyInit,
  });
  return readJson<CloudWorldSummary>(response);
}

export async function deleteCloudWorld(id: string, expectedRevision: number): Promise<void> {
  await request(`/api/worlds/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'x-expected-revision': String(expectedRevision) },
  });
}
