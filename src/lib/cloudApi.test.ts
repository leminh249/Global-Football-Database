import { DecompressionStream as NodeDecompressionStream } from 'node:stream/web';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../domain/types';
import { makeGameState } from '../test/fixtures';
import { sha256Hex } from './syncEncoder';
import {
  CloudApiError,
  deleteCloudWorld,
  downloadCloudWorld,
  fetchCurrentUser,
  listCloudWorlds,
  loginAccount,
  logoutAccount,
  registerAccount,
  uploadCloudWorld,
  type CloudUser,
  type CloudWorldSummary,
  type DownloadedCloudWorld,
  type UploadCloudWorldInput,
} from './cloudApi';

const fetchMock = vi.fn<typeof fetch>();

const user: CloudUser = { id: 'u1', email: 'me@example.com' };
const summary: CloudWorldSummary = {
  id: 'w1',
  name: 'My World',
  seed: 'seed-1',
  seasonYear: 2026,
  currentWeek: 7,
  clubCount: 42,
  revision: 3,
  sizeBytes: 1234,
  updatedAt: '2026-11-20T10:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function errorResponse(
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
): Response {
  return jsonResponse({ error, ...extra }, status);
}

type DownloadOptions = {
  previous?: boolean;
  identity?: boolean;
  name?: string;
  seed?: string;
  stateBytes?: Uint8Array;
  contentSha256?: string;
  stateSha256?: string;
};

async function downloadResponse(state: GameState, options: DownloadOptions = {}): Promise<Response> {
  const raw = options.stateBytes ?? new TextEncoder().encode(JSON.stringify(state));
  const gz = gzipSync(raw);
  const headers = new Headers({
    'X-World-Id': 'w1',
    'X-World-Name': encodeURIComponent(options.name ?? summary.name),
    'X-World-Seed': encodeURIComponent(options.seed ?? summary.seed),
    'X-World-Season-Year': String(summary.seasonYear),
    'X-World-Current-Week': String(summary.currentWeek),
    'X-World-Club-Count': String(summary.clubCount),
    'X-World-Revision': String(options.previous ? summary.revision - 1 : summary.revision),
    'X-World-Updated-At': summary.updatedAt,
    'X-World-State-SHA256': options.stateSha256 ?? (await sha256Hex(raw)),
    'X-World-Encoding': options.identity ? 'identity' : 'gzip',
  });
  if (!options.identity) {
    headers.set('X-World-Content-SHA256', options.contentSha256 ?? (await sha256Hex(gz)));
  }
  if (options.previous) headers.set('X-World-Is-Previous', '1');
  return new Response((options.identity ? raw : gz) as BodyInit, { headers });
}

function uploadInput(overrides: Partial<UploadCloudWorldInput> = {}): UploadCloudWorldInput {
  return {
    id: 'w1',
    name: summary.name,
    seed: summary.seed,
    seasonYear: summary.seasonYear,
    currentWeek: summary.currentWeek,
    clubCount: summary.clubCount,
    body: new Uint8Array([1, 2, 3]),
    encoding: 'gzip',
    contentSha256: 'a'.repeat(64),
    stateSha256: 'b'.repeat(64),
    ...overrides,
  };
}

function lastInit(): RequestInit {
  return fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
}

function lastHeaders(): Headers {
  return new Headers(lastInit().headers);
}

