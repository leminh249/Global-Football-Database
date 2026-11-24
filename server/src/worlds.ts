import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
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

const SUMMARY_COLUMNS = 'id, name, seed, season_year, current_week, club_count, revision, size_bytes, updated_at';

type WorldMeta = {
  name: string;
  seed: string;
  seasonYear: number;
  currentWeek: number;
  clubCount: number;
};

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

export function registerWorldRoutes(app: Express, pool: Pool, config: ServerConfig): void {
  const withAuth = requireAuth(pool);
  const parseWorldBody = express.raw({
    type: ['application/json', 'application/octet-stream'],
    limit: config.maxWorldBytes,
    inflate: false,
  });

  app.put('/api/worlds/:id', withAuth, normalizeContentEncoding, parseWorldBody, async (req, res) => {
    const id = req.params.id;
    if (typeof id !== 'string' || !WORLD_ID_PATTERN.test(id)) {
      throw new ApiError(400, 'invalid_metadata', 'Invalid world id');
    }
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new ApiError(400, 'invalid_request', 'World state body required');
    }

    const contentHeader = readSha256Header(req, 'x-content-sha256');
    if (createHash('sha256').update(body).digest('hex') !== contentHeader) {
      throw new ApiError(400, 'invalid_hash', 'X-Content-SHA256 does not match the request body');
    }

    const mentionsGzip = (value: unknown) =>
      typeof value === 'string' && value.toLowerCase().includes('gzip');
    const isGzip =
      mentionsGzip(req.headers['content-encoding']) ||
      mentionsGzip(req.headers['x-world-encoding']) ||
      (body[0] === 0x1f && body[1] === 0x8b);
    let state: Buffer;
    if (isGzip) {
      try {
        state = gunzipSync(body, { maxOutputLength: config.maxStateBytes });
      } catch (error) {
        if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
          throw new ApiError(413, 'state_too_large', 'Decompressed state exceeds the size limit');
        }
        throw new ApiError(400, 'invalid_gzip', 'Malformed gzip body');
      }
    } else {
      state = body;
    }
    const stateSha256 = readSha256Header(req, 'x-state-sha256');
    if (createHash('sha256').update(state).digest('hex') !== stateSha256) {
      throw new ApiError(400, 'invalid_hash', 'X-State-SHA256 does not match the state bytes');
    }

    // content_sha256 always describes the stored gzip layer; identity bodies are gzipped first.
    const stored = isGzip ? body : gzipSync(body);
    const storedContentSha = createHash('sha256').update(stored).digest('hex');
    const meta = readMetadata(req);
    const base = readRevisionHeader(req, 'x-base-revision');
    const overwrite = readRevisionHeader(req, 'x-overwrite-revision');
    const userId = getAuthUser(res).id;

    const client = await pool.connect();
    try {
      await client.query('begin');
      const locked = await client.query<WorldRow>(
        'select * from worlds where user_id = $1 and id = $2 for update',
        [userId, id],
      );
      const existing = locked.rows[0];
      let status: number;
      let row: SummaryRow;
      if (existing) {
        const guarded =
          overwrite !== undefined
            ? overwrite === existing.revision
            : base !== undefined && base === existing.revision;
        if (!guarded) {
          throw new ApiError(409, 'conflict', 'World was changed by another device', {
            world: toWorldSummary(existing),
          });
        }
        const updated = await client.query<SummaryRow>(
          `update worlds set
             previous_state = state,
             previous_content_sha256 = content_sha256,
             previous_state_sha256 = state_sha256,
             state = $3, content_sha256 = $4, state_sha256 = $5,
             size_bytes = $6, revision = $7,
             name = $8, seed = $9, season_year = $10, current_week = $11, club_count = $12,
             updated_at = now()
           where user_id = $1 and id = $2
           returning ${SUMMARY_COLUMNS}`,
          [
            userId, id, stored, storedContentSha, stateSha256, state.length, existing.revision + 1,
            meta.name, meta.seed, meta.seasonYear, meta.currentWeek, meta.clubCount,
          ],
        );
        row = updated.rows[0];
        status = 200;
      } else {
        // Guarded writes require an existing row for this user; ids are per-user, so an
        // id owned by someone else is simply a fresh cloud world for this session.
        if (overwrite !== undefined || (base !== undefined && base !== 0)) {
          throw new ApiError(404, 'not_found', 'World not found');
        }
        const inserted = await client.query<SummaryRow>(
          `insert into worlds
             (user_id, id, name, seed, season_year, current_week, club_count, revision,
              state, content_sha256, state_sha256, size_bytes)
           values ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9, $10, $11)
           on conflict (user_id, id) do nothing
           returning ${SUMMARY_COLUMNS}`,
          [
            userId, id, meta.name, meta.seed, meta.seasonYear, meta.currentWeek, meta.clubCount,
            stored, storedContentSha, stateSha256, state.length,
          ],
        );
        row = inserted.rows[0];
        status = 201;
        if (!row) {
          // Lost a create race; READ COMMITTED now sees the committed winner.
          const winner = (
            await client.query<SummaryRow>(
              `select ${SUMMARY_COLUMNS} from worlds where user_id = $1 and id = $2`,
              [userId, id],
            )
          ).rows[0];
          if (!winner) {
            throw new ApiError(404, 'not_found', 'World not found');
          }
          throw new ApiError(409, 'conflict', 'World was created by another device', {
            world: toWorldSummary(winner),
          });
        }
      }
      await client.query('commit');
      res.status(status).json(toWorldSummary(row));
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });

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

  app.delete('/api/worlds/:id', withAuth, async (req, res) => {
    const expected = readHeader(req, 'x-expected-revision');
    const revision =
      expected !== undefined && /^[0-9]+$/.test(expected) ? Number(expected) : NaN;
    if (!Number.isInteger(revision)) {
      throw new ApiError(400, 'invalid_revision', 'Missing or malformed X-Expected-Revision header');
    }

    const id = req.params.id;
    if (typeof id !== 'string' || !WORLD_ID_PATTERN.test(id)) {
      throw new ApiError(404, 'not_found', 'World not found');
    }

    const userId = getAuthUser(res).id;
    const deleted = await pool.query<{ id: string }>(
      'delete from worlds where user_id = $1 and id = $2 and revision = $3 returning id',
      [userId, id, revision],
    );
    if (deleted.rowCount === 1) {
      res.status(204).end();
      return;
    }

    const current = await pool.query<SummaryRow>(
      `select ${SUMMARY_COLUMNS} from worlds where user_id = $1 and id = $2`,
      [userId, id],
    );
    if (current.rows[0]) {
      throw new ApiError(409, 'conflict', 'World was changed by another device', {
        world: toWorldSummary(current.rows[0]),
      });
    }
    throw new ApiError(404, 'not_found', 'World not found');
  });
}

