# Optional Cloud Sync Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional Express + PostgreSQL snapshot-sync service so players can move worlds between devices while IndexedDB, the Web Worker simulation, `GameState`, and export/import stay unchanged.

**Architecture:** PostgreSQL stores whole-world gzip snapshots as opaque `bytea`, one row per user/world, with a revision, both SHA-256 hashes, and one previous snapshot. The browser keeps IndexedDB authoritative; a debounced per-world queue uploads the latest local revision and downloads only on explicit user action. Conflicts, force overwrite, delete, and previous-snapshot recovery are revision-guarded and never overwrite dirty local data.

**Tech Stack:** Node 24 (native TypeScript type stripping), Express 5, `pg`, PostgreSQL 16, Docker Compose, React 19, Zustand 5, IndexedDB (`idb`), Vitest, Web Crypto, `CompressionStream`/`DecompressionStream`.

**Spec:** `docs/superpowers/specs/2026-11-13-cloud-sync-backend-design.md`

## Global Constraints

- Frozen surfaces: `src/sim/**`, `src/lib/simulationClient.ts`, `src/sim/workerProtocol.ts`, `src/domain/types.ts`, the export/import envelope, and `SCHEMA_VERSION`. No changes.
- IndexedDB database name `gfd`, version `4`, and its five object stores stay unchanged. New world-record fields are optional only.
- Local-first: no login gate, no blocking local play, no cloud delete of local data, no automatic local overwrite after a failed validation.
- `content_sha256` is over the exact stored/sent gzip bytes. `state_sha256` is over the uncompressed UTF-8 JSON bytes.
- Upload queue: debounce `SYNC_DEBOUNCE_MS = 2000`, max wait `SYNC_MAX_WAIT_MS = 10000`, one in-flight upload per world, latest local state wins.
- Server limits: `MAX_WORLD_BYTES = 64 MiB` compressed, `MAX_STATE_BYTES = 512 MiB` decompressed.
- World ID pattern `^[A-Za-z0-9:_-]{1,100}$`; name/seed ≤ 200 chars; season year 1900–3000; week 1–40; club count 0–5000.
- Sessions: 30 days, cookie `gfd_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true`.
- Password length 8–200. Auth rate limit defaults 20 requests per 10 minutes per IP and per email.
- Every world query filters by the session `user_id`; all SQL is parameterized.
- Server tests use a real PostgreSQL database via `TEST_DATABASE_URL`, never a mocked API. Missing `TEST_DATABASE_URL` fails the server test run loudly.
- No new frontend state library, no ORM, no `dotenv` (Node 24 `--env-file-if-exists` owns env loading), no mock/fake data in the product.
- Every task ends with `npm run typecheck`, the touched tests, and a commit.

## Review Focus

- An upload that started before a newer local save must not mark that newer revision synced. Test: Task 11 "save during upload" case.
- Force overwrite racing another device must re-check the exact latest revision and return 409 instead of overwriting. Tests: Task 4 "stale overwrite" and Task 13 "stale force".
- A cloud download that fails validation must write nothing, and previous-snapshot recovery must stay an explicit forked action. Test: Task 13 "validation failure" and "previous recovery".
- An ~80 MB world must travel as gzip, both hashes must be verified on the correct byte layers, and encoding must not run on the main thread. Tests: Task 7 hash/round-trip and Task 15 large-data E2E.
- A world synced by account A must never auto-upload to account B. Tests: Task 11 "cross-account blocked" and Task 14 "account mismatch UI".

---

## File Structure

Server (new):

```
server/migrations/001_init.sql     users, sessions, worlds, indexes
server/src/config.ts               env parsing
server/src/db.ts                   pg Pool + migration runner
server/src/http.ts                 ApiError, request id, security headers, error handler
server/src/app.ts                  Express app factory
server/src/index.ts                production entry, static dist, listen
server/src/auth.ts                 scrypt, sessions, auth routes, requireAuth
server/src/worlds.ts               snapshot routes, hashes, revision transactions
server/src/testHelpers.ts          real-Postgres test server, reset, register helper
server/src/health.test.ts          Task 1
server/src/auth.test.ts            Task 2
server/src/worlds.test.ts          Tasks 3–5
```

Client (new): `src/lib/careerValidation.ts`, `src/lib/syncEncoder.ts`, `src/lib/syncWorker.ts`, `src/lib/cloudApi.ts`, `src/store/authStore.ts`, `src/store/cloudStore.ts`, `src/features/data/CloudSyncCard.tsx`.

Client (modified): `src/lib/storage.ts`, `src/store/careerStore.ts`, `src/features/data/DataPage.tsx`, `src/features/welcome/WelcomePage.tsx`.

Config/build (modified): `package.json`, `tsconfig.json` (do not add a project reference; typecheck server separately), `vite.config.ts`, `compose.yaml`, `Dockerfile`, `.env.example`, `README.md`.

---

## Phase 1 — Server Foundation

### Task 1: Server scaffold, config, health, migrations

**Files:**
- Create: `server/migrations/001_init.sql`, `server/src/config.ts`, `server/src/db.ts`, `server/src/http.ts`, `server/src/app.ts`, `server/src/index.ts`, `server/src/testHelpers.ts`, `server/src/health.test.ts`
- Create: `tsconfig.server.json`, `vitest.server.config.ts`, `compose.yaml`, `Dockerfile`, `.env.example`
- Modify: `package.json`, `tsconfig.json` (keep references as-is), `vite.config.ts`

**Interfaces:**
- Produces: `ServerConfig`, `loadConfig(env?: NodeJS.ProcessEnv): ServerConfig`, `createPool(config: ServerConfig): Pool`, `runMigrations(pool: Pool): Promise<void>`, `createApp(options: { pool: Pool; config: ServerConfig }): Express`, `startTestServer(overrides?: Partial<ServerConfig>): Promise<TestServer>`, `resetDb(pool: Pool): Promise<void>`.
- `TestServer = { baseUrl: string; pool: Pool; close(): Promise<void> }`.

- [ ] **Step 1: Install dependencies and add scripts**

Run: `npm install express@^5 pg@^8` and `npm install -D @types/express@^5 @types/pg@^8`.

