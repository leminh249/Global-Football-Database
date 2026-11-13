import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { createApp } from './app.ts';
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
