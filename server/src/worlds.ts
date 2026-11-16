import { gunzipSync } from 'node:zlib';
import type { Express } from 'express';
import type { Pool } from 'pg';
import { getAuthUser, requireAuth } from './auth.ts';
import type { ServerConfig } from './config.ts';
import { ApiError } from './http.ts';

const WORLD_ID_PATTERN = /^[A-Za-z0-9:_-]{1,100}$/;

export type WorldSummary = {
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

type WorldRow = {
  id: string;
  name: string;
  seed: string;
  season_year: number;
  current_week: number;
  club_count: number;
  revision: number;
  size_bytes: number;
  updated_at: Date;
  state: Buffer;
  content_sha256: string;
  state_sha256: string;
  previous_state: Buffer | null;
  previous_content_sha256: string | null;
  previous_state_sha256: string | null;
};

type SummaryRow = Pick<WorldRow, 'id' | 'name' | 'seed' | 'season_year' | 'current_week' | 'club_count' | 'revision' | 'size_bytes' | 'updated_at'>;

export function toWorldSummary(row: SummaryRow): WorldSummary {
  return {
    id: row.id,
    name: row.name,
    seed: row.seed,
    seasonYear: row.season_year,
    currentWeek: row.current_week,
    clubCount: row.club_count,
    revision: row.revision,
    sizeBytes: row.size_bytes,
    updatedAt: row.updated_at.toISOString(),
  };
}

export function registerWorldRoutes(app: Express, pool: Pool, _config: ServerConfig): void {
  const withAuth = requireAuth(pool);

  app.get('/api/worlds', withAuth, async (_req, res) => {
    const { rows } = await pool.query<SummaryRow>(
      `select id, name, seed, season_year, current_week, club_count, revision, size_bytes, updated_at
       from worlds where user_id = $1 order by updated_at desc`,
      [getAuthUser(res).id],
    );
    res.json({ worlds: rows.map(toWorldSummary) });
  });

  app.get('/api/worlds/:id', withAuth, async (req, res) => {
    const id = req.params.id;
    // Unknown or malformed ids are indistinguishable to the caller: both 404.
    if (typeof id !== 'string' || !WORLD_ID_PATTERN.test(id)) {
      throw new ApiError(404, 'not_found', 'World not found');
    }
    const { rows } = await pool.query<WorldRow>(
      `select id, name, seed, season_year, current_week, club_count, revision,
              state, content_sha256, state_sha256,
              previous_state, previous_content_sha256, previous_state_sha256,
              size_bytes, updated_at
       from worlds where user_id = $1 and id = $2`,
      [getAuthUser(res).id, id],
    );
    const row = rows[0];
    if (!row) {
      throw new ApiError(404, 'not_found', 'World not found');
    }

    const previous = req.query.version === 'previous';
    const state = previous ? row.previous_state : row.state;
    const stateSha256 = previous ? row.previous_state_sha256 : row.state_sha256;
    const contentSha256 = previous ? row.previous_content_sha256 : row.content_sha256;
    if (!state || !stateSha256 || !contentSha256) {
      throw new ApiError(404, 'not_found', 'World snapshot not found');
    }

    res.setHeader('X-World-Id', row.id);
    res.setHeader('X-World-Name', encodeURIComponent(row.name));
    res.setHeader('X-World-Seed', encodeURIComponent(row.seed));
    res.setHeader('X-World-Season-Year', String(row.season_year));
    res.setHeader('X-World-Current-Week', String(row.current_week));
    res.setHeader('X-World-Club-Count', String(row.club_count));
    res.setHeader('X-World-Revision', String(previous ? row.revision - 1 : row.revision));
    res.setHeader('X-World-Updated-At', row.updated_at.toISOString());
    res.setHeader('X-World-State-SHA256', stateSha256);
    res.setHeader('Cache-Control', 'no-store');
    if (previous) {
      res.setHeader('X-World-Is-Previous', '1');
    }

    if (req.query.encoding === 'identity') {
      // Served bytes are not the stored gzip layer, so X-World-Content-SHA256 would be wrong.
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('X-World-Encoding', 'identity');
      res.send(gunzipSync(state));
      return;
    }

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-World-Encoding', 'gzip');
    res.setHeader('X-World-Content-SHA256', contentSha256);
    res.send(state);
  });
}