Add scripts: `"dev:server": "node --env-file-if-exists=.env --watch server/src/index.ts"`, `"start:server": "node --env-file-if-exists=.env server/src/index.ts"`, `"db:up": "docker compose up -d db"`, `"db:down": "docker compose down"`, `"test:server": "vitest run --config vitest.server.config.ts"`, `"test:e2e": "node scripts/cloud-e2e.mjs"`. Change `"typecheck"` to `"tsc -b --noEmit && tsc -p tsconfig.server.json --noEmit"`.

In `eslint.config.js`, add a config block after the TypeScript block: `{ files: ['server/**/*.ts'], languageOptions: { globals: globals.node } }` so server code has `process`/`Buffer` globals.

- [ ] **Step 2: Write the failing health/migration test**

```ts
// server/src/health.test.ts
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './testHelpers.ts';

let server: TestServer;
beforeAll(async () => { server = await startTestServer(); });
afterAll(async () => { await server.close(); });

describe('health', () => {
  it('returns ok', async () => {
    const res = await fetch(`${server.baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
```

Add to `db.ts` a second assertion inside the test file: start a second app against the same pool, call `runMigrations` again, expect no throw and `select count(*) from schema_migrations` equals `1`.

- [ ] **Step 3: Run it and verify failure**

Run: `$env:TEST_DATABASE_URL='postgres://gfd:gfd@localhost:5432/gfd_test'; npm run test:server`
Expected: FAIL — `server/src/testHelpers.ts` does not exist.

- [ ] **Step 4: Implement config, migration runner, app factory**

`config.ts` reads `DATABASE_URL`, `PORT` (default 3001), `COOKIE_SECURE`, `SESSION_DAYS` (30), `MAX_WORLD_BYTES` (64 MiB), `MAX_STATE_BYTES` (512 MiB), `TRUST_PROXY`, `AUTH_RATE_WINDOW_MS` (600000), `AUTH_RATE_MAX` (20). `loadConfig` throws a clear error when `DATABASE_URL` is missing.

`db.ts`: `createPool` sets `ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined`; `runMigrations` creates `schema_migrations`, then applies each `server/migrations/*.sql` not listed, inside `BEGIN`/`COMMIT` with the filename inserted as a parameter.

`http.ts`: `ApiError(status, code, message)`, request-id middleware setting `X-Request-Id`, security headers (`nosniff`, `DENY`, `no-referrer`), and an error middleware that returns `{ error: code, message }` without stack traces.

`app.ts`: `express()` with `trust proxy` from config, security middleware, `/api/health` (runs `select 1`, returns 503 on failure), then the error handler.

`index.ts`: load config, create pool, run migrations, create app, `express.static('dist')` plus an SPA fallback for non-`/api` GET requests when `dist/index.html` exists, then listen.

`server` imports use explicit `.ts` extensions because Node 24 runs TypeScript natively.

- [ ] **Step 5: Add `001_init.sql` exactly as design §5.6**

Include `users`, `sessions`, `worlds`, and all indexes (`users_email_lower_unique`, `sessions_user_id_idx`, `sessions_expires_at_idx`, `worlds_user_updated_idx`). PostgreSQL 16 provides `gen_random_uuid()`.

- [ ] **Step 6: Add server test config and exclude server tests from the client run**

`vitest.server.config.ts`: `environment: 'node'`, `include: ['server/src/**/*.test.ts']`, timeouts 60 s.
`vite.config.ts`: add `include: ['src/**/*.test.{ts,tsx}']` so `npm test` never needs PostgreSQL.

- [ ] **Step 7: Add Docker and env files**

`compose.yaml`: `db` service `postgres:16-alpine`, user/password/db `gfd`, port `5432`, volume `gfd_pgdata`, healthcheck `pg_isready`; mount `docker/init-test-db.sql` into `/docker-entrypoint-initdb.d/` creating `gfd_test`. Add an `app` service building the `Dockerfile`, depending on `db`, exposing `3001`, with `DATABASE_URL`, `COOKIE_SECURE`, and `TRUST_PROXY`.
`Dockerfile`: `node:24-alpine`, `npm ci`, copy repo, `npm run build`, `CMD ["node","server/src/index.ts"]`.
`.env.example`: `DATABASE_URL`, `TEST_DATABASE_URL`, `PORT`, `COOKIE_SECURE`, `SESSION_DAYS`, `MAX_WORLD_BYTES`, `MAX_STATE_BYTES`, `DATABASE_SSL`, `TRUST_PROXY`, placeholders only.

- [ ] **Step 8: Run the test**

Run: `npm run db:up`, create `gfd_test` if the volume predates the init script (`docker compose exec db createdb -U gfd gfd_test`), then `$env:TEST_DATABASE_URL='postgres://gfd:gfd@localhost:5432/gfd_test'; npm run test:server`.
Expected: PASS, `/api/health` returns `{ ok: true }`, migration is idempotent.

- [ ] **Step 9: Commit**

```bash
git add server package.json package-lock.json tsconfig.json tsconfig.server.json vitest.server.config.ts vite.config.ts compose.yaml Dockerfile .env.example docker/init-test-db.sql
git commit -m "feat(server): add Postgres foundation, migrations, and health check"
```

---

### Task 2: Accounts, sessions, and auth routes

**Files:**
- Create: `server/src/auth.ts`, `server/src/auth.test.ts`
- Modify: `server/src/app.ts`, `server/src/http.ts`, `server/src/testHelpers.ts`

**Interfaces:**
- Produces: `hashPassword(password: string): Promise<string>`, `verifyPassword(password: string, stored: string): Promise<boolean>`, `createSession(pool, userId, days): Promise<{ token: string; expiresAt: Date }>`, `findSessionUser(pool, token): Promise<AuthUser | null>`, `requireAuth(pool): RequestHandler`, `getAuthUser(res: Response): AuthUser`, `registerAuthRoutes(app, pool, config): void`.
- Produces: `AuthUser = { id: string; email: string }`.
- `testHelpers.registerUser(baseUrl, email?): Promise<{ cookie: string; user: AuthUser }>`, `cookieFrom(response: Response): string`.

- [ ] **Step 1: Write failing auth tests**

Cover: register 201 + `gfd_session` cookie has `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Secure` when `cookieSecure=false`; `/me` 200 with cookie and 401 without; logout 204 then `/me` 401; duplicate email 409; invalid email and password shorter than 8 → 400; wrong password 401; expired session row → 401; four requests with `authRateLimit: { windowMs: 60000, max: 3 }` → 429; `hashPassword`/`verifyPassword` round-trip true and false; response has `X-Content-Type-Options: nosniff`.

```ts
const { cookie, user } = await registerUser(server.baseUrl, 'a@example.com');
const me = await fetch(`${server.baseUrl}/api/auth/me`, { headers: { cookie } });
expect(await me.json()).toEqual({ user });
```

- [ ] **Step 2: Run and verify failure**

Run: `npm run test:server -- server/src/auth.test.ts`
Expected: FAIL — auth routes missing.

- [ ] **Step 3: Implement password hashing and sessions**

Stored password format `scrypt$16384$8$1$<salt-base64url>$<key-base64url>`. Use `randomBytes(16)`, `scrypt` with N=16384, r=8, p=1, 64-byte key, and `timingSafeEqual`. Sessions use 32 random bytes base64url; store only `sha256(token)` hex in `sessions.token_hash`; `findSessionUser` deletes an expired row on lookup. Cookie is set with `Max-Age = sessionDays * 86400`.

- [ ] **Step 4: Implement auth routes and middleware**

`POST /api/auth/register` and `/login` validate email shape/length and password 8–200, return generic errors, set cookie. `/logout` deletes the session row and clears the cookie. `GET /api/auth/me` returns `{ user }` or 401. `requireAuth` reads the cookie, loads the user, stores it in `res.locals.user`, returns 401 with `code: 'unauthorized'` otherwise. Wire `express.json({ limit: '16kb' })` and the in-memory rate limiter (per IP and per email) in front of auth routes only.

- [ ] **Step 5: Run tests**

Run: `npm run test:server -- server/src/auth.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/src/auth.ts server/src/auth.test.ts server/src/app.ts server/src/http.ts server/src/testHelpers.ts
git commit -m "feat(server): add accounts, sessions, and auth routes"
```

---

## Phase 2 — Snapshot API

### Task 3: World list, download, previous, and identity endpoints

**Files:**
- Create: `server/src/worlds.ts`, `server/src/worlds.test.ts`
- Modify: `server/src/app.ts`

**Interfaces:**
- Produces: `registerWorldRoutes(app, pool, config): void`, `toWorldSummary(row): WorldSummary`, `WorldSummary` with camelCase fields `id, name, seed, seasonYear, currentWeek, clubCount, revision, sizeBytes, updatedAt`.
- Download headers exactly as design §5.7: `X-World-Id`, `X-World-Name` (URL-encoded), `X-World-Seed` (URL-encoded), `X-World-Season-Year`, `X-World-Current-Week`, `X-World-Club-Count`, `X-World-Revision`, `X-World-Updated-At`, `X-World-Content-SHA256`, `X-World-State-SHA256`, `X-World-Encoding`, and `X-World-Is-Previous: 1` for previous responses.

- [ ] **Step 1: Write failing read tests**

Seed rows directly with SQL in `worlds.test.ts` (gzip state, both hashes, one row with previous state). Test: list newest first without state bytes; get returns gzip bytes and every header; `?version=previous` returns the previous bytes, revision `current - 1`, `X-World-Is-Previous: 1`; no previous → 404; `?encoding=identity` returns exact uncompressed JSON bytes with `application/json` and a matching `X-World-State-SHA256`; missing auth → 401; another user's world → 404; unknown id → 404.

- [ ] **Step 2: Run and verify failure**

Run: `npm run test:server -- server/src/worlds.test.ts`
Expected: FAIL — routes missing.

- [ ] **Step 3: Implement read routes**

`GET /api/worlds` selects summaries for `user_id = $1` ordered by `updated_at desc`. `GET /api/worlds/:id` validates the ID pattern, loads the row for the session user, picks `state` or `previous_state`, and sends a Buffer with the headers above and `Cache-Control: no-store`. The identity fallback gunzips the stored bytes and sends those exact bytes as `application/json`; it omits `X-World-Content-SHA256` because served bytes differ from the stored gzip layer.

- [ ] **Step 4: Run tests**

Run: `npm run test:server -- server/src/worlds.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/worlds.ts server/src/worlds.test.ts server/src/app.ts
git commit -m "feat(server): add world list and download endpoints"
```

---

### Task 4: World upload with dual hashes, limits, and revision guards

**Files:**
- Modify: `server/src/worlds.ts`, `server/src/worlds.test.ts`, `server/src/http.ts`

**Interfaces:**
- Consumes: Task 3 `toWorldSummary`.
- Produces: `PUT /api/worlds/:id?name=&seed=&seasonYear=&currentWeek=&clubCount=` returning `201`/`200` with `WorldSummary`, `409 { error: 'conflict', world }`, `404`, `400`, `413`.
- Request headers: `X-Base-Revision`, `X-Overwrite-Revision`, `X-Content-SHA256`, `X-State-SHA256`, optional `Content-Encoding: gzip` plus `X-World-Encoding: gzip`.

- [ ] **Step 1: Write failing upload tests**

Add `putWorld(baseUrl, cookie, id, state, opts)` helper that gzips, hashes, and sends headers. Tests:

```ts
const created = await putWorld(...);
expect(created.status).toBe(201);
expect((await created.json()).revision).toBe(1);

// update
const updated = await putWorld(..., { baseRevision: 1 });
expect(updated.status).toBe(200);
// previous holds revision 1 state
const prev = await getWorld(..., '?version=previous');
expect(prev.headers.get('x-world-revision')).toBe('1');

// guards
expect((await putWorld(..., { baseRevision: 1 })).status).toBe(409); // stale
expect((await putWorld(..., {})).status).toBe(409);                  // existing, no base
expect((await putWorld(..., { baseRevision: 99 })).status).toBe(404); // deleted elsewhere
expect((await putWorld(..., { overwriteRevision: 2 })).status).toBe(200);
expect((await putWorld(..., { overwriteRevision: 2 })).status).toBe(409); // stale force
```

Also test: tampered `X-Content-SHA256` → 400; tampered `X-State-SHA256` → 400; identity body accepted; invalid ID/name/seed/year/week/clubCount → 400; missing auth → 401; other user's ID → 404; two concurrent updates with base 1 → exactly one 200 and one 409; `maxWorldBytes: 1024` but 2 KB body → 413; `maxStateBytes: 1 MiB` and a 2 MiB zero gzip → 413 (zip bomb); overwrite keeps the overwritten state in `previous_state`.

- [ ] **Step 2: Run and verify failure**

Run: `npm run test:server -- server/src/worlds.test.ts`
Expected: FAIL — PUT missing.

- [ ] **Step 3: Implement the upload route**

Mount `express.raw({ type: ['application/json', 'application/octet-stream'], limit: config.maxWorldBytes, inflate: false })` on PUT only. Treat `req.body` as `Buffer`; verify `X-Content-SHA256` over those exact bytes. Decompress when `Content-Encoding` or `X-World-Encoding` includes gzip, or the buffer starts with `1f 8b`, using `gunzipSync(buf, { maxOutputLength: config.maxStateBytes })`; map `ERR_BUFFER_TOO_LARGE` to 413 and malformed gzip to 400. Verify `X-State-SHA256` over the decompressed bytes. Validate metadata from query with the design limits and throw `ApiError(400, 'invalid_metadata', …)`.

Then run the transaction:

```
BEGIN
SELECT * FROM worlds WHERE user_id=$1 AND id=$2 FOR UPDATE
if overwriteRevision present:
  missing row -> 404
  revision !== overwriteRevision -> 409 summary
else if row exists:
  base missing or base !== row.revision -> 409 summary
else:
  base present and base !== 0 -> 404
INSERT revision 1 (no previous) or UPDATE:
  previous_state/previous_content_sha256/previous_state_sha256 = old values
  state = stored gzip, content_sha256 = sha256(stored gzip),
  state_sha256, size_bytes = uncompressed length, revision = revision + 1,
  metadata, updated_at = now()
COMMIT
```

Identity bodies are gzipped with `gzipSync` before storing; `content_sha256` is always the hash of the stored gzip bytes, while the request hash is verified over the received body.

- [ ] **Step 4: Run tests**

Run: `npm run test:server -- server/src/worlds.test.ts`
Expected: PASS including both concurrency assertions.

- [ ] **Step 5: Commit**

```bash
git add server/src/worlds.ts server/src/worlds.test.ts server/src/http.ts
git commit -m "feat(server): add revision-guarded world upload"
```

---

### Task 5: Cloud delete with expected revision

**Files:**
- Modify: `server/src/worlds.ts`, `server/src/worlds.test.ts`

**Interfaces:**
- Produces: `DELETE /api/worlds/:id` requiring `X-Expected-Revision`; `204`, `400`, `404`, or `409 { error: 'conflict', world }`.

- [ ] **Step 1: Write failing delete tests**

Test: missing header → 400; stale revision → 409 with current summary; correct revision → 204 and list no longer contains it; unknown or another user's world → 404; missing auth → 401. After delete, the seeded row is gone; the test does not touch any IndexedDB data.

- [ ] **Step 2: Run and verify failure**

Run: `npm run test:server -- server/src/worlds.test.ts`
Expected: FAIL — DELETE missing.

- [ ] **Step 3: Implement delete**

Run `delete from worlds where user_id=$1 and id=$2 and revision=$3 returning id`. If no row, query the summary: exists → 409, otherwise 404. Return 204.

- [ ] **Step 4: Run tests**

Run: `npm run test:server`
Expected: PASS for all server tests.

- [ ] **Step 5: Commit**

```bash
git add server/src/worlds.ts server/src/worlds.test.ts
git commit -m "feat(server): add revision-guarded cloud delete"
```

---

## Phase 3 — Client Foundations

### Task 6: Extract shared `validateCareer`

**Files:**
- Create: `src/lib/careerValidation.ts`, `src/lib/careerValidation.test.ts`
- Modify: `src/lib/storage.ts`

**Interfaces:**
- Produces: `validateCareer(value: unknown): GameState | null` — Zod parse, referential-integrity assertion, display-name normalization.

- [ ] **Step 1: Write failing tests**

```ts
expect(validateCareer(makeGameState())).not.toBeNull();
expect(validateCareer({})).toBeNull();
const broken = makeGameState();
broken.clubs = {};
expect(validateCareer(broken)).toBeNull();
const named = makeGameState();
const clubId = Object.keys(named.clubs)[0];
named.clubs[clubId].name = '  Arsenal  ';
expect(validateCareer(named)?.clubs[clubId].name).toBe('Arsenal');
```

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/lib/careerValidation.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Move the function**

Move `validateCareer` verbatim from `storage.ts`; import it there. No behavior change. Run the existing `src/lib/storage.test.ts` to prove it.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/lib/careerValidation.test.ts src/lib/storage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/careerValidation.ts src/lib/careerValidation.test.ts src/lib/storage.ts
git commit -m "refactor(storage): share career validation with cloud sync"
```

---

### Task 7: Dedicated sync encoder worker

**Files:**
- Create: `src/lib/syncEncoder.ts`, `src/lib/syncWorker.ts`, `src/lib/syncEncoder.test.ts`

**Interfaces:**
- Produces: `EncodedWorldState = { body: Uint8Array; encoding: 'gzip' | 'identity'; contentSha256: string; stateSha256: string; sizeBytes: number }`.
- Produces: `encodeWorldState(state: GameState): Promise<EncodedWorldState>` (worker when available, main-thread fallback otherwise), `encodeWorldStateInMemory(state): Promise<EncodedWorldState>`, `sha256Hex(bytes: Uint8Array): Promise<string>`.
- Worker request `{ id: number; state: GameState }`; response `{ id, ok: true, body: ArrayBuffer, encoding, contentSha256, stateSha256, sizeBytes }` or `{ id, ok: false, error }`. Transfer the body buffer.

- [ ] **Step 1: Write failing tests**

```ts
const state = makeGameState();
const encoded = await encodeWorldStateInMemory(state);
const raw = new TextEncoder().encode(JSON.stringify(state));
const body = encoded.encoding === 'gzip' ? gunzipSync(encoded.body) : encoded.body;
expect(body).toEqual(raw);
expect(encoded.stateSha256).toBe(await sha256Hex(raw));
expect(encoded.contentSha256).toBe(await sha256Hex(encoded.body));
expect(encoded.sizeBytes).toBe(raw.byteLength);

vi.stubGlobal('CompressionStream', undefined);
expect((await encodeWorldStateInMemory(state)).encoding).toBe('identity');
const expectedStateHash = (await encodeWorldStateInMemory(state)).stateSha256;
vi.stubGlobal('Worker', undefined);
await expect(encodeWorldState(state)).resolves.toMatchObject({ stateSha256: expectedStateHash });
```

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/lib/syncEncoder.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement**

`encodeWorldStateInMemory`: `JSON.stringify` → `TextEncoder` → `stateSha256`; gzip via `new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))` → `new Response(...).arrayBuffer()` when `CompressionStream` exists, otherwise identity; `contentSha256` over the final body; `sizeBytes = raw.byteLength`.

`syncEncoder`: lazily create `new Worker(new URL('./syncWorker.ts', import.meta.url), { type: 'module' })`, keep a pending-request map, resolve on message, reject on error, fall back to `encodeWorldStateInMemory` when `Worker` is undefined or worker construction throws.

`syncWorker.ts` is a thin listener that calls `encodeWorldStateInMemory` and transfers `body.buffer`.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/lib/syncEncoder.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/syncEncoder.ts src/lib/syncWorker.ts src/lib/syncEncoder.test.ts
git commit -m "feat(sync): add dedicated gzip and SHA-256 encoder worker"
```

