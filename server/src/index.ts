import { existsSync } from 'node:fs';
import express from 'express';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool, runMigrations } from './db.ts';

const config = loadConfig();
const pool = createPool(config);
await runMigrations(pool);

const app = createApp({ pool, config });

if (existsSync('dist/index.html')) {
  app.use(express.static('dist'));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
      res.sendFile('index.html', { root: 'dist' });
      return;
    }
    next();
  });
}

app.listen(config.port, () => {
  console.log(`Server listening on http://localhost:${config.port}`);
});
