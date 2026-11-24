import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createApp } from './app.ts';
import type { AuthUser } from './auth.ts';
import { loadConfig, type ServerConfig } from './config.ts';
import { createPool, runMigrations } from './db.ts';

export type TestServer = {
  baseUrl: string;
  pool: Pool;
  close(): Promise<void>;
};

export async function startTestServer(
  overrides: Partial<ServerConfig> = {},
): Promise<TestServer> {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL is required to run the server tests');
  }

  const config = {
    ...loadConfig({ ...process.env, DATABASE_URL: testDatabaseUrl }),
    ...overrides,
  };
  const pool = createPool(config);
  await runMigrations(pool);
  await resetDb(pool);

  const app = createApp({ pool, config });
  const httpServer = app.listen(0);
  await new Promise<void>((resolve) => httpServer.once('listening', resolve));
  const { port } = httpServer.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    pool,
    async close() {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
      await pool.end();
    },
  };
}

export async function resetDb(pool: Pool): Promise<void> {
  await pool.query('truncate table worlds, sessions, users restart identity cascade');
}

export function cookieFrom(response: Response): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0] ?? '';
}

export async function registerUser(
  baseUrl: string,
  email = `${randomUUID()}@example.com`,
): Promise<{ cookie: string; user: AuthUser }> {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  if (res.status !== 201) {
    throw new Error(`registerUser failed for ${email}: ${res.status} ${await res.text()}`);
  }
  const { user } = (await res.json()) as { user: AuthUser };
  return { cookie: cookieFrom(res), user };
}