---

### Task 8: Typed cloud API client

**Files:**
- Create: `src/lib/cloudApi.ts`, `src/lib/cloudApi.test.ts`

**Interfaces:**
- Produces: `CloudUser`, `CloudWorldSummary`, `DownloadedCloudWorld = { summary: CloudWorldSummary; state: GameState; isPrevious: boolean }`, `UploadCloudWorldInput`.
- Produces: `CloudApiError` with `status: number`, `code: 'conflict' | 'unauthorized' | 'not-found' | 'integrity' | 'network' | 'server' | 'unknown'`, optional `world: CloudWorldSummary`.
- Produces: `registerAccount`, `loginAccount`, `logoutAccount`, `fetchCurrentUser`, `listCloudWorlds`, `downloadCloudWorld(id, { previous? })`, `uploadCloudWorld(input)`, `deleteCloudWorld(id, expectedRevision)`.
- `UploadCloudWorldInput = { id, name, seed, seasonYear, currentWeek, clubCount, body: Uint8Array, encoding, contentSha256, stateSha256, baseRevision?, overwriteRevision? }`.

- [ ] **Step 1: Write failing tests with a stubbed `fetch`**

Test: list parses summaries; upload sends `X-Base-Revision` only when defined, `X-Overwrite-Revision` when forcing, `Content-Encoding: gzip` and `X-World-Encoding: gzip` for gzip, and both hash headers; 409 maps to `code: 'conflict'` with `world`; 401 maps to `unauthorized`; rejected fetch maps to `network`; download verifies `X-World-Content-SHA256`, gunzips, verifies `X-World-State-SHA256`, then parses; a flipped gzip byte rejects with `code: 'integrity'` and no state; identity response parses exact JSON and verifies the state hash; `DecompressionStream` absent requests `?encoding=identity`.