function readMetadata(req: Request): WorldMeta {
  return {
    name: readMetaString(req.query.name, 'name'),
    seed: readMetaString(req.query.seed, 'seed'),
    seasonYear: readMetaInt(req.query.seasonYear, 'seasonYear', 1900, 3000),
    currentWeek: readMetaInt(req.query.currentWeek, 'currentWeek', 1, 40),
    clubCount: readMetaInt(req.query.clubCount, 'clubCount', 0, 5000),
  };
}

function readMetaString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) {
    throw new ApiError(400, 'invalid_metadata', `Invalid ${field}`);
  }
  return value;
}

function readMetaInt(value: unknown, field: string, min: number, max: number): number {
  const parsed = typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ApiError(400, 'invalid_metadata', `Invalid ${field}`);
  }
  return parsed;
}

function readRevisionHeader(req: Request, name: string): number | undefined {
  const raw = readHeader(req, name);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new ApiError(400, 'invalid_request', `Invalid ${name} header`);
  }
  return parsed;
}

function readSha256Header(req: Request, name: string): string {
  const raw = readHeader(req, name);
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new ApiError(400, 'invalid_hash', `Missing or malformed ${name}`);
  }
  return raw.toLowerCase();
}

function readHeader(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  const first = Array.isArray(value) ? value[0] : value;
  return first === '' ? undefined : first;
}

// body-parser with inflate:false rejects Content-Encoding, but the design documents gzip
// uploads via that header; normalize it onto X-World-Encoding, which the handler already reads.
function normalizeContentEncoding(req: Request, _res: Response, next: NextFunction): void {
  const encoding = readHeader(req, 'content-encoding');
  if (encoding && encoding.toLowerCase().includes('gzip')) {
    if (!readHeader(req, 'x-world-encoding')) {
      req.headers['x-world-encoding'] = 'gzip';
    }
    delete req.headers['content-encoding'];
  }
  next();
}
