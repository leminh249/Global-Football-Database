// @vitest-environment node
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WorldSummary } from './worlds.ts';
import {
  registerUser,
  startTestServer,
  type TestServer,
} from './testHelpers.ts';

let server: TestServer;
beforeAll(async () => {
  // This file registers ~20 users against one server; lift the default 20/10min IP limit.
  server = await startTestServer({ authRateMax: 1000 });
});
afterAll(async () => {
  await server.close();
});

type SeededState = { raw: Buffer; gzip: Buffer; contentSha: string; stateSha: string };

function makeState(value: unknown): SeededState {
  const raw = Buffer.from(JSON.stringify(value), 'utf8');
  const gzip = gzipSync(raw);
  return {
    raw,
    gzip,
    contentSha: createHash('sha256').update(gzip).digest('hex'),
    stateSha: createHash('sha256').update(raw).digest('hex'),
  };
}

async function seedWorld(
  pool: Pool,
  userId: string,
  id: string,
  options: { updatedAt?: string; withPrevious?: boolean; name?: string; seed?: string } = {},
): Promise<{ current: SeededState; previous: SeededState | null }> {
  const current = makeState({ world: id, version: 'current' });
  const previous = options.withPrevious ? makeState({ world: id, version: 'previous' }) : null;
  await pool.query(
    `insert into worlds
       (user_id, id, name, seed, season_year, current_week, club_count, revision,
        state, content_sha256, state_sha256,
        previous_state, previous_content_sha256, previous_state_sha256,
        size_bytes, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
    [
      userId,
      id,
      options.name ?? `World ${id}`,
      options.seed ?? `seed-${id}`,
      2026,
      12,
      20,
      3,
      current.gzip,
      current.contentSha,
      current.stateSha,
      previous?.gzip ?? null,
      previous?.contentSha ?? null,
      previous?.stateSha ?? null,
      current.gzip.length,
      options.updatedAt ?? '2026-01-02T03:04:05.000Z',
    ],
  );
  return { current, previous };
}

type PutOptions = {
  baseRevision?: number;
  overwriteRevision?: number;
  name?: string;
  seed?: string;
  seasonYear?: number;
  currentWeek?: number;
  clubCount?: number;
  contentSha?: string;
  /** `null` omits the header entirely. */
  stateSha?: string | null;
  /** Override or disable (`null`) the x-world-encoding header. */
  worldEncoding?: string | null;
  /** Raw content-encoding header (e.g. 'gzip', 'br'). */
  contentEncoding?: string;
  /** Send identity JSON instead of gzip. */
  identity?: boolean;
  /** Send these exact uncompressed bytes instead of JSON.stringify(state). */
  rawBody?: Buffer;
};

async function putWorld(
  baseUrl: string,
  cookie: string,
  id: string,
  state: unknown,
  opts: PutOptions = {},
): Promise<Response> {
  const raw = opts.rawBody ?? Buffer.from(JSON.stringify(state), 'utf8');
  const body = opts.identity ? raw : gzipSync(raw);
  const headers: Record<string, string> = {
    cookie,
    'content-type': 'application/json',
    'x-content-sha256': opts.contentSha ?? createHash('sha256').update(body).digest('hex'),
  };
  const stateSha = opts.stateSha === null ? null : (opts.stateSha ?? createHash('sha256').update(raw).digest('hex'));
  if (stateSha) headers['x-state-sha256'] = stateSha;
  const worldEncoding = opts.identity
    ? null
    : opts.worldEncoding !== undefined
      ? opts.worldEncoding
      : 'gzip';
  if (worldEncoding) headers['x-world-encoding'] = worldEncoding;
  if (opts.contentEncoding) headers['content-encoding'] = opts.contentEncoding;
  if (opts.baseRevision !== undefined) headers['x-base-revision'] = String(opts.baseRevision);
  if (opts.overwriteRevision !== undefined) headers['x-overwrite-revision'] = String(opts.overwriteRevision);
  const params = new URLSearchParams({
    name: opts.name ?? `World ${id}`,
    seed: opts.seed ?? `seed-${id}`,
    seasonYear: String(opts.seasonYear ?? 2026),
    currentWeek: String(opts.currentWeek ?? 12),
    clubCount: String(opts.clubCount ?? 20),
  });
  return fetch(`${baseUrl}/api/worlds/${id}?${params}`, {
    method: 'PUT',
    headers,
    body,
  });
}

function asSummary(res: Response): Promise<WorldSummary> {
  return res.json() as Promise<WorldSummary>;
}

describe('worlds', () => {
  it('lists worlds newest first with summaries only', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await seedWorld(server.pool, user.id, 'w-old', { updatedAt: '2026-01-01T00:00:00.000Z' });
    await seedWorld(server.pool, user.id, 'w-new', { updatedAt: '2026-02-01T00:00:00.000Z' });

    const res = await fetch(`${server.baseUrl}/api/worlds`, { headers: { cookie } });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { worlds: unknown[] };
    expect(body.worlds).toEqual([
      {
        id: 'w-new',
        name: 'World w-new',
        seed: 'seed-w-new',
        seasonYear: 2026,
        currentWeek: 12,
        clubCount: 20,
        revision: 3,
        sizeBytes: expect.any(Number),
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
      {
        id: 'w-old',
        name: 'World w-old',
        seed: 'seed-w-old',
        seasonYear: 2026,
        currentWeek: 12,
        clubCount: 20,
        revision: 3,
        sizeBytes: expect.any(Number),
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
  });

  it('returns gzip bytes and every download header', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    const name = 'My World ✓';
    const worldSeed = 'seed #1';
    const { current } = await seedWorld(server.pool, user.id, 'w1', {
      name,
      seed: worldSeed,
      updatedAt: '2026-03-04T05:06:07.890Z',
    });

    const res = await fetch(`${server.baseUrl}/api/worlds/w1`, { headers: { cookie } });

    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(current.gzip)).toBe(true);
    expect(res.headers.get('content-type')).toBe('application/octet-stream');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-world-id')).toBe('w1');
    expect(res.headers.get('x-world-name')).toBe(encodeURIComponent(name));
    expect(res.headers.get('x-world-seed')).toBe(encodeURIComponent(worldSeed));
    expect(res.headers.get('x-world-season-year')).toBe('2026');
    expect(res.headers.get('x-world-current-week')).toBe('12');
    expect(res.headers.get('x-world-club-count')).toBe('20');
    expect(res.headers.get('x-world-revision')).toBe('3');
    expect(res.headers.get('x-world-updated-at')).toBe('2026-03-04T05:06:07.890Z');
    expect(res.headers.get('x-world-content-sha256')).toBe(current.contentSha);
    expect(res.headers.get('x-world-state-sha256')).toBe(current.stateSha);
    expect(res.headers.get('x-world-encoding')).toBe('gzip');
    expect(res.headers.get('x-world-is-previous')).toBeNull();
  });

  it('returns the previous snapshot with revision current - 1', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    const { previous } = await seedWorld(server.pool, user.id, 'w-prev', {
      withPrevious: true,
    });

    const res = await fetch(`${server.baseUrl}/api/worlds/w-prev?version=previous`, {
      headers: { cookie },
    });

    expect(res.status).toBe(200);
    expect(previous).not.toBeNull();
    expect(Buffer.from(await res.arrayBuffer()).equals(previous!.gzip)).toBe(true);
    expect(res.headers.get('x-world-revision')).toBe('2');
    expect(res.headers.get('x-world-is-previous')).toBe('1');
    expect(res.headers.get('x-world-content-sha256')).toBe(previous!.contentSha);
    expect(res.headers.get('x-world-state-sha256')).toBe(previous!.stateSha);
  });

  it('returns 404 for a previous snapshot that does not exist', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await seedWorld(server.pool, user.id, 'w-no-prev');

    const res = await fetch(`${server.baseUrl}/api/worlds/w-no-prev?version=previous`, {
      headers: { cookie },
    });

    expect(res.status).toBe(404);
  });

  it('returns exact uncompressed JSON bytes for encoding=identity', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    const { current } = await seedWorld(server.pool, user.id, 'w-id');

    const res = await fetch(`${server.baseUrl}/api/worlds/w-id?encoding=identity`, {
      headers: { cookie },
    });

    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(current.raw)).toBe(true);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(res.headers.get('x-world-state-sha256')).toBe(current.stateSha);
    expect(res.headers.get('x-world-content-sha256')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects requests without a session', async () => {
    const list = await fetch(`${server.baseUrl}/api/worlds`);
    expect(list.status).toBe(401);

    const get = await fetch(`${server.baseUrl}/api/worlds/w1`);
    expect(get.status).toBe(401);
  });

  it('hides other users worlds and unknown ids behind 404', async () => {
    const owner = await registerUser(server.baseUrl);
    await seedWorld(server.pool, owner.user.id, 'w-secret');

    const stranger = await registerUser(server.baseUrl);

    const other = await fetch(`${server.baseUrl}/api/worlds/w-secret`, {
      headers: { cookie: stranger.cookie },
    });
    expect(other.status).toBe(404);

    const unknown = await fetch(`${server.baseUrl}/api/worlds/nope`, {
      headers: { cookie: stranger.cookie },
    });
    expect(unknown.status).toBe(404);
  });

  it('creates a world and reports revision 1', async () => {
    const { cookie } = await registerUser(server.baseUrl);

    const res = await putWorld(server.baseUrl, cookie, 'w-create', { world: 'w-create' });

    expect(res.status).toBe(201);
    const summary = await asSummary(res);
    expect(summary.id).toBe('w-create');
    expect(summary.name).toBe('World w-create');
    expect(summary.seed).toBe('seed-w-create');
    expect(summary.seasonYear).toBe(2026);
    expect(summary.currentWeek).toBe(12);
    expect(summary.clubCount).toBe(20);
    expect(summary.revision).toBe(1);
    expect(summary.sizeBytes).toBeGreaterThan(0);
    expect(summary.updatedAt).toBeTruthy();
  });

  it('updates with a base revision and moves the old state to previous', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    const v1 = { world: 'w-update', version: 'v1' };
    await putWorld(server.baseUrl, cookie, 'w-update', v1);

    const updated = await putWorld(server.baseUrl, cookie, 'w-update', { version: 'v2' }, {
      baseRevision: 1,
    });
    expect(updated.status).toBe(200);
    expect((await asSummary(updated)).revision).toBe(2);

    const prev = await fetch(`${server.baseUrl}/api/worlds/w-update?version=previous`, {
      headers: { cookie },
    });
    expect(prev.status).toBe(200);
    expect(prev.headers.get('x-world-revision')).toBe('1');
    expect(JSON.parse(gunzipSync(Buffer.from(await prev.arrayBuffer())).toString('utf8'))).toEqual(v1);
  });

  it('guards updates with revision checks', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    await putWorld(server.baseUrl, cookie, 'w-guard', { version: 'v1' });
    await putWorld(server.baseUrl, cookie, 'w-guard', { version: 'v2' }, { baseRevision: 1 });

    const stale = await putWorld(server.baseUrl, cookie, 'w-guard', { version: 'v3' }, {
      baseRevision: 1,
    });
    expect(stale.status).toBe(409);
    const conflict = (await stale.json()) as { error: string; world: { revision: number } };
    expect(conflict.error).toBe('conflict');
    expect(conflict.world.revision).toBe(2);

    expect((await putWorld(server.baseUrl, cookie, 'w-guard', { version: 'v3' }, {})).status).toBe(409);

    const forced = await putWorld(server.baseUrl, cookie, 'w-guard', { version: 'v3' }, {
      overwriteRevision: 2,
    });
    expect(forced.status).toBe(200);
    expect((await asSummary(forced)).revision).toBe(3);

    expect((await putWorld(server.baseUrl, cookie, 'w-guard', { version: 'v4' }, {
      overwriteRevision: 2,
    })).status).toBe(409);
  });

  it('returns 404 when the base revision points at a world deleted elsewhere', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await putWorld(server.baseUrl, cookie, 'w-gone', { version: 'v1' });
    await server.pool.query('delete from worlds where user_id = $1 and id = $2', [user.id, 'w-gone']);

    const res = await putWorld(server.baseUrl, cookie, 'w-gone', { version: 'v2' }, {
      baseRevision: 99,
    });

    expect(res.status).toBe(404);
  });

  it('keeps the overwritten state as previous after a forced overwrite', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    await putWorld(server.baseUrl, cookie, 'w-over', { version: 'v1' });
    await putWorld(server.baseUrl, cookie, 'w-over', { version: 'v2' }, { baseRevision: 1 });

    const forced = await putWorld(server.baseUrl, cookie, 'w-over', { version: 'v3' }, {
      overwriteRevision: 2,
    });
    expect(forced.status).toBe(200);

    const prev = await fetch(`${server.baseUrl}/api/worlds/w-over?version=previous`, {
      headers: { cookie },
    });
    expect(prev.status).toBe(200);
    expect(prev.headers.get('x-world-revision')).toBe('2');
    expect(JSON.parse(gunzipSync(Buffer.from(await prev.arrayBuffer())).toString('utf8'))).toEqual({
      version: 'v2',
    });
  });

  it('rejects tampered content and state hashes', async () => {
    const { cookie } = await registerUser(server.baseUrl);

    const tamperedContent = await putWorld(server.baseUrl, cookie, 'w-hash1', { version: 1 }, {
      contentSha: '0'.repeat(64),
    });
    expect(tamperedContent.status).toBe(400);

    const tamperedState = await putWorld(server.baseUrl, cookie, 'w-hash2', { version: 1 }, {
      stateSha: '0'.repeat(64),
    });
    expect(tamperedState.status).toBe(400);
  });

  it('accepts an identity body and stores it gzipped', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    const state = { world: 'w-plain', version: 'identity' };

    const res = await putWorld(server.baseUrl, cookie, 'w-plain', state, { identity: true });
    expect(res.status).toBe(201);

    const dl = await fetch(`${server.baseUrl}/api/worlds/w-plain`, { headers: { cookie } });
    const stored = Buffer.from(await dl.arrayBuffer());
    expect(stored.equals(gzipSync(Buffer.from(JSON.stringify(state), 'utf8')))).toBe(true);
  });

  it('rejects malformed gzip bodies', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    const raw = Buffer.from(JSON.stringify({ version: 1 }), 'utf8');

    const res = await fetch(
      `${server.baseUrl}/api/worlds/w-badzip?name=N&seed=S&seasonYear=2026&currentWeek=1&clubCount=0`,
      {
        method: 'PUT',
        headers: {
          cookie,
          'content-type': 'application/octet-stream',
          'x-world-encoding': 'gzip',
          'x-content-sha256': createHash('sha256').update(raw).digest('hex'),
          'x-state-sha256': createHash('sha256').update(raw).digest('hex'),
        },
        body: raw,
      },
    );

    expect(res.status).toBe(400);
  });

  it('rejects invalid ids and metadata', async () => {
    const { cookie } = await registerUser(server.baseUrl);

    expect((await putWorld(server.baseUrl, cookie, 'bad id', {})).status).toBe(400);
    expect((await putWorld(server.baseUrl, cookie, 'x'.repeat(101), {})).status).toBe(400);
    expect((await putWorld(server.baseUrl, cookie, 'w-meta', {}, { name: 'y'.repeat(201) })).status).toBe(400);
    expect((await putWorld(server.baseUrl, cookie, 'w-meta', {}, { seed: '' })).status).toBe(400);
    expect((await putWorld(server.baseUrl, cookie, 'w-meta', {}, { seasonYear: 1899 })).status).toBe(400);
    expect((await putWorld(server.baseUrl, cookie, 'w-meta', {}, { currentWeek: 41 })).status).toBe(400);
    expect((await putWorld(server.baseUrl, cookie, 'w-meta', {}, { clubCount: 5001 })).status).toBe(400);
  });

  it('requires a session to upload', async () => {
    const res = await fetch(
      `${server.baseUrl}/api/worlds/w-noauth?name=N&seed=S&seasonYear=2026&currentWeek=1&clubCount=0`,
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"v":1}' },
    );

    expect(res.status).toBe(401);
  });

  it('creates per-user rows for identical ids and keeps guarded writes 404', async () => {
    const owner = await registerUser(server.baseUrl);
    const ownerState = { version: 'owner' };
    await putWorld(server.baseUrl, owner.cookie, 'w-owned', ownerState, { name: 'Owner World' });
    const stranger = await registerUser(server.baseUrl);

    const created = await putWorld(server.baseUrl, stranger.cookie, 'w-owned', { version: 'stranger' }, {
      name: 'Stranger World',
    });
    expect(created.status).toBe(201);

    const ownerDl = await fetch(`${server.baseUrl}/api/worlds/w-owned`, {
      headers: { cookie: owner.cookie },
    });
    expect(ownerDl.status).toBe(200);
    expect(ownerDl.headers.get('x-world-name')).toBe(encodeURIComponent('Owner World'));
    expect(JSON.parse(gunzipSync(Buffer.from(await ownerDl.arrayBuffer())).toString('utf8'))).toEqual(ownerState);

    const strangerDl = await fetch(`${server.baseUrl}/api/worlds/w-owned`, {
      headers: { cookie: stranger.cookie },
    });
    expect(strangerDl.status).toBe(200);
    expect(strangerDl.headers.get('x-world-name')).toBe(encodeURIComponent('Stranger World'));
    expect(JSON.parse(gunzipSync(Buffer.from(await strangerDl.arrayBuffer())).toString('utf8'))).toEqual({
      version: 'stranger',
    });

    // Guarded writes for ids the stranger has never created still 404.
    expect((await putWorld(server.baseUrl, stranger.cookie, 'w-guarded-none', { version: 2 }, {
      overwriteRevision: 1,
    })).status).toBe(404);
    expect((await putWorld(server.baseUrl, stranger.cookie, 'w-guarded-none', { version: 2 }, {
      baseRevision: 1,
    })).status).toBe(404);
  });

  it('serializes concurrent creates: exactly one 201 and one 409', async () => {
    const { cookie } = await registerUser(server.baseUrl);

    const results = await Promise.all([
      putWorld(server.baseUrl, cookie, 'w-create-race', { version: 'v1' }, { name: 'First' }),
      putWorld(server.baseUrl, cookie, 'w-create-race', { version: 'v2' }, { name: 'Second' }),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    const conflict = (await results.find((res) => res.status === 409)!.json()) as {
      error: string;
      world: { revision: number };
    };
    expect(conflict.error).toBe('conflict');
    expect(conflict.world.revision).toBe(1);

    const list = await fetch(`${server.baseUrl}/api/worlds`, { headers: { cookie } });
    const body = (await list.json()) as { worlds: unknown[] };
    expect(body.worlds).toHaveLength(1);
  });

  it('accepts a documented content-encoding: gzip upload without x-world-encoding', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    const state = { world: 'w-ce-gzip', version: 'v1' };

    const res = await putWorld(server.baseUrl, cookie, 'w-ce-gzip', state, {
      contentEncoding: 'gzip',
      worldEncoding: null,
    });
    expect(res.status).toBe(201);

    const dl = await fetch(`${server.baseUrl}/api/worlds/w-ce-gzip`, { headers: { cookie } });
    const stored = Buffer.from(await dl.arrayBuffer());
    expect(stored.equals(gzipSync(Buffer.from(JSON.stringify(state), 'utf8')))).toBe(true);
  });

  it('rejects unsupported content encodings with 415', async () => {
    const { cookie } = await registerUser(server.baseUrl);

    const res = await putWorld(server.baseUrl, cookie, 'w-ce-br', { version: 1 }, {
      contentEncoding: 'br',
      worldEncoding: null,
    });

    expect(res.status).toBe(415);
  });

  it('serializes concurrent updates: exactly one 200 and one 409', async () => {
    const { cookie } = await registerUser(server.baseUrl);
    await putWorld(server.baseUrl, cookie, 'w-race', { version: 'v1' });

    const results = await Promise.all([
      putWorld(server.baseUrl, cookie, 'w-race', { version: 'v2' }, { baseRevision: 1 }),
      putWorld(server.baseUrl, cookie, 'w-race', { version: 'v3' }, { baseRevision: 1 }),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
  });

  it('rejects request bodies over maxWorldBytes with 413', async () => {
    const small = await startTestServer({ maxWorldBytes: 1024 });
    try {
      const { cookie } = await registerUser(small.baseUrl);

      const res = await putWorld(small.baseUrl, cookie, 'w-big', null, {
        rawBody: Buffer.from(crypto.getRandomValues(new Uint8Array(2048))),
      });

      expect(res.status).toBe(413);
    } finally {
      await small.close();
    }
  });

  it('rejects decompressed states over maxStateBytes with 413', async () => {
    const limited = await startTestServer({ maxStateBytes: 1024 * 1024 });
    try {
      const { cookie } = await registerUser(limited.baseUrl);

      const res = await putWorld(limited.baseUrl, cookie, 'w-bomb', null, {
        rawBody: Buffer.alloc(2 * 1024 * 1024),
      });

      expect(res.status).toBe(413);
    } finally {
      await limited.close();
    }
  });

  it('rejects delete without auth', async () => {
    const res = await fetch(`${server.baseUrl}/api/worlds/w1`, { method: 'DELETE' });
    expect(res.status).toBe(401);
  });

  it('rejects delete with missing revision header', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await seedWorld(server.pool, user.id, 'w-del-missing');

    const res = await fetch(`${server.baseUrl}/api/worlds/w-del-missing`, {
      method: 'DELETE',
      headers: { cookie },
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_revision');
  });

  it('rejects delete with malformed revision header', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await seedWorld(server.pool, user.id, 'w-del-badrev');

    const res = await fetch(`${server.baseUrl}/api/worlds/w-del-badrev`, {
      method: 'DELETE',
      headers: { cookie, 'x-expected-revision': 'abc' },
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_revision');
  });

  it('returns 409 conflict with current summary on stale delete revision', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await seedWorld(server.pool, user.id, 'w-del-stale', {
      updatedAt: '2026-03-04T05:06:07.890Z',
    });

    const res = await fetch(`${server.baseUrl}/api/worlds/w-del-stale`, {
      method: 'DELETE',
      headers: { cookie, 'x-expected-revision': '2' },
    });

    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; world: WorldSummary };
    expect(body.error).toBe('conflict');
    expect(body.world).toEqual({
      id: 'w-del-stale',
      name: 'World w-del-stale',
      seed: 'seed-w-del-stale',
      seasonYear: 2026,
      currentWeek: 12,
      clubCount: 20,
      revision: 3,
      sizeBytes: expect.any(Number),
      updatedAt: '2026-03-04T05:06:07.890Z',
    });
  });

  it('deletes with correct revision and removes it from list', async () => {
    const { cookie, user } = await registerUser(server.baseUrl);
    await seedWorld(server.pool, user.id, 'w-del-ok');

    const res = await fetch(`${server.baseUrl}/api/worlds/w-del-ok`, {
      method: 'DELETE',
      headers: { cookie, 'x-expected-revision': '3' },
    });

    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');

    const list = await fetch(`${server.baseUrl}/api/worlds`, { headers: { cookie } });
    const body = (await list.json()) as { worlds: WorldSummary[] };
    expect(body.worlds.some((w) => w.id === 'w-del-ok')).toBe(false);
  });

  it('returns 404 deleting an unknown world', async () => {
    const { cookie } = await registerUser(server.baseUrl);

    const res = await fetch(`${server.baseUrl}/api/worlds/no-such-world`, {
      method: 'DELETE',
      headers: { cookie, 'x-expected-revision': '1' },
    });

    expect(res.status).toBe(404);
  });

  it("returns 404 deleting another user's world and keeps the owner's row", async () => {
    const owner = await registerUser(server.baseUrl);
    await seedWorld(server.pool, owner.user.id, 'w-del-foreign');
    const stranger = await registerUser(server.baseUrl);

    const res = await fetch(`${server.baseUrl}/api/worlds/w-del-foreign`, {
      method: 'DELETE',
      headers: { cookie: stranger.cookie, 'x-expected-revision': '3' },
    });

    expect(res.status).toBe(404);

    const row = await server.pool.query('select 1 from worlds where user_id = $1 and id = $2', [
      owner.user.id,
      'w-del-foreign',
    ]);
    expect(row.rowCount).toBe(1);
  });
});