```ts
await expect(downloadCloudWorld('w1')).rejects.toMatchObject({ code: 'integrity' });
```

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/lib/cloudApi.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement**

All requests use `credentials: 'same-origin'` and relative `/api` URLs. Download reads `arrayBuffer`, verifies between layers exactly as above, and never parses before both hashes pass. Metadata headers are URL-decoded. Errors parse `{ error, world }` when present; non-JSON bodies map to `server`.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/lib/cloudApi.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cloudApi.ts src/lib/cloudApi.test.ts
git commit -m "feat(sync): add typed cloud API client"
```

---

### Task 9: Auth store, account UI, and Welcome entry point

**Files:**
- Create: `src/store/authStore.ts`, `src/features/data/CloudSyncCard.tsx`, tests `src/store/authStore.test.ts`, `src/features/data/CloudSyncCard.test.tsx`
- Modify: `src/features/data/DataPage.tsx`, `src/features/welcome/WelcomePage.tsx`, `src/features/welcome/WelcomePage.test.tsx`

**Interfaces:**
- Produces: `useAuthStore` with `{ user: CloudUser | null; status: 'unknown' | 'signed-out' | 'signed-in' | 'offline'; init(): Promise<void>; login(email, password): Promise<void>; register(email, password): Promise<void>; logout(): Promise<void> }`.
- Produces: `<CloudSyncCard />` renders `<section id="cloud-sync">`.
- Welcome adds a **Cloud sync** button navigating to `/data#cloud-sync`.

