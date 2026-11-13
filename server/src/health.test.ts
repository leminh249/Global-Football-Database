// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './testHelpers.ts';
import { loadConfig } from './config.ts';
import { runMigrations } from './db.ts';

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server.close();
});

describe('health', () => {
  it('returns ok', async () => {
    const res = await fetch(`${server.baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('runs migrations idempotently', async () => {
    await expect(runMigrations(server.pool)).resolves.toBeUndefined();
    const { rows } = await server.pool.query<{ count: number }>(
      'select count(*)::int as count from schema_migrations',
    );
    expect(rows[0]?.count).toBe(1);
  });
});

describe('config', () => {
  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL is required');
  });

  it('applies defaults', () => {
    const config = loadConfig({ DATABASE_URL: 'postgres://localhost/test' });
    expect(config).toMatchObject({
      port: 3001,
      sessionDays: 30,
      maxWorldBytes: 64 * 1024 * 1024,
      maxStateBytes: 512 * 1024 * 1024,
      databaseSsl: false,
      authRateWindowMs: 600_000,
      authRateMax: 20,
    });
  });
});
