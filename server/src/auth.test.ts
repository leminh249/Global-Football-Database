// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword, type AuthUser } from './auth.ts';
import {
  cookieFrom,
  registerUser,
  startTestServer,
  type TestServer,
} from './testHelpers.ts';

const password = 'password123';

function postJson(baseUrl: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let server: TestServer;
beforeAll(async () => {
  // Auth limits get their own server below so their counters cannot poison these tests.
  server = await startTestServer({ authRateMax: 1000 });
});
afterAll(async () => {
  await server.close();
});

describe('auth', () => {
  it('registers a user and sets a hardened session cookie', async () => {
    const res = await postJson(server.baseUrl, '/api/auth/register', {
      email: 'cookie@example.com',
      password,
    });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      user: expect.objectContaining({ email: 'cookie@example.com' }),
    });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('gfd_session=');
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//i);
    expect(setCookie).toMatch(/Max-Age=2592000/i);
    expect(setCookie).not.toMatch(/Secure/i);
    expect(cookieFrom(res)).toMatch(/^gfd_session=[A-Za-z0-9_-]+$/);
  });

  it('returns the current user with a session cookie', async () => {
    const { cookie, user } = await registerUser(server.baseUrl, 'me@example.com');

    const me = await fetch(`${server.baseUrl}/api/auth/me`, { headers: { cookie } });

    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ user });
  });

  it('rejects /me without a session cookie', async () => {
    const res = await fetch(`${server.baseUrl}/api/auth/me`);

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('logs in with valid credentials and logs out', async () => {
    const { user } = await registerUser(server.baseUrl, 'login@example.com');

    const login = await postJson(server.baseUrl, '/api/auth/login', {
      email: 'login@example.com',
      password,
    });
    expect(login.status).toBe(200);
    expect(await login.json()).toEqual({ user });
    const cookie = cookieFrom(login);

    const logout = await fetch(`${server.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(logout.status).toBe(204);
    const cleared = logout.headers.get('set-cookie') ?? '';
    expect(cleared).toContain('gfd_session=;');
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/i);

    const after = await fetch(`${server.baseUrl}/api/auth/me`, { headers: { cookie } });
    expect(after.status).toBe(401);
  });

  it('rejects duplicate emails case-insensitively', async () => {
    await registerUser(server.baseUrl, 'dupe@example.com');

    const res = await postJson(server.baseUrl, '/api/auth/register', {
      email: 'DUPE@example.com',
      password,
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'conflict' });
  });

  it.each([
    ['invalid email', { email: 'not-an-email', password }],
    ['short password', { email: 'short@example.com', password: 'short' }],
    ['missing body', {}],
  ])('rejects %s registration', async (_name, body) => {
    const res = await postJson(server.baseUrl, '/api/auth/register', body);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'invalid_request' });
  });

  it('rejects a wrong password with a generic 401', async () => {
    await registerUser(server.baseUrl, 'wrong-password@example.com');

    const res = await postJson(server.baseUrl, '/api/auth/login', {
      email: 'wrong-password@example.com',
      password: 'not-the-password',
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: 'unauthorized',
      message: 'Invalid email or password',
    });
  });

  it('rejects an unknown email with the same generic 401', async () => {
    const res = await postJson(server.baseUrl, '/api/auth/login', {
      email: 'ghost@example.com',
      password,
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: 'unauthorized',
      message: 'Invalid email or password',
    });
  });

  it('logs in with padded and case-variant emails', async () => {
    await registerUser(server.baseUrl, 'trim@example.com');

    const res = await postJson(server.baseUrl, '/api/auth/login', {
      email: '  TRIM@example.com ',
      password,
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { email: 'trim@example.com' } });
  });

  it('rejects and deletes an expired session', async () => {
    const { user } = await registerUser(server.baseUrl, 'expired@example.com');
    const token = 'expired-token';
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await server.pool.query(
      `insert into sessions (token_hash, user_id, expires_at)
       values ($1, $2, now() - interval '1 minute')`,
      [tokenHash, user.id],
    );

    const res = await fetch(`${server.baseUrl}/api/auth/me`, {
      headers: { cookie: `gfd_session=${token}` },
    });

    expect(res.status).toBe(401);
    const { rows } = await server.pool.query(
      'select 1 from sessions where token_hash = $1',
      [tokenHash],
    );
    expect(rows).toHaveLength(0);
  });

  it('maps invalid and oversized JSON bodies to 4xx, not 500', async () => {
    const invalid = await fetch(`${server.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: 'invalid_json' });

    const oversized = await postJson(server.baseUrl, '/api/auth/register', {
      email: 'huge@example.com',
      password: 'a'.repeat(17_000),
    });
    expect(oversized.status).toBe(413);
    expect(await oversized.json()).toMatchObject({ error: 'payload_too_large' });
  });
});

describe('password hashing', () => {
  it('round-trips a password and rejects the wrong one', async () => {
    const stored = await hashPassword('correct horse battery');

    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    await expect(verifyPassword('correct horse battery', stored)).resolves.toBe(true);
    await expect(verifyPassword('wrong password', stored)).resolves.toBe(false);
  });

  it('rejects malformed stored hashes', async () => {
    await expect(verifyPassword(password, 'not-a-hash')).resolves.toBe(false);
  });

  it('rejects stored hashes with short or empty salt and key segments', async () => {
    await expect(verifyPassword(password, 'scrypt$16384$8$1$$')).resolves.toBe(false);
    await expect(verifyPassword(password, 'scrypt$16384$8$1$AAAA$')).resolves.toBe(false);
  });
});

describe('auth rate limit', () => {
  let limited: TestServer;
  beforeAll(async () => {
    limited = await startTestServer({ authRateWindowMs: 60_000, authRateMax: 3 });
  });
  afterAll(async () => {
    await limited.close();
  });

  it('returns 429 on the fourth request in the window', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const res = await postJson(limited.baseUrl, '/api/auth/login', {
        email: 'nobody@example.com',
        password,
      });
      statuses.push(res.status);
    }

    expect(statuses).toEqual([401, 401, 401, 429]);

    const blocked = await postJson(limited.baseUrl, '/api/auth/login', {
      email: 'nobody@example.com',
      password,
    });
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: 'rate_limited' });
  });
});

describe('auth rate limit per email', () => {
  let limited: TestServer;
  beforeAll(async () => {
    // trustProxy as hop count (number) makes each request's fake X-Forwarded-For a distinct
    // client IP, so only the email budget can trip.
    limited = await startTestServer({ authRateWindowMs: 60_000, authRateMax: 2, trustProxy: 1 });
  });
  afterAll(async () => {
    await limited.close();
  });

  it('shares one budget across padded and case-variant emails', async () => {
    const emails = [' A@B.COM ', 'a@b.com', 'a@b.com'];
    const statuses: number[] = [];
    for (let attempt = 0; attempt < emails.length; attempt += 1) {
      const res = await fetch(`${limited.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': `10.9.0.${attempt}`,
        },
        body: JSON.stringify({ email: emails[attempt], password }),
      });
      statuses.push(res.status);
    }

    expect(statuses).toEqual([401, 401, 429]);
  });
});

// Keeps the AuthUser import exercised by the type checker in the shape the helpers return.
export type TestAuthUser = AuthUser;