- [ ] **Step 1: Write failing store and UI tests**

Auth store: `init` with `fetchCurrentUser` → 401 sets `signed-out`; login sets user and `signed-in`; logout clears user even when the API call fails; network failure on init sets `offline` with user null.

UI: logged out shows email/password and Login/Register toggle plus "Local play needs no account"; signed in shows the email and Sign out; Welcome shows a Cloud sync button that navigates to `/data#cloud-sync`; DataPage renders the card.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/store/authStore.test.ts src/features/data/CloudSyncCard.test.tsx src/features/welcome/WelcomePage.test.tsx`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement**

Auth store calls `cloudApi`; login/register rethrow `CloudApiError` so the form can show the message, but set `user`/`status` on success. Logout always clears local auth state after a best-effort API call.

`CloudSyncCard` uses `useAuthStore`; the logged-out form calls login/register; errors render in a small alert. Mount it in `DataPage` above the Export card. Add the Welcome button next to the existing Load/New actions. In `DataPage`, a `useEffect` scrolls `#cloud-sync` into view when `location.hash === '#cloud-sync'`.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/store/authStore.test.ts src/features/data/CloudSyncCard.test.tsx src/features/welcome/WelcomePage.test.tsx src/features/data/DataPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/store/authStore.ts src/features/data/CloudSyncCard.tsx src/features/data/CloudSyncCard.test.tsx src/store/authStore.test.ts src/features/data/DataPage.tsx src/features/welcome/WelcomePage.tsx src/features/welcome/WelcomePage.test.tsx
git commit -m "feat(cloud): add optional account UI and Welcome entry point"
```

---

## Phase 4 — Local Metadata and Sync Engine

### Task 10: IndexedDB revision and account metadata

**Files:**
- Modify: `src/lib/storage.ts`, `src/lib/storage.test.ts`

**Interfaces:**
- `SavedWorldSummary` gains optional `localRevision`, `cloudRevision`, `cloudSyncedLocalRevision`, `cloudUserId`, `createdByUserId`.
- `SaveWorldOptions = { activate?: boolean }`; `saveWorld(id, name, state, options?: SaveWorldOptions)`.
- Produces: `getWorldRecord(id): Promise<SavedWorldRecord | null>`, `markWorldCloudSynced(id, cloudRevision, uploadedLocalRevision, cloudUserId): Promise<boolean>`, `clearWorldCloudMeta(id): Promise<void>`, `setWorldCreatedBy(id, userId): Promise<void>`.

- [ ] **Step 1: Write failing storage tests**

Test: `saveWorld` increments `localRevision` 1 then 2 and preserves cloud fields across saves; `activate: false` leaves the active pointer untouched; a record written without metadata saves as revision 1; `listSavedWorlds` exposes the metadata; `markWorldCloudSynced` sets `cloudRevision`/`cloudUserId` and sets `cloudSyncedLocalRevision` only when it equals the current `localRevision` (returns `true`), otherwise returns `false` and leaves it unset; `clearWorldCloudMeta` removes all cloud fields but keeps state and `localRevision`; `getWorldRecord` does not change the active pointer; `deleteWorld` still deletes only one world.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/lib/storage.test.ts`
Expected: FAIL — functions missing.