describe('cloud API client', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    // Deterministic gzip support; individual tests override this to simulate old browsers.
    vi.stubGlobal('DecompressionStream', NodeDecompressionStream);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('auth and list', () => {
    it('registerAccount posts JSON credentials and returns the user', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ user }, 201));

      await expect(registerAccount('me@example.com', 'hunter22')).resolves.toEqual(user);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/auth/register');
      expect(lastInit()).toMatchObject({ method: 'POST', credentials: 'same-origin' });
      expect(lastHeaders().get('content-type')).toBe('application/json');
      expect(JSON.parse(String(lastInit().body))).toEqual({
        email: 'me@example.com',
        password: 'hunter22',
      });
    });

    it('loginAccount posts JSON credentials and returns the user', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ user }));

      await expect(loginAccount('me@example.com', 'hunter22')).resolves.toEqual(user);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/auth/login');
      expect(lastInit()).toMatchObject({ method: 'POST', credentials: 'same-origin' });
    });

    it('fetchCurrentUser returns the user and logoutAccount posts without a body', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ user }));
      await expect(fetchCurrentUser()).resolves.toEqual(user);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/auth/me');
      expect(lastInit().credentials).toBe('same-origin');

      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      await expect(logoutAccount()).resolves.toBeUndefined();
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/auth/logout');
      expect(lastInit()).toMatchObject({ method: 'POST', credentials: 'same-origin' });
    });

    it('listCloudWorlds parses summaries from the response', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ worlds: [summary] }));

      await expect(listCloudWorlds()).resolves.toEqual([summary]);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/worlds');
      expect(lastInit().credentials).toBe('same-origin');
    });
  });

  describe('uploadCloudWorld', () => {
    it('sends metadata, both hashes and gzip headers, with base revision only', async () => {
      fetchMock.mockResolvedValue(jsonResponse(summary, 201));
      const input = uploadInput({ baseRevision: 2 });

      await expect(uploadCloudWorld(input)).resolves.toEqual(summary);

      const url = String(fetchMock.mock.calls.at(-1)?.[0]);
      expect(url.startsWith('/api/worlds/w1?')).toBe(true);
      const params = new URL(url, 'http://localhost').searchParams;
      expect(params.get('name')).toBe(summary.name);
      expect(params.get('seed')).toBe(summary.seed);
      expect(params.get('seasonYear')).toBe('2026');
      expect(params.get('currentWeek')).toBe('7');
      expect(params.get('clubCount')).toBe('42');

      expect(lastInit()).toMatchObject({ method: 'PUT', credentials: 'same-origin' });
      expect(lastInit().body).toBe(input.body);
      const headers = lastHeaders();
      expect(headers.get('content-type')).toBe('application/json');
      expect(headers.get('x-content-sha256')).toBe(input.contentSha256);
      expect(headers.get('x-state-sha256')).toBe(input.stateSha256);
      expect(headers.get('content-encoding')).toBe('gzip');
      expect(headers.get('x-world-encoding')).toBe('gzip');
      expect(headers.get('x-base-revision')).toBe('2');
      expect(headers.has('x-overwrite-revision')).toBe(false);
    });

    it('sends overwrite revision and plain JSON for identity uploads', async () => {
      fetchMock.mockResolvedValue(jsonResponse(summary));
      const input = uploadInput({ encoding: 'identity', overwriteRevision: 7 });

      await expect(uploadCloudWorld(input)).resolves.toEqual(summary);

      const headers = lastHeaders();
      expect(headers.get('x-overwrite-revision')).toBe('7');
      expect(headers.has('x-base-revision')).toBe(false);
      expect(headers.has('content-encoding')).toBe(false);
      expect(headers.has('x-world-encoding')).toBe(false);
      expect(headers.get('x-content-sha256')).toBe(input.contentSha256);
      expect(headers.get('x-state-sha256')).toBe(input.stateSha256);
    });
  });

  describe('error mapping', () => {
    it('maps 409 to conflict with the world from the body', async () => {
      fetchMock.mockResolvedValue(
        errorResponse(409, 'conflict', { message: 'Changed elsewhere', world: summary }),
      );

      const result = await uploadCloudWorld(uploadInput()).catch((error: unknown) => error);
      expect(result).toBeInstanceOf(CloudApiError);
      const apiError = result as CloudApiError;
      expect(apiError).toMatchObject({
        status: 409,
        code: 'conflict',
        message: 'Changed elsewhere',
        world: summary,
      });
    });

    it('maps 401 to unauthorized and 404 to not-found', async () => {
      fetchMock.mockResolvedValueOnce(errorResponse(401, 'unauthorized', { message: 'Log in' }));
      await expect(listCloudWorlds()).rejects.toMatchObject({
        status: 401,
        code: 'unauthorized',
        message: 'Log in',
      });

      fetchMock.mockResolvedValueOnce(errorResponse(404, 'not_found', { message: 'Gone' }));
      await expect(deleteCloudWorld('w1', 3)).rejects.toMatchObject({
        status: 404,
        code: 'not-found',
        message: 'Gone',
      });
    });

    it('maps a rejected fetch to network', async () => {
      fetchMock.mockRejectedValue(new Error('offline'));

      await expect(listCloudWorlds()).rejects.toMatchObject({
        status: 0,
        code: 'network',
      });
    });

    it('maps 5xx and non-JSON error bodies to server, other statuses to unknown', async () => {
      fetchMock.mockResolvedValueOnce(errorResponse(503, 'internal', { message: 'Down' }));
      await expect(listCloudWorlds()).rejects.toMatchObject({ status: 503, code: 'server' });

      fetchMock.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 502 }));
      await expect(listCloudWorlds()).rejects.toMatchObject({ status: 502, code: 'server' });

      fetchMock.mockResolvedValueOnce(errorResponse(429, 'rate_limited'));
      await expect(listCloudWorlds()).rejects.toMatchObject({ status: 429, code: 'unknown' });
    });
  });

  describe('downloadCloudWorld', () => {
    it('verifies both hashes, gunzips, then parses the state and metadata', async () => {
      const state = makeGameState();
      fetchMock.mockResolvedValue(await downloadResponse(state));

      const result = await downloadCloudWorld('w1');
      expect(result.state).toEqual(state);
      expect(result.isPrevious).toBe(false);
      expect(result.summary).toEqual({
        id: 'w1',
        name: summary.name,
        seed: summary.seed,
        seasonYear: summary.seasonYear,
        currentWeek: summary.currentWeek,
        clubCount: summary.clubCount,
        revision: summary.revision,
        sizeBytes: new TextEncoder().encode(JSON.stringify(state)).byteLength,
        updatedAt: summary.updatedAt,
      });
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/worlds/w1');
      expect(lastInit().credentials).toBe('same-origin');
    });

    it('requests version=previous and reports isPrevious from the header', async () => {
      const state = makeGameState();
      fetchMock.mockResolvedValue(await downloadResponse(state, { previous: true }));

      const result = await downloadCloudWorld('w1', { previous: true });
      expect(result.isPrevious).toBe(true);
      expect(result.summary.revision).toBe(summary.revision - 1);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/worlds/w1?version=previous');
    });

    it('rejects a flipped gzip byte with integrity and returns no state', async () => {
      const response = await downloadResponse(makeGameState());
      const bytes = new Uint8Array(await response.arrayBuffer());
      bytes[bytes.length - 1] ^= 0xff;
      const flipped = new Response(bytes, { headers: response.headers });
      fetchMock.mockResolvedValue(flipped);

      let resolved: DownloadedCloudWorld | undefined;
      let thrown: unknown;
      try {
        resolved = await downloadCloudWorld('w1');
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(CloudApiError);
      expect((thrown as CloudApiError).code).toBe('integrity');
      expect(resolved).toBeUndefined();
      expect(thrown).not.toHaveProperty('state');
    });

    it('rejects a state hash mismatch after decompression', async () => {
      const state = makeGameState();
      const originalSha = await sha256Hex(new TextEncoder().encode(JSON.stringify(state)));
      const tampered = new TextEncoder().encode(JSON.stringify({ ...state, seed: 'tampered' }));
      fetchMock.mockResolvedValue(
        await downloadResponse(state, { stateBytes: tampered, stateSha256: originalSha }),
      );

      await expect(downloadCloudWorld('w1')).rejects.toMatchObject({ code: 'integrity' });
    });

    it('rejects a malformed state body after hashes pass', async () => {
      const bytes = new TextEncoder().encode('{not json');
      fetchMock.mockResolvedValue(await downloadResponse(makeGameState(), { stateBytes: bytes }));

      await expect(downloadCloudWorld('w1')).rejects.toMatchObject({ code: 'integrity' });
    });

    it('parses exact JSON on the identity path, verifying only the state hash', async () => {
      vi.stubGlobal('DecompressionStream', undefined);
      const state = makeGameState();
      fetchMock.mockResolvedValue(await downloadResponse(state, { identity: true }));

      const result = await downloadCloudWorld('w1');
      expect(result.state).toEqual(state);
      expect(result.summary.sizeBytes).toBe(
        new TextEncoder().encode(JSON.stringify(state)).byteLength,
      );
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/worlds/w1?encoding=identity');
    });

    it('requests encoding=identity together with version=previous when unsupported', async () => {
      vi.stubGlobal('DecompressionStream', undefined);
      const state = makeGameState();
      fetchMock.mockResolvedValue(
        await downloadResponse(state, { identity: true, previous: true }),
      );

      const result = await downloadCloudWorld('w1', { previous: true });
      expect(result.isPrevious).toBe(true);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(
        '/api/worlds/w1?version=previous&encoding=identity',
      );
    });

    it('fails with integrity if the server sends gzip without DecompressionStream', async () => {
      vi.stubGlobal('DecompressionStream', undefined);
      fetchMock.mockResolvedValue(await downloadResponse(makeGameState()));

      await expect(downloadCloudWorld('w1')).rejects.toMatchObject({ code: 'integrity' });
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/worlds/w1?encoding=identity');
    });

    it('rejects a bad state hash on the identity path', async () => {
      vi.stubGlobal('DecompressionStream', undefined);
      const state = makeGameState();
      fetchMock.mockResolvedValue(
        await downloadResponse(state, { identity: true, stateSha256: 'f'.repeat(64) }),
      );

      await expect(downloadCloudWorld('w1')).rejects.toMatchObject({ code: 'integrity' });
    });

    it('URL-decodes the name and seed metadata headers', async () => {
      const state = makeGameState();
      const name = 'A & B / C';
      const seed = 'x y+z';
      fetchMock.mockResolvedValue(await downloadResponse(state, { name, seed }));

      const result = await downloadCloudWorld('w1');
      expect(result.summary.name).toBe(name);
      expect(result.summary.seed).toBe(seed);
    });

    it('maps a failed body stream read to network with the original error text', async () => {
      const response = new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error('boom'));
          },
        }),
      );
      fetchMock.mockResolvedValue(response);

      const thrown = await downloadCloudWorld('w1').catch((error: unknown) => error);
      expect(thrown).toBeInstanceOf(CloudApiError);
      expect(thrown).toMatchObject({
        status: 200,
        code: 'network',
      });
      expect((thrown as CloudApiError).message).toContain('boom');
    });

    it('maps malformed percent-encoding in a metadata header to integrity', async () => {
      const response = await downloadResponse(makeGameState());
      response.headers.set('X-World-Name', '%E0%A4%A');
      fetchMock.mockResolvedValue(response);

      const thrown = await downloadCloudWorld('w1').catch((error: unknown) => error);
      expect(thrown).toBeInstanceOf(CloudApiError);
      expect(thrown).toMatchObject({
        status: 200,
        code: 'integrity',
        message: 'Cloud world metadata is malformed',
      });
    });
  });

  describe('deleteCloudWorld', () => {
    it('sends the expected revision header and ignores the 204 body', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

      await expect(deleteCloudWorld('w1', 5)).resolves.toBeUndefined();
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/worlds/w1');
      expect(lastInit()).toMatchObject({ method: 'DELETE', credentials: 'same-origin' });
      expect(lastHeaders().get('x-expected-revision')).toBe('5');
    });
  });
});
