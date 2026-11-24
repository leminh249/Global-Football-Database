import express, { type Express } from 'express';
import type { Pool } from 'pg';
import type { ServerConfig } from './config.ts';
import { registerAuthRoutes } from './auth.ts';
import { registerWorldRoutes } from './worlds.ts';
import { errorHandler, requestId, securityHeaders } from './http.ts';

export function createApp(options: { pool: Pool; config: ServerConfig }): Express {
  const { pool, config } = options;
  const app = express();

  app.set('trust proxy', config.trustProxy);
  app.use(requestId);
  app.use(securityHeaders);

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('select 1');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  registerAuthRoutes(app, pool, config);
  registerWorldRoutes(app, pool, config);

  app.use(errorHandler);
  return app;
}