- [ ] **Step 3: Implement inside the existing transactions**

`saveWorld` reads the existing record in the same readwrite transaction, computes `localRevision = (existing?.localRevision ?? 0) + 1`, copies `cloudRevision`, `cloudSyncedLocalRevision`, `cloudUserId`, `createdByUserId` when present, and writes the active pointer only when `options.activate !== false`. All four new helpers use `worlds` readwrite transactions; `markWorldCloudSynced` returns `false` when the record is missing.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/lib/storage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/storage.ts src/lib/storage.test.ts
git commit -m "feat(storage): add local revision and cloud metadata"
```

---

### Task 11: Debounced, coalesced, single-flight sync engine

**Files:**
- Create: `src/store/cloudStore.ts`, `src/store/cloudStore.test.ts`

**Interfaces:**
- Produces: `SYNC_DEBOUNCE_MS = 2000`, `SYNC_MAX_WAIT_MS = 10000`, `WorldSyncStatus = 'synced' | 'pending' | 'syncing' | 'offline' | 'conflict' | 'blocked-account' | 'error'`, `CloudConflict = { worldId: string; cloud: CloudWorldSummary }`.
- Produces: `useCloudStore` with `worlds`, `statusByWorld`, `preparing`, `conflict`, `validationFailure`, and actions `refreshWorlds`, `enqueueWorldSync(worldId)`, `flushWorldSync(worldId)`, `syncWorld(worldId, options?: { allowUnlinked?: boolean; overwriteRevision?: number })`, `syncAllLocalWorlds()`, `unlinkCloudWorld(id)`, `init()`.

- [ ] **Step 1: Write failing queue tests (fake timers + fake-indexeddb)**

Use `vi.mock('../lib/cloudApi')` and `vi.mock('../lib/syncEncoder')`; return tiny encoded bodies. Tests:

- Ten `saveWorld` + `enqueueWorldSync` calls inside 2 s produce one `uploadCloudWorld` call carrying the latest state after advancing 2000 ms.
- Continuous saves every 1000 ms still upload at 10000 ms (max wait), not later.
- Save during upload: hold the upload promise open, `saveWorld` again, resolve; the record is not marked synced, status is `pending`, and exactly one second upload happens after debounce; final `cloudSyncedLocalRevision` equals the newer revision.
- Network failure: `uploadCloudWorld` rejects `{ code: 'network' }`; `cloudSyncedLocalRevision` stays unset, status `offline`; a later enqueue retries.
- 409: status `conflict`, `conflict.cloud` equals the returned summary, and no automatic retry occurs after 10 s.
- 401: user cleared, status `offline`, local data untouched.
- Cross-account: record `cloudUserId: 'other'`; enqueue does not call upload; status `blocked-account`.
- `syncWorld(id, { allowUnlinked: true })` uploads a world with no `cloudRevision` using no base revision.
- `syncAllLocalWorlds` uploads two local worlds sequentially and leaves failures isolated per world.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/store/cloudStore.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement the queue**

Keep `timers`, `firstQueuedAt`, `inFlight`, and `rerun` maps at module scope. `enqueueWorldSync` returns when signed out; blocks when `cloudUserId` exists and differs from the current user; auto-syncs only when `cloudRevision` exists and `cloudUserId === user.id`, or when `cloudUserId` is absent and `createdByUserId === user.id`. Otherwise it sets `pending` and waits for explicit `syncWorld`/`syncAllLocalWorlds`.

Upload `syncWorld` flow: read record; skip when missing; set `syncing`; capture `snapshotLocalRevision = record.localRevision ?? 0`; encode; call `uploadCloudWorld` with `baseRevision = record.cloudRevision`, `overwriteRevision` from options; on success call `markWorldCloudSynced(id, summary.revision, snapshotLocalRevision, user.id)`; if it returns `false`, set `pending` and re-enqueue once. Map errors: 409 → conflict, 401 → clear auth + offline, network/server → offline/error. Always clear `inFlight` and `preparing` in `finally`. Import the API delete function under an alias (`deleteCloudWorld as apiDeleteCloudWorld`) so the store action can use the public name.

`flushWorldSync` clears the debounce timer and uploads immediately; `syncAllLocalWorlds` loops summaries sequentially.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/store/cloudStore.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/store/cloudStore.ts src/store/cloudStore.test.ts
git commit -m "feat(sync): add debounced single-flight upload queue"
```

---

### Task 12: World-backed careers and auto-sync hooks

**Files:**
- Modify: `src/store/careerStore.ts`, `src/store/careerStore.test.ts`

