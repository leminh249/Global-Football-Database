import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import express, {
  type Express,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import type { Pool } from 'pg';
import type { ServerConfig } from './config.ts';
import { ApiError } from './http.ts';

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };
// One scrypt always runs on login so unknown-email responses match wrong-password timing.
const DUMMY_HASH = hashPassword(randomBytes(16).toString('base64url'));

function scryptAsync(password: string, salt: Buffer, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, SCRYPT_OPTIONS, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}
const SESSION_COOKIE = 'gfd_session';
const BODY_LIMIT = '16kb';

export type AuthUser = { id: string; email: string };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, key] = parts;
  if (n !== '16384' || r !== '8' || p !== '1') return false;
  const saltBytes = Buffer.from(salt, 'base64url');
  const expected = Buffer.from(key, 'base64url');
  if (saltBytes.length !== 16 || expected.length !== 64) return false;
  const actual = await scryptAsync(password, saltBytes, 64);
  return timingSafeEqual(actual, expected);
}

export async function createSession(
  pool: Pool,
  userId: string,
  days: number,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const { rows } = await pool.query<{ expires_at: Date }>(
    `insert into sessions (token_hash, user_id, expires_at)
     values ($1, $2, now() + make_interval(secs => $3))
     returning expires_at`,
    [tokenHash(token), userId, days * 86400],
  );
  return { token, expiresAt: rows[0].expires_at };
}

export async function findSessionUser(pool: Pool, token: string): Promise<AuthUser | null> {
  const hash = tokenHash(token);
  const { rows } = await pool.query<{ id: string; email: string; expired: boolean }>(
    `select u.id, u.email, s.expires_at < now() as expired
     from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1`,
    [hash],
  );
  const row = rows[0];
  if (!row) return null;
  if (row.expired) {
    await pool.query('delete from sessions where token_hash = $1', [hash]);
    return null;
  }
  return { id: row.id, email: row.email };
}

export function requireAuth(pool: Pool): RequestHandler {
  return async (req, res, next) => {
    const token = sessionToken(req);
    const user = token ? await findSessionUser(pool, token) : null;
    if (!user) {
      next(new ApiError(401, 'unauthorized', 'Authentication required'));
      return;
    }
    res.locals.user = user;
    next();
  };
}

export function getAuthUser(res: Response): AuthUser {
  return res.locals.user as AuthUser;
}

export function registerAuthRoutes(app: Express, pool: Pool, config: ServerConfig): void {
  const limiter = createRateLimiter(config.authRateWindowMs, config.authRateMax);
  const parseJson = express.json({ limit: BODY_LIMIT });
  const withAuth = requireAuth(pool);

  app.use('/api/auth', parseJson, limiter);

  app.post('/api/auth/register', async (req, res) => {
    const { email, password } = readCredentials(req);
    try {
      const { rows } = await pool.query<{ id: string; email: string }>(
        'insert into users (email, password_hash) values ($1, $2) returning id, email',
        [email, await hashPassword(password)],
      );
      const user: AuthUser = { id: rows[0].id, email: rows[0].email };
      await startSession(res, pool, user, config);
      res.status(201).json({ user });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiError(409, 'conflict', 'Email already registered');
      }
      throw error;
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = readCredentials(req);
    const { rows } = await pool.query<{ id: string; email: string; password_hash: string }>(
      'select id, email, password_hash from users where lower(email) = lower($1)',
      [email],
    );
    const row = rows[0];
    const valid = await verifyPassword(password, row ? row.password_hash : await DUMMY_HASH);
    if (!row || !valid) {
      throw new ApiError(401, 'unauthorized', 'Invalid email or password');
    }
    const user: AuthUser = { id: row.id, email: row.email };
    await startSession(res, pool, user, config);
    res.json({ user });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const token = sessionToken(req);
    if (token) {
      await pool.query('delete from sessions where token_hash = $1', [tokenHash(token)]);
    }
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', path: '/' });
    res.status(204).end();
  });

  app.get('/api/auth/me', withAuth, (_req, res) => {
    res.json({ user: getAuthUser(res) });
  });
}

function createRateLimiter(windowMs: number, max: number): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  function consume(key: string, now: number): boolean {
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  }

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 1000) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(key);
      }
    }
    const ip = req.ip ?? 'unknown';
    if (!consume(`ip:${ip}`, now)) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
    if (email && !consume(`email:${email}`, now)) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    next();
  };
}

function sessionToken(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const pair of header.split(';')) {
    const [name, ...rest] = pair.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=');
  }
  return null;
}

function readCredentials(req: Request): { email: string; password: string } {
  const body = (req.body ?? {}) as { email?: unknown; password?: unknown };
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const emailValid = email.length > 0 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!emailValid || password.length < 8 || password.length > 200) {
    throw new ApiError(400, 'invalid_request', 'Invalid email or password');
  }
  return { email, password };
}

function startSession(res: Response, pool: Pool, user: AuthUser, config: ServerConfig): Promise<void> {
  return createSession(pool, user.id, config.sessionDays).then(({ token }) => {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: config.cookieSecure,
      maxAge: config.sessionDays * 86400 * 1000,
    });
  });
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}
