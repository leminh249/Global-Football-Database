// @vitest-environment node
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  registerUser,
  startTestServer,
  type TestServer,
} from './testHelpers.ts';

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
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
});