**Interfaces:**
- Consumes: `saveWorld(id, name, state, { activate })`, `setWorldCreatedBy`, `useCloudStore.getState().enqueueWorldSync(id)`, `syncWorld(id, { allowUnlinked: true })`.
- `createCareer(seed)` creates a world with a generated ID and name `New World` and sets `currentWorldId`/`currentWorldName`.
- `replaceCareer(state)` uses `currentWorldId` or creates one.

- [ ] **Step 1: Write failing career-store tests**

Test: `createCareer` writes a `worlds` record, sets the active pointer, and sets `currentWorldId`; `createNamedCareer` keeps its current behavior; `replaceCareer` without a current world creates a world; `replaceCareer` with a current world overwrites that record; after `advanceWeek`/`simulateWeeks`/`applyWorldEdit`/`exitToCareerHub`, `enqueueWorldSync` is called with the current world ID (spy on `useCloudStore.getState().enqueueWorldSync`); signed-in creation sets `createdByUserId` and calls explicit `syncWorld`; signed-out creation does neither. Existing simulation mocking in the file stays as-is.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/store/careerStore.test.ts`
Expected: FAIL — legacy-only behavior.

- [ ] **Step 3: Implement**

Add a local `persistWorld(state)` helper inside the store: resolves `currentWorldId`, saves via `saveWorld`, refreshes `savedWorlds` where the current code does, fires `enqueueWorldSync` (never awaited), and falls back to `saveCareer` only when no world ID exists. Use it in `runCommand`, `simulateWeeks`, `applyWorldEdit`, and `exitToCareerHub`.

`createCareer` delegates to the same new-game + world-save path as `createNamedCareer` but with name `New World`. `replaceCareer` generates `const worldId = get().currentWorldId ?? newWorldId()`; after saving, when `useAuthStore.getState().user` exists, call `setWorldCreatedBy(worldId, user.id)` and `void useCloudStore.getState().syncWorld(worldId, { allowUnlinked: true })`. Creation path does the same. Keep `loadCareer`/`saveCareer` for legacy migration only.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/store/careerStore.test.ts src/lib/storage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/store/careerStore.ts src/store/careerStore.test.ts
git commit -m "feat(career): make active careers world-backed and syncable"
```

---

### Task 13: Download, conflicts, previous recovery, and cloud delete

**Files:**
- Modify: `src/store/cloudStore.ts`, `src/store/cloudStore.test.ts`

**Interfaces:**
- Adds actions: `downloadCloudWorld(id)`, `downloadPreviousSnapshot(id)`, `deleteCloudWorld(id, expectedRevision)`, `resolveConflict(action: 'overwrite-cloud' | 'download-cloud' | 'download-cloud-fork')`, `clearConflict()`, `clearValidationFailure()`.
- Produces: `CloudValidationError` with `message`.
- Fork IDs: conflict `${id}:cloud:${revision}`, recovery `${id}:recovered:${revision}`. Names append `(cloud rN)` / `(recovered rN)`. Forks carry no cloud metadata and are saved with `activate: false`.

- [ ] **Step 1: Write failing tests**

- Download with no local copy saves under the same ID, marks it synced, and does not change the active world.
- A download that rejects with network/5xx/401 writes no local record, changes no metadata, and leaves the existing local world untouched.
- Clean local copy is replaced in place; dirty local copy is untouched and gets a deterministic fork.
- `downloadCloudWorld` that parses but fails `validateCareer` sets `validationFailure`, writes nothing, and does not mark anything synced.
- Previous snapshot valid → recovery fork with no cloud metadata; invalid or failed network request → nothing written and no local metadata change.
- `resolveConflict('overwrite-cloud')` re-reads the local record, uploads with `overwriteRevision === conflict.cloud.revision`, marks synced only when the local revision still matches, and a stale 409 updates `conflict` without overwriting.
- `resolveConflict('download-cloud')` stores a fork when local is dirty; `download-cloud-fork` always forks.
- `deleteCloudWorld` calls the API with the exact revision, clears local cloud metadata, keeps the local record/state, and refreshes the cloud list on success; stale 409 refreshes without clearing.
- `unlinkCloudWorld` clears metadata and does not auto-upload; explicit sync then creates a new cloud world.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/store/cloudStore.test.ts`
Expected: FAIL — actions missing.

- [ ] **Step 3: Implement**

Shared download handler: call `downloadCloudWorld`, then `validateCareer`; `null` → set `validationFailure('Cloud snapshot failed validation')` and return without any write. Decide target: no local → same ID; existing clean record (`cloudSyncedLocalRevision === localRevision`) and no account mismatch → same ID; otherwise fork. Save with `activate: false`; for same-ID/current-head only, call `markWorldCloudSynced` with the saved `localRevision`; forks never call it.

Previous handler: require an existing `validationFailure` or explicit action; validate; on success save the deterministic fork with no cloud metadata and set `pending`; on failure set `validationFailure`.

Overwrite handler: use `conflict.cloud.revision` exactly; call `syncWorld(worldId, { overwriteRevision })`; on success clear `conflict`. Delete/unlink as described; deletion never calls `deleteWorld`.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/store/cloudStore.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/store/cloudStore.ts src/store/cloudStore.test.ts
git commit -m "feat(sync): add download, conflict, and recovery handling"
```

---

### Task 14: Complete Cloud sync card

**Files:**
- Modify: `src/features/data/CloudSyncCard.tsx`, `src/features/data/CloudSyncCard.test.tsx`, `src/features/data/DataPage.tsx`

**Interfaces:**
- Consumes: auth store and all cloud store actions from Tasks 11–13.
- Renders: signed-in status, Sync now, Sign out, "This device has N local worlds" + Sync local worlds, cloud list with Download/Delete, conflict dialog, validation-failure dialog with explicit Download previous snapshot, account-mismatch unlink action.

- [ ] **Step 1: Write failing UI tests**

Test: status labels for synced/pending/offline/conflict/blocked; "Sync now" calls `flushWorldSync(currentWorldId)` (or `syncAllLocalWorlds` when no active world); cloud list Download calls `downloadCloudWorld(id)`; Delete confirms and calls `deleteCloudWorld(id, revision)`; conflict dialog "Keep this device" calls `resolveConflict('overwrite-cloud')` and "Download cloud" calls `resolveConflict('download-cloud')`; validation failure shows "Download previous snapshot" and calls `downloadPreviousSnapshot(id)`; account mismatch shows the unlink action; safe-copy text states local data is never deleted.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/features/data/CloudSyncCard.test.tsx`
Expected: FAIL — UI incomplete.

- [ ] **Step 3: Implement**

Keep copy short. Use existing `Button`, `Card`, `Modal`, `Input` components. Local world count comes from `useCareerStore((s) => s.savedWorlds)`. Cloud list comes from `useCloudStore((s) => s.worlds)`. Disable actions while `preparing` or `syncing`. The danger-zone note stays local-only; add "Cloud copies are not deleted" only where relevant.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/features/data/CloudSyncCard.test.tsx src/features/data/DataPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/data/CloudSyncCard.tsx src/features/data/CloudSyncCard.test.tsx src/features/data/DataPage.tsx
git commit -m "feat(cloud): add complete sync, conflict, and recovery UI"
```

---

## Phase 5 — End-to-End Proof and Operations

### Task 15: Real large-data E2E script

**Files:**
- Create: `scripts/cloud-e2e.mjs`

**Interfaces:**
- Requires `E2E_BASE_URL` (default `http://localhost:3001`) and optional `E2E_EMAIL`/`E2E_PASSWORD`.
- Uses real HTTP against the real server and real PostgreSQL; no mocks.

- [ ] **Step 1: Write the script**

Register (409 → login), capture the cookie, then:

1. Build a JSON payload ≥ 80 MB (structured padding plus ~6 MB random hex), gzip it, compute both hashes, and PUT a new world. Assert `201`, revision 1, compressed body ≤ 64 MiB.
2. GET the world; assert received bytes hash to `X-World-Content-SHA256`, gunzip, assert `X-World-State-SHA256`, and byte length.
3. PUT base 1 → revision 2; GET `?version=previous` → revision 1 and `X-World-Is-Previous: 1`.
4. PUT with stale base 1 → 409; PUT with `X-Overwrite-Revision: 2` → 200; repeat stale overwrite → 409.
5. DELETE with stale revision → 409; correct → 204; list no longer contains it.
6. Print `E2E OK` and exit non-zero on any failed assertion.

Use `node:zlib` (`gzipSync`, `gunzipSync`) and `node:crypto`; use `fetch` and `headers.getSetCookie()`.

- [ ] **Step 2: Run against the real stack**

Run: `npm run db:up`, `npm run start:server` (in another shell), then `$env:E2E_BASE_URL='http://localhost:3001'; npm run test:e2e`.
Expected: `E2E OK`; logs show one ~80 MB JSON upload with a compressed body well under the limit.

- [ ] **Step 3: Manual browser checklist (record results in the commit message)**

- Real 80 MB world upload from Data page; worker prepares, UI stays responsive; download on a second browser profile; both hashes verified.
- Advance one week after download, upload revision 2, open on the first profile.
- Edit both profiles → 409; resolve with both actions; confirm no local data loss.
- Force overwrite with a stale revision → 409 again.
- Stop the server mid-upload and mid-download → local save intact; restart and retry.
- Sign out and sign in as another account → previous worlds show blocked, no upload.
- Corrupt a stored cloud snapshot in the test DB → download fails validation, nothing local changes, previous recovery creates a fork.

- [ ] **Step 4: Commit**

```bash
git add scripts/cloud-e2e.mjs
git commit -m "test(cloud): add real large-data sync E2E script"
```

---

### Task 16: README, backup/restore drill, and full verification

**Files:**
- Modify: `README.md`, `.env.example`, `compose.yaml` (only if the drill exposed a gap)

**Interfaces:**
- Documents: setup, dev/prod commands, offline semantics, cloud limits, security notes, backup/restore, rollback.

- [ ] **Step 1: Run the backup/restore drill**

```bash
docker compose exec -T db pg_dump -U gfd -d gfd -Fc --file=/tmp/gfd.dump
docker compose cp db:/tmp/gfd.dump ./gfd.dump
docker compose exec -T db createdb -U gfd gfd_restore
docker compose cp ./gfd.dump db:/tmp/gfd.dump
docker compose exec -T db pg_restore -U gfd -d gfd_restore --no-owner /tmp/gfd.dump
docker compose exec -T db psql -U gfd -d gfd_restore -c "select count(*) from users; select count(*) from worlds;"
```

Then verify one world by downloading it through an API instance pointed at `gfd_restore` and comparing both hashes (use `scripts/cloud-e2e.mjs` or `psql` `encode(sha256(state),'hex')`).

- [ ] **Step 2: Update README**

Sections: Cloud sync overview (optional, local-first), local dev (`db:up`, `dev:server`, `dev`, `test:server`), production (Express static or static host + `/api` proxy, `COOKIE_SECURE`, `TRUST_PROXY`), offline definition (assets loaded; no service worker), limits, security (scrypt, HttpOnly cookie, no CORS, hashes), backup/restore commands and retention (7 daily / 4 weekly / 3 monthly, encrypt off-host), rollback (disable server; IndexedDB untouched), and the manual E2E checklist.

- [ ] **Step 3: Run full verification**

Run, in order: `npm run test`, `npm run test:server`, `npm run typecheck`, `npm run lint`, `npm run build`.
Expected: all pass; server tests only with `TEST_DATABASE_URL`; client tests need no database.

- [ ] **Step 4: Commit**

```bash
git add README.md .env.example compose.yaml
git commit -m "docs(cloud): document setup, limits, backup, and offline behavior"
```

---

## Self-Review Notes

- Spec coverage: local metadata (§5.3), queue (§5.4), server stack/layout (§5.5), schema (§5.6), API (§5.7), auth/security (§5.8), sync engine (§5.9), conflicts (§5.10), recovery (§5.11), world-backed careers (§5.12), migration UX (§5.13), UI (§5.14), deployment (§5.15), backup/restore (§5.16), phases/tests (§6), compatibility (§7), invariants (§8) each map to a task above.
- Type consistency: `CloudWorldSummary` is the client name for the server's `WorldSummary` JSON; `saveWorld` keeps its first three parameters and adds an optional fourth; all metadata helper names are used identically in Tasks 10–14.
- Deliberate simplification: no `dotenv` dependency; Node 24 `--env-file-if-exists` loads `.env`. No `supertest`; tests use `app.listen(0)` and built-in `fetch`.