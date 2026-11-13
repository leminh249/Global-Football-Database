# Optional Cloud Sync Backend Design (v2)

**Date**: 2026-11-13  
**Status**: Final design for approval  
**Topic**: Add an optional PostgreSQL-backed cloud sync layer without changing the local-first simulation, save format, or IndexedDB data

---

## 1. Intent and the Why

The app currently runs fully in the browser: IndexedDB is the source of truth, the simulation engine runs in a Web Worker, and there is no server. The goal is to let a player:

- keep playing fully offline, with saves on the local device;
- optionally sign in and upload worlds to the cloud;
- download a world on another device and continue from there;
- never lose local progress because of a cloud error, conflict, or failed validation.

Cloud sync is additive. PostgreSQL is only the cloud snapshot store. IndexedDB, the Web Worker simulation, and the local save flow remain authoritative during play.

---

## 2. Current Architecture Audit

### 2.1 Data flow today

| Layer | File | Behaviour |
| --- | --- | --- |
| Game model | `src/domain/types.ts` | `GameState` contains countries, competitions, clubs, players, staff, referees, all seasons, and the current season id. |
| Validation | `src/domain/schema.ts` | Zod schema, referential-integrity checks, export/import envelope. |
| Local persistence | `src/lib/storage.ts` | IndexedDB database `gfd`, version 4, stores: `career`, `backup`, `meta`, `worlds`, `active`. `saveWorld` writes the full `GameState` after every simulation step. |
| Integration point | `src/store/careerStore.ts` | Loads/saves worlds, calls the worker, merges historical seasons, updates Zustand state, then saves. This is the only place that needs a cloud hook. |
| Simulation | `src/sim/**`, `src/lib/simulationClient.ts` | Deterministic engine in a Web Worker. No server dependency. Not changed by this design. |
| World size | measured with `createNewGame('size-probe')` | **80,356,620 bytes JSON**, **7,273,017 bytes gzip**. Size grows as match history accumulates. |
| Data page | `src/features/data/DataPage.tsx` | Export/import, new career, browser storage quota, local persistence request, local delete. Export/import must keep working. |
| Welcome | `src/features/welcome/WelcomePage.tsx` | Rendered at `/` and `/welcome` outside `AppLayout`; has no link to cloud or Data today. |

### 2.2 Measured constraints

- Sending an 80 MB JSON state over HTTP on every weekly save is not acceptable. The client must compress (gzip ≈ 7.3 MB initially) and the server should store the compressed bytes directly.
- The server cannot cheaply parse and validate an 80 MB `GameState` on every upload. Validation stays on the client, where the same Zod schema already exists; the server treats the snapshot as opaque bytes and protects integrity with hashes, size limits, and a previous snapshot.
- `JSON.stringify` of 80 MB plus gzip/hash work is noticeable. It must not run synchronously on the main thread during simulation; a dedicated sync worker keeps the UI responsive.

### 2.3 Gaps that must be fixed before sync

1. **Legacy career path.** `DataPage` calls `createCareer`, which saves only the legacy `career` store and leaves `currentWorldId` null. `replaceCareer` can write a `worlds` record under `legacy-world` without setting `currentWorldId`. These active careers would be invisible to a sync hook keyed on `currentWorldId`.
2. **No cloud identity.** Local world records have no revision or account metadata.
3. **New devices have no cloud entry point.** Welcome has no link to Data, and Load Game lists only local worlds.
4. **Existing local saves are user data.** The IndexedDB schema must not be deleted, reset, or migrated destructively.
5. **Account switching.** Cloud metadata must not cause one account's world to be uploaded to another account.

---

## 3. Goals, Non-Goals, Anti-Goals

### Goals

- Keep the app fully usable offline and without an account.
- Keep IndexedDB as the primary source of truth; PostgreSQL only serves cloud sync.
- Keep the simulation engine, worker, worker protocol, `GameState`, and export/import format unchanged.
- Add optional email/password accounts with secure sessions.
- Upload any local world to PostgreSQL and download it on another device.
- Coalesce cloud uploads with a queue and debounce so a burst of local saves produces one upload of the latest state.
- Track `localRevision` so an upload of an older snapshot can never mark newer local data as synced.
- Detect sync conflicts and never silently overwrite newer work.
- Require the latest cloud revision for force overwrite and delete.
- Keep one previous cloud snapshot per world and make recovery explicit.
- Preserve existing local worlds, exports, IDs, and schema version 1.
- Provide tested PostgreSQL backup and restore procedures.

### Frozen Surfaces (must not change)

- `src/sim/**` and `src/lib/simulationClient.ts` — no simulation engine or worker changes.
- `src/sim/workerProtocol.ts` — worker protocol stays as-is.
- `src/domain/types.ts` — no `GameState` shape changes.
- `src/domain/schema.ts` and `src/lib/exportImport.ts` — export/import envelope and validation behaviour stay compatible.
- IndexedDB database name (`gfd`), version (4), and object stores. Only optional metadata fields may be added to world records.

### Non-Goals

- Moving the simulation engine or match engine to the server.
- Normalising clubs/players/matches into relational tables.
- Real-time multiplayer, shared worlds, or multiple users editing one world.
- Password reset, email verification, or OAuth in this phase.
- Automatic background sync while the browser tab is closed.
- A service worker / PWA offline shell. (Offline semantics are defined in §5.14.)
- Changing `GameState` or bumping `SCHEMA_VERSION`.

### Anti-Goals

- Deleting or resetting IndexedDB during login, sync, migration, or logout.
- Blocking local play when the server is down, not configured, or the user is logged out.
- Last-write-wins without warning.
- Sending uncompressed 80 MB payloads in the normal path.
- Marking a local record synced when a newer local save happened during upload.
- Automatically overwriting local data after a failed validation.
- Replacing real API behaviour with mocks or fake data in the product.

---

## 4. Approaches Considered

### Approach A (Selected): Additive Cloud Snapshot Sync

Local IndexedDB remains authoritative for gameplay. A new Express + PostgreSQL service stores whole-world compressed snapshots, with optional accounts. The client uploads after local saves (debounced/coalesced) and downloads explicitly when resuming on another device.

**Trade-off:** the server is a snapshot store, not a game authority. Conflicts must be handled on the client. This is the smallest design that meets offline-first, cross-device, and "do not touch the engine/GameState" constraints.

### Approach B: Server-Run Simulation

The server loads a world, executes the engine, and returns results. This avoids uploading state on every week, but requires a long-running job model, server-side state caching, API redesign for every view, and a rewrite of the worker boundary. It also violates the "do not rewrite the simulation engine" constraint in practice.

### Approach C: Normalised Multi-User Game Database

Clubs, players, matches, and standings become relational tables. This supports shared worlds but requires rewriting selectors, simulation persistence, and authorization per entity. Far beyond the requested scope.

### Rejected: Cloud-Only Storage

Removing IndexedDB would break offline play and the user's explicit requirement. Rejected.

---

## 5. Architecture

### 5.1 Principles

1. **Local first.** Every simulation step writes to IndexedDB before any network call. Cloud failure never blocks play.
2. **Opaque snapshots.** The server stores gzip-compressed `GameState` bytes. It does not import the domain model or parse 80 MB JSON.
3. **Client validates.** Existing Zod schema and referential-integrity checks validate downloaded/imported states before they enter the local store.
4. **No silent data loss.** Local revisions, cloud revisions, explicit conflict resolution, a previous cloud snapshot, and local forks on conflict.
5. **Optional auth.** Logged-out users keep the entire existing experience. The account UI lives on the Data page; there is no app-wide login gate.
6. **One upload at a time per world, latest state wins.** The queue debounces and coalesces; in-flight uploads never mark newer data synced.

### 5.2 Identity model

- **Local world ID is the cloud world ID.** A normal local record and its cloud row share the same `id`. No separate `cloudWorldId` field is needed.
- **Conflict copies and recoveries are forks.** They receive a new local ID and therefore a new cloud identity if uploaded. They never address the original cloud row.
- **Cloud metadata is account-scoped.** `cloudUserId` records which account owns `cloudRevision`. Auto-sync is blocked if the current account differs.
- **World IDs** are validated against `^[A-Za-z0-9:_-]{1,100}$` (existing local IDs fit). Deterministic fork IDs use the same character set.

### 5.3 Local sync metadata (no `GameState` change)

Extend only the IndexedDB record type and its summary:

```ts
export interface SavedWorldRecord extends SavedWorldSummary {
  state: GameState;

  // Monotonic per local record. Incremented by every saveWorld write.
  localRevision?: number;

  // Last cloud revision this local record is based on.
  cloudRevision?: number;

  // Exact localRevision that was successfully uploaded/downloaded.
  // Undefined means this record has never been synced.
  cloudSyncedLocalRevision?: number;

  // Account that owns cloudRevision.
  cloudUserId?: string;

  // Account that created the local record while signed in.
  createdByUserId?: string;
}
```

Dirty check (purely local, no clock comparison):

```ts
record.cloudSyncedLocalRevision === undefined
  || record.localRevision !== record.cloudSyncedLocalRevision
```

Rules:

- `saveWorld` reads the existing record in the same transaction, preserves cloud fields, and sets `localRevision = (existing?.localRevision ?? 0) + 1`.
- `markWorldCloudSynced(id, revision, uploadedLocalRevision, userId)`:
  - always sets `cloudRevision = revision` and `cloudUserId = userId`;
  - sets `cloudSyncedLocalRevision = uploadedLocalRevision` **only if the current `localRevision` still equals `uploadedLocalRevision`**;
  - returns whether the record is fully synced. If false, the queue re-enqueues the newer local state.
- `clearWorldCloudMeta(id)` removes `cloudRevision`, `cloudSyncedLocalRevision`, and `cloudUserId`; local data and `localRevision` stay.
- `setWorldCreatedBy(id, userId)` records who created/imported the world while signed in.
- `getWorldRecord(id)` is a pure read with no active-world side effects.
- `saveWorld` gets an optional `{ activate?: boolean }` (default `true`) so a cloud download can add a local record without changing the active pointer.
- No IndexedDB version bump: object stores are unchanged; all fields are optional. Legacy records normalize to `localRevision = 0` and are dirty until first sync.

Extract `validateCareer` into `src/lib/careerValidation.ts` so local and cloud loads share the same validation. This is a move, not a behaviour change.

### 5.4 Cloud Sync Queue, debounce, and coalescing

The queue is in memory; the durable source of truth is the local record's `localRevision` and dirty flag.

- `enqueueWorldSync(worldId)` is called after every successful local save.
- If logged out, the call is a no-op.
- If `cloudUserId` exists and differs from the current user, mark the world `blocked-account`; do not upload.
- If `cloudUserId` is absent and `createdByUserId` differs from the current user, do not auto-upload; explicit sync only.
- Debounce: `SYNC_DEBOUNCE_MS` default 2,000 ms. Repeated saves for the same world reset the timer, so a burst coalesces into one upload.
- Maximum wait: `SYNC_MAX_WAIT_MS` default 10,000 ms. Continuous saves cannot starve the queue.
- One upload at a time per world. If a local save lands while an upload is in flight, set `rerun = true`; the completion handler re-enqueues if `markWorldCloudSynced` reports that the record is still dirty.
- On `exitToCareerHub` / explicit "Sync now", flush the timer and upload immediately (best effort).
- On app start, a dirty world whose `cloudUserId` matches the current user may be enqueued. Unlinked worlds require the explicit "Sync local worlds" action.
- No persistent queue is needed: local records persist the dirty state. Automatic sync only runs while the app is open.

### 5.5 Server stack

- Node.js + TypeScript + Express 5.
- PostgreSQL via `pg` (raw SQL, no ORM).
- `dotenv` for local configuration; Docker Compose for a reproducible environment.
- `zlib`/`node:crypto` from Node for compression and password/session handling.
- The server serves the built `dist/` in production, so the frontend and API share an origin.
- The same `dist/` can be served by any static host with `/api` reverse-proxied to Express (same origin) for cold-start availability and offline use.

Suggested layout:

```
server/
  migrations/001_init.sql
  src/
    index.ts        # config, listen, static serving
    app.ts          # Express app factory (also used by tests)
    db.ts           # pg Pool + migration runner
    auth.ts         # scrypt, sessions, cookie parsing, auth routes/middleware
    worlds.ts       # snapshot routes, metadata validation, conflict transaction
    http.ts         # async handler, ApiError, error middleware
    auth.test.ts
    worlds.test.ts
```

Frontend additions:

```
src/lib/cloudApi.ts          # fetch wrappers, headers, hashes, errors
src/lib/syncWorker.ts        # JSON stringify + gzip + SHA-256 off the main thread
src/lib/syncEncoder.ts       # worker client + main-thread fallback
src/lib/careerValidation.ts  # shared validateCareer
src/store/authStore.ts       # optional account state
src/store/cloudStore.ts      # queue, sync status, conflicts, cloud list
src/features/data/CloudSyncCard.tsx
```

### 5.6 Database schema

```sql
create table schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create unique index users_email_lower_unique on users (lower(email));

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index sessions_user_id_idx on sessions(user_id);
create index sessions_expires_at_idx on sessions(expires_at);

create table worlds (
  user_id uuid not null references users(id) on delete cascade,
  id text not null,
  name text not null,
  seed text not null,
  season_year integer not null,
  current_week integer not null,
  club_count integer not null,
  revision integer not null default 1,

  -- Exact bytes served and stored (gzip). Used for transport integrity.
  state bytea not null,
  content_sha256 text not null,

  -- SHA-256 of the uncompressed JSON bytes. Used for payload integrity.
  state_sha256 text not null,

  -- One previous snapshot, used only for explicit recovery.
  previous_state bytea,
  previous_content_sha256 text,
  previous_state_sha256 text,

  size_bytes integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index worlds_user_updated_idx on worlds(user_id, updated_at desc);
```

No `GameState` tables. `state` is gzip JSON, usually 7–20 MB. One previous snapshot doubles storage per world; acceptable for recovery. `state_sha256` covers the uncompressed bytes; `content_sha256` covers the stored gzip bytes.

### 5.7 API contract

All endpoints are under `/api`. Cookies are same-origin only; CORS is not enabled.

#### Auth

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | `{ email, password }` | `201 { user: { id, email } }` + `Set-Cookie` |
| `POST` | `/api/auth/login` | `{ email, password }` | `200 { user: { id, email } }` + `Set-Cookie` |
| `POST` | `/api/auth/logout` | — | `204`, clears cookie |
| `GET` | `/api/auth/me` | — | `200 { user }` or `401` |

Validation: email format and max length; password 8–200 characters. Duplicate email returns `409` with a generic conflict message. Login failures are always generic.

#### Worlds

`WorldSummary`:

```ts
{
  id: string;
  name: string;
  seed: string;
  seasonYear: number;
  currentWeek: number;
  clubCount: number;
  revision: number;
  sizeBytes: number;
  updatedAt: string; // ISO from server
}
```

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/worlds` | `200 { worlds: WorldSummary[] }`, newest first. No state bytes. |
| `GET` | `/api/worlds/:id` | `200` snapshot, `404`. |
| `GET` | `/api/worlds/:id?version=previous` | Previous snapshot, `404` if none. |
| `GET` | `/api/worlds/:id?encoding=identity` | Fallback only: decompressed JSON (`application/json`), for browsers without `DecompressionStream`. |
| `PUT` | `/api/worlds/:id?name=&seed=&seasonYear=&currentWeek=&clubCount=` | Create/update. Body is the state. `201` on create, `200` on update. |
| `DELETE` | `/api/worlds/:id` | `204`, deletes cloud copy only. Local copy is untouched. Requires `X-Expected-Revision`. |

#### Download response (normal path)

- `Content-Type: application/octet-stream`
- `Content-Encoding` is intentionally **not** set; the body is gzip and the client decompresses explicitly.
- `X-World-Encoding: gzip`
- `Cache-Control: no-store`
- Metadata headers: `X-World-Id`, `X-World-Name` (URL-encoded), `X-World-Seed` (URL-encoded), `X-World-Season-Year`, `X-World-Current-Week`, `X-World-Club-Count`, `X-World-Revision`, `X-World-Updated-At`, `X-World-Content-SHA256`, `X-World-State-SHA256`
- Previous response adds `X-World-Is-Previous: 1`; its `X-World-Revision` is `currentRevision - 1`.
- The identity fallback returns `application/json` and only `X-World-State-SHA256` (no decompression/hash check is possible for the served JSON without re-encoding).

Client verification:

1. Read `response.arrayBuffer()`.
2. Verify SHA-256 equals `X-World-Content-SHA256`.
3. Decompress with `DecompressionStream('gzip')`.
4. Verify SHA-256 of the decompressed bytes equals `X-World-State-SHA256`.
5. `JSON.parse` only after both hashes pass.
6. Validate with the shared `validateCareer` (Zod + referential integrity + name normalization).

#### Upload request

- `Content-Type: application/json`
- `Content-Encoding: gzip` normally; plain JSON is accepted as a fallback (server gzips before storing).
- `X-Base-Revision: <number>` — the cloud revision the local copy is based on. Omitted or `0` means "expect no cloud copy" (create).
- `X-Overwrite-Revision: <number>` — only after the user confirms overwriting a conflict. The server requires the current cloud revision to equal this exact value; otherwise it returns `409` again. This replaces a blind force flag.
- `X-Content-SHA256: <hex>` — SHA-256 of the exact request body (required).
- `X-State-SHA256: <hex>` — SHA-256 of the uncompressed JSON bytes (required).
- `X-Client-Version: <app version>` — optional diagnostics.

#### Conflict responses

- Existing world + missing/stale `X-Base-Revision` → `409 { error: 'conflict', world: WorldSummary }`.
- `X-Overwrite-Revision` present but current revision differs → `409 { error: 'conflict', world: WorldSummary }`.
- `404` when `X-Base-Revision` is set but the cloud world was deleted; the client may retry as a create after user confirmation.
- `DELETE` with stale `X-Expected-Revision` → `409 { error: 'conflict', world: WorldSummary }`.

#### Server rules

- Ownership is always derived from the session; `user_id` is never accepted from the client.
- World IDs are validated against `^[A-Za-z0-9:_-]{1,100}$`.
- Metadata limits: name/seed ≤ 200 chars; season year 1900–3000; week 1–40; club count 0–5000.
- Compressed request limit: 64 MiB default (`MAX_WORLD_BYTES`). Decompressed state limit: 512 MiB (`MAX_STATE_BYTES`), enforced during streaming decompression to prevent zip bombs.
- The server verifies `X-Content-SHA256` over the raw request bytes, stream-decompresses gzip with the output limit, hashes the decompressed bytes, and verifies `X-State-SHA256`. It does not parse or validate `GameState`.
- Updates run in one transaction with `SELECT ... FOR UPDATE` to avoid lost updates between two devices.
- `updated_at` and `revision` are server-generated. `revision` increments on every successful write.
- On update/overwrite, the current state becomes `previous_state` with its hashes. On create, previous fields are null.

### 5.8 Authentication and security

- Passwords: Node `crypto.scrypt` (random 16-byte salt, N=16384, r=8, p=1, 64-byte key), stored as a versioned string. Verify with `timingSafeEqual`.
- Sessions: 32 random bytes, base64url. Only the SHA-256 hash is stored in `sessions`. Cookie `gfd_session` is `HttpOnly`, `SameSite=Lax`, `Path=/`, 30 days, and `Secure` when `COOKIE_SECURE=true` (production). A new session token is issued on login; old sessions remain until expiry and can be invalidated by deleting rows.
- Same-origin JSON API, CORS disabled, `SameSite=Lax`. Cross-origin form posts cannot send JSON or custom headers, so a separate CSRF token is not required in this design. If a split-origin deployment is ever added, it must use an explicit allowlist, `SameSite=None; Secure`, and CSRF protection; that is out of scope.
- Auth rate limit: in-memory fixed window on `/api/auth/*` (for example 20 requests per 10 minutes per IP, plus a per-email counter). Clean expired entries periodically.
- Request limits: JSON body limit for auth routes; raw body limit and decompression output limit for worlds.
- SQL injection: parameterized queries only. Ownership filters on every world query.
- Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` minimal. TLS/HSTS terminate at the reverse proxy.
- Logs never include passwords, session tokens, emails in bulk, or state bytes. Server errors return generic JSON; stack traces stay server-side. Use a request id for correlation.
- Secrets live in `.env`, never committed. `.env.example` contains placeholders only.
- PostgreSQL: dedicated application role, not superuser; SSL for managed databases (`DATABASE_SSL=true`). Backups are encrypted at rest and access-controlled.
- Session cleanup: delete expired sessions on login and on lookup; optionally a startup sweep.
- Dependency audit (`npm audit`) and lockfile review before release.

### 5.9 Client sync engine

New files:

- `src/lib/cloudApi.ts` — typed fetch wrappers, `ApiError` with status/code, header parsing, auth requests.
- `src/lib/syncEncoder.ts` — sends `{ requestId, state }` to the sync worker; falls back to main-thread encoding with a visible "Preparing sync…" state.
- `src/lib/syncWorker.ts` — dedicated worker (separate from the simulation worker) that:
  - `JSON.stringify(state)`;
  - UTF-8 encodes;
  - gzips with `CompressionStream('gzip')` when available (identity fallback);
  - computes SHA-256 of both the uncompressed bytes and the exact compressed/identity body;
  - returns `{ body, encoding, contentSha256, stateSha256, sizeBytes }`.
- `src/store/authStore.ts` — `user`, `status`, `init`, `login`, `register`, `logout`.
- `src/store/cloudStore.ts` — cloud world list, queue, sync status, conflict state, and actions:
  - `enqueueWorldSync(worldId)`, `flushWorldSync(worldId)`;
  - `syncWorld(worldId, options)` — used for explicit create/import sync;
  - `syncAllLocalWorlds()` — sequential upload with progress;
  - `downloadCloudWorld(id)` — validates and stores; never changes the active pointer;
  - `downloadPreviousSnapshot(id)` — explicit recovery only;
  - `deleteCloudWorld(id, expectedRevision)`;
  - `resolveConflict('overwrite-cloud' | 'download-cloud' | 'download-cloud-fork')`;
  - `unlinkCloudWorld(id)` — clears cloud metadata after account change.
- `src/features/data/CloudSyncCard.tsx` — account form, sync status, cloud list, conflict/recovery UI.

Integration with `careerStore`:

- After each successful local `saveWorld`, call `useCloudStore.getState().enqueueWorldSync(worldId)` fire-and-forget. This covers weekly simulation, batch simulation, world edits, imports, and world switches.
- On create/import, call `syncWorld(worldId, { allowUnlinked: true })` after the local save; this is the explicit first upload.
- If logged out, the call is a no-op.
- If the network fails, set `syncStatus='offline'`; local play continues. The next local save or "Sync now" retries.
- If the server returns `409`, set `syncStatus='conflict'` and stop auto-sync for that world until resolved.
- On 401, clear auth state and fall back to local-only.

Sync completion:

- The upload captures `snapshotLocalRevision` and `baseRevision` from the record.
- On success, `markWorldCloudSynced(id, newRevision, snapshotLocalRevision, userId)`.
- If the local record changed during upload, it is not marked synced; its `cloudRevision` is updated to the new base and the queue re-enqueues the latest local state. New data is never falsely marked synced.

### 5.10 Conflict resolution

Local state is dirty when `cloudSyncedLocalRevision` is undefined or differs from `localRevision`.

- **Normal upload:** send `X-Base-Revision = cloudRevision` (or omit for a new cloud world).
  - Match → update, increment revision, mark synced with the captured local revision.
  - `409` → show conflict. Do not overwrite automatically.
  - `404` with a base revision → cloud copy was deleted; offer "create again" or cancel.
- **Resolve "Keep this device" (overwrite cloud):**
  - The conflict response includes the latest `world.revision` (R).
  - Send `PUT` with `X-Overwrite-Revision: R`.
  - The server re-checks that the current revision is still R. If another device wrote in the meantime, it returns `409` with the new summary and the UI refreshes; there is no blind overwrite.
  - The server keeps the overwritten state as `previous_state`.
- **Resolve "Download cloud":**
  - If the local copy is clean and not linked to another account, replace it in place (no local work is lost).
  - If the local copy is dirty or linked to another account, save the downloaded world under a deterministic fork ID `<id>:cloud:<revision>` with a `(cloud rN)` name suffix. Never overwrite the dirty local copy. Re-downloading the same revision reuses that fork.
- **Download from another device:** if no local copy exists, save with the same world ID and mark synced. If a clean local copy exists, update it in place. If dirty, use the fork rule.
- **Download never changes the active world automatically.** It saves and marks synced with `activate: false`; the UI shows "Downloaded" with an "Open" action. "Open" calls `loadNamedCareer(id)` and navigates to the dashboard only after the user clicks.
- **Delete cloud world:** requires `X-Expected-Revision` from the cloud list. A stale revision returns `409` and the list refreshes. Deletion never touches local data; local cloud metadata is cleared so a later upload can create the world again.
- **Account change:** if `cloudUserId` differs from the signed-in user, the world is shown as "Synced to another account"; auto-sync is blocked. The user can explicitly "unlink and upload to this account", which clears cloud metadata first.

### 5.11 Previous snapshot recovery

- `GET /api/worlds/:id?version=previous` returns the previous snapshot and `X-World-Is-Previous: 1`.
- Its `X-World-Revision` is `currentRevision - 1`; this is metadata only, never a base for a silent overwrite.
- If the current cloud snapshot fails validation:
  - **No local write happens.** The current state is not saved, replaced, or marked synced.
  - The UI reports "Cloud snapshot failed validation" and offers a separate "Download previous snapshot" action.
- If the user explicitly downloads the previous snapshot:
  - Validate it first. If it also fails, write nothing and report the failure.
  - If valid, save it as a **new local fork** with ID `<cloudId>:recovered:<previousRevision>` (reused if it already exists) and name `<Name> (recovered rN)`.
  - The fork has **no cloud metadata** (`cloudRevision`/`cloudSyncedLocalRevision` undefined). It is not marked synced to the current cloud head and cannot silently downgrade the newer cloud snapshot.
  - The user can open it, inspect it, and then explicitly upload it as a new cloud world, or use force overwrite with the latest revision if they want to replace the broken head.
- Recovery never overwrites an existing local world.

### 5.12 World-backed active careers

To ensure every active career is syncable:

- `createCareer(seed)` creates a normal `worlds` record with a generated ID and a default name, sets `currentWorldId`/`currentWorldName`, and then triggers the explicit first sync if signed in.
- `replaceCareer(state)` (import) uses the current `currentWorldId` if present; otherwise it creates a new world ID, saves the state there, and sets `currentWorldId`.
- `saveCareer`/`loadCareer` remain only for backward-compatible legacy records and migration. New flows do not write the legacy `career` store.
- `listSavedWorlds` keeps the existing legacy migration (only when `worlds` is empty).
- `createdByUserId` is set when a world is created/imported while signed in. Auto-sync requires `cloudUserId === user.id` or (`cloudUserId` absent and `createdByUserId === user.id`). Unlinked older worlds require explicit sync.

### 5.13 Migration plan for existing data

- **IndexedDB:** no version bump, no reset, no destructive rewrite. Existing worlds load exactly as before. Optional metadata fields are absent until first use; legacy records are dirty and unsynced.
- **First sign-in on an existing device:** the Data page shows "This device has N local worlds" with a "Sync local worlds" action. Each world uploads with its existing ID and base revision `null`. Progress and per-world errors are shown. Local records are marked synced only after successful upload and only if their `localRevision` still matches.
- **First sign-in on a new device:** Welcome → **Cloud sync** button → `/data` → sign in/register → cloud worlds list → Download → Open. The downloaded world becomes a normal local world in IndexedDB.
- **Cloud restore:** previous snapshot recovery is explicit, forked, and never automatic. See §5.11.
- **Export/import:** unchanged. Exported JSON contains no cloud metadata and remains portable. Importing while signed in creates a new local world and sets `createdByUserId`.
- **Rollback:** removing or disabling the cloud service leaves local play and IndexedDB untouched. The app starts and plays normally without `/api`.

### 5.14 UI changes

- **Welcome page:** add a **Cloud sync** button/link that navigates to `/data#cloud-sync` (the route works even with no local career). This is the new-device entry point. The Load Game modal remains local-only for now.
- **Data page (main cloud hub):** new "Cloud sync" card with:
  - logged out: email/password, Login/Register toggle, explanation that local play needs no account;
  - logged in: email, sync status (`Synced`, `Local changes pending`, `Syncing`, `Offline`, `Conflict`, `Blocked: another account`), "Sync now", "Sign out";
  - local-world migration action, count, and per-world progress;
  - cloud worlds list with name, season/week, updated time, revision, "Download", "Delete from cloud";
  - conflict dialog with "Keep this device (overwrite cloud)" and "Download cloud (keep local as fork)";
  - failed-validation dialog with "Download previous snapshot" (explicit), never automatic;
  - account-mismatch action "Unlink from other account and upload to this one".
- Keep the existing export/import and new-career cards.
- Keep the browser storage card (local-first remains true).
- Update the About text from "no backend" to "local-first with optional cloud sync".
- Danger zone remains local-only and explicitly says cloud copies are not deleted.
- **TopBar:** optional small sync indicator; not required for the first complete version.

### 5.15 Deployment and offline semantics

- **Offline definition:** after the app assets are available (already loaded, installed, or served from a static host), all local features work without `/api`. A cold reload requires a static host or the Express app. A service worker/PWA shell is a non-goal in this phase.
- **Production:** serve `dist/` from Express or any static host/reverse proxy on the same origin, with `/api` proxied to Express. Same-origin keeps cookies and avoids CORS.
- **Docker Compose:**
  - `db`: `postgres:16-alpine`, named volume, healthcheck;
  - `app`: builds the frontend, runs the server, depends on `db` being healthy, exposes `3001`.
- **Development:**
  - `npm run db:up` (Docker Postgres only);
  - `npm run dev:server` (Express with watch);
  - `npm run dev` (Vite, proxy `/api` to the server).
- **Environment:** `.env.example` with `DATABASE_URL`, `PORT`, `COOKIE_SECURE`, `SESSION_DAYS`, `MAX_WORLD_BYTES`, `MAX_STATE_BYTES`, `DATABASE_SSL`, `TRUST_PROXY`.
- If behind a reverse proxy, set `TRUST_PROXY` so secure cookies and IP rate limiting behave correctly.
- README: setup, migration, offline behaviour, cloud limits, security notes, backup/restore.

### 5.16 PostgreSQL backup and restore

- Docker volume `gfd_pgdata` holds the database. It is not a backup.
- Backup (custom format, compressed):
  - `pg_dump --format=custom --no-owner --file=gfd-YYYYMMDD.dump "$DATABASE_URL"`.
  - Store off-host, encrypted at rest, access-controlled.
  - Suggested retention: 7 daily, 4 weekly, 3 monthly.
  - Run before every schema migration.
- Restore:
  - Create an empty database, then `pg_restore --clean --if-exists --no-owner --dbname "$TARGET_URL" gfd-YYYYMMDD.dump`.
  - Restore into a separate verification database first; never overwrite production without a fresh backup.
- Verification:
  - `pg_restore --list` confirms the archive.
  - Row counts for `users`, `sessions`, `worlds`.
  - Recompute `content_sha256`/`state_sha256` for a sample world or download it through the API and verify the client hashes.
  - Perform a restore drill at least once per release cycle.
- Point-in-time recovery (WAL archiving) is out of scope for local Docker; managed PostgreSQL should enable PITR.
- Backups include the previous snapshots, so recovery data is preserved.

---

## 6. Implementation Phases and Tests

Every phase ends with `typecheck`, lint for touched files, and its tests. No phase changes frozen surfaces.

### Phase 0 — Audit and design

- Completed: architecture audit, measured state size, schema/API/migration design, conflict model, consistency matrix.

### Phase 1 — Server foundation, schema, auth

- Add server dependencies/config, migration runner, `001_init.sql`.
- Implement health check, password hashing, sessions, register/login/logout/me, auth rate limit, security headers.
- Tests against a **real PostgreSQL test database** (`TEST_DATABASE_URL`), not mocked APIs:
  - register → me → logout;
  - duplicate email, invalid email/password, wrong password;
  - cookie flags, session expiry, unauthorized access;
  - scrypt round-trip and timing-safe verification;
  - rate limit and request-size rejection.
- Acceptance: `npm run test:server` passes with Docker Postgres; `/api/health` returns OK.

### Phase 2 — World snapshot API

- List/get/previous/save/delete, ownership checks, metadata validation, gzip + dual SHA verification, revision/conflict transaction, previous snapshot, size limits, decompression bomb protection.
- Tests against real PostgreSQL:
  - create → list → get round-trip with a deterministic fixture, gzip and identity;
  - content and state hashes are verified; tampered compressed or decompressed bytes are rejected;
  - update increments revision and preserves previous state/hashes;
  - stale base revision → 409; stale overwrite revision → 409; exact overwrite revision → success and previous state retained;
  - missing auth → 401; another user's world → 404;
  - bad metadata, bad SHA, oversized payload, zip bomb → 400/413;
  - delete with stale expected revision → 409; correct → 204;
  - previous response has revision `current - 1` and `X-World-Is-Previous: 1`;
  - two concurrent updates: one wins, one gets 409.
- Acceptance: all API tests pass.

### Phase 3 — Client API, sync worker, account UI

- `cloudApi.ts`, `syncWorker.ts`, `syncEncoder.ts`, `authStore.ts`, `careerValidation.ts` extraction.
- Account/cloud card skeleton and Welcome **Cloud sync** entry point.
- Ensure no app-wide gate; logged-out build behaves exactly as before.
- Tests: pure encoding/header/hash parsing, sync-worker encode result, auth store transitions, component rendering for logged-in/logged-out states.
- Acceptance: local tests still pass; app starts and plays with the server stopped.

### Phase 4 — World-backed careers, queue, sync engine, migration UX

- Make `createCareer`/`replaceCareer` world-backed.
- Local metadata helpers (`localRevision`, `markWorldCloudSynced`, `getWorldRecord`, `saveWorld({ activate:false })`).
- `cloudStore` queue/debounce/coalescing, auto-sync hook in `careerStore`, upload/download/conflict resolution, previous recovery, local-world migration.
- Tests with fake-indexeddb for local metadata and a test double for failure paths; real API paths are covered by Phase 2/5:
  - `localRevision` increments on every save; `markWorldCloudSynced` does not mark a newer revision synced;
  - a save during upload leaves the record dirty, updates the base revision, and re-enqueues once;
  - ten rapid saves produce one upload (fake timers, debounce/coalescing);
  - network failure leaves metadata unchanged and status offline; next save/manual sync retries;
  - 409 stops auto-sync; force uses the latest conflict revision; stale force gets 409 and does not overwrite;
  - download of a dirty local world creates a fork and does not modify the dirty record;
  - failed validation writes nothing; previous recovery creates an unsynced fork;
  - account mismatch blocks auto-sync; unlink requires explicit action;
  - cloud delete never deletes local data.
- Acceptance: upload marks synced only when the uploaded local revision is still current; conflicts preserve dirty local data; deletion is local-safe.

### Phase 5 — End-to-end verification, docs, packaging

- Full real-world round-trip: generate an actual world (about 80 MB JSON / 7 MB gzip), register a user against the real server, upload, list, download, verify both SHA layers, validate with Zod + referential integrity, and compare state.
- Simulate device B: download into a fresh IndexedDB, open the store, advance a week locally, upload as revision 2, reload on device A.
- Verify conflict: edit both sides, confirm 409, resolve both ways, confirm no local data loss; verify force with a stale revision re-conflicts.
- Verify network loss: before upload, during upload, during download, and during previous recovery. Local data must remain unchanged and playable.
- Verify large-data limits: 64 MiB compressed, 512 MiB decompressed, zip-bomb rejection, duration/memory observations.
- Verify account switching: user A syncs, logs out, user B logs in; A's worlds are blocked from auto-sync, no accidental upload.
- Verify server-down behaviour: after assets load, local save/load/simulation work; cold start requires static hosting or Express.
- Run a PostgreSQL backup/restore drill into a separate database and verify a world hash.
- Docker Compose up, production build served by Express, and static-host/reverse-proxy notes.
- Update README and Data page copy.
- Acceptance: `npm run test`, `npm run typecheck`, `npm run build`, `npm run lint` pass; scripted/manual E2E passes.

### 6.1 Required failure, concurrency, and large-data tests

| Area | Required test |
| --- | --- |
| Network loss | Upload fails with local save intact; no dirty flag cleared. |
| Network loss | Download fails; no local record or metadata change. |
| Network loss | Previous recovery fails; no local write. |
| Timeout / 5xx | Same as network loss; next sync retries. |
| 401 | Auth state clears; local play continues. |
| Concurrent sync | Two devices upload the same base revision; one succeeds, one gets 409. |
| Concurrent sync | Force overwrite with a stale expected revision gets 409 again. |
| Concurrent sync | Delete with a stale expected revision gets 409. |
| Race | Local save lands during upload; record stays dirty and re-enqueues. |
| Large data | Full 80 MB world round-trip with both SHA layers. |
| Large data | 64 MiB compressed / 512 MiB decompressed limits; zip bomb rejected. |
| Coalescing | Burst of saves → one upload of the latest state. |
| Validation | Corrupt current snapshot → no local write; explicit previous recovery only. |
| Account | Cross-account auto-sync is blocked. |
| Backup | `pg_dump` → restore into a fresh DB → world hash matches. |

---

## 7. Backward Compatibility Assessment

- `GameState` shape, `schemaVersion`, Zod schema, export envelope, worker protocol, and simulation engine are unchanged.
- IndexedDB database version and object stores are unchanged. New fields are optional metadata on `worlds` records. Old records remain valid and load normally.
- Existing world IDs, names, seeds, and active-world pointer are preserved.
- Existing unsynced worlds are never bulk-uploaded automatically on sign-in; the user explicitly chooses "Sync local worlds".
- New worlds created/imported while signed in are world-backed and auto-synced after the first local save.
- Export/import JSON remains portable and free of cloud metadata.
- No existing UI flow is removed. Export/import, local delete, new career, load game, and editor remain.
- If the API is unreachable, cloud actions fail visibly and local flows continue.
- Rollback is safe: disabling the server leaves IndexedDB and local play intact.

---

## 8. Consistency Matrix

| Concern | PostgreSQL | API | IndexedDB metadata | Sync flow | Phase |
| --- | --- | --- | --- | --- | --- |
| Local edit counter | — | — | `localRevision` | Increment on every save; dirty check | 4 |
| Cloud head | `worlds.revision` | `X-World-Revision`, `WorldSummary.revision` | `cloudRevision` | Base revision for upload | 2/4 |
| Uploaded snapshot identity | — | — | `cloudSyncedLocalRevision` | Set only if current `localRevision` matches upload | 4 |
| Account ownership | `worlds.user_id` / session | Session cookie | `cloudUserId`, `createdByUserId` | Block cross-account auto-sync | 1/4 |
| Normal update guard | `SELECT ... FOR UPDATE` | `X-Base-Revision` | `cloudRevision` | 409 on mismatch | 2 |
| Force overwrite guard | `revision` check | `X-Overwrite-Revision` | Conflict summary revision | Re-check latest revision; 409 if changed | 2/4 |
| Delete guard | `revision` check | `X-Expected-Revision` | Cloud summary revision | 409 on mismatch | 2/4 |
| Stored bytes hash | `content_sha256` | `X-Content-SHA256` / `X-World-Content-SHA256` | — | Verify before/after transport | 2/3 |
| State bytes hash | `state_sha256` | `X-State-SHA256` / `X-World-State-SHA256` | — | Verify after decompression | 2/3 |
| Previous snapshot | `previous_state`, hashes | `?version=previous`, `X-World-Is-Previous` | Recovery fork has no cloud metadata | Explicit only, never auto-overwrite | 2/4 |
| Queue/coalescing | — | — | Dirty state is durable | Debounce 2s, max wait 10s, one in-flight | 4 |
| Cloud identity | `(user_id, id)` | `/api/worlds/:id` | Local `id` == cloud `id` | Forks get new IDs | 2/4 |
| Active career | — | — | `currentWorldId` | `createCareer`/`replaceCareer` always world-backed | 4 |
| Download activation | — | — | `active` store | `activate:false`, explicit "Open" | 4 |
| Account switch | session user | `/api/auth/me` | `cloudUserId` mismatch | Block auto-sync; explicit unlink | 1/4 |

### 8.1 Invariants

1. A local save always increments `localRevision`; marking synced never increments it.
2. `cloudSyncedLocalRevision` is set only when it equals the uploaded/downloaded `localRevision`.
3. A network, hash, or validation failure never marks a local record synced and never writes local state.
4. Force overwrite requires the exact latest cloud revision; there is no blind force.
5. A dirty local record is never overwritten by a cloud download; it gets a fork.
6. A failed cloud validation never triggers an automatic previous-snapshot write.
7. Logout, account switch, and cloud delete never delete local worlds.
8. The server stores gzip bytes and both hashes; the client verifies both on download.
9. Normal local/cloud IDs match; forks have new IDs and no cloud base.
10. Frozen surfaces remain unchanged.

---

## 9. What Is Left to the Builder

- Exact styling/copy of the cloud card, conflict dialog, and recovery dialog.
- Whether to add a small cloud indicator to the TopBar.
- Rate-limit window, per-email limit details, and cleanup cadence.
- Session cleanup scheduling (startup vs. interval).
- Exact Docker image/build optimization.
- Whether to expose a "Download previous snapshot" button in the cloud list at all times or only after a validation failure. The design requires explicit user action either way.
- Whether to add a service worker/PWA offline shell in a later phase.

---

## 10. Decisions Made in This Design (check these while reviewing)

1. **Optional accounts, no login gate.** Email + password, cookie sessions, scrypt. Local play never requires an account.
2. **Whole-world snapshots, not relational data.** Postgres stores gzip `bytea`; the server never imports `GameState`.
3. **Client is the validator.** The server verifies size, both SHA layers, ownership, and revision. The existing Zod schema validates on load/import.
4. **Debounced, coalesced, single-flight uploads.** Local saves are never uploaded one-for-one; the latest local state wins.
5. **`localRevision` is the source of truth for "is this exact snapshot synced?"** Newer local data can never be marked synced by an older upload.
6. **Revision-based conflicts, no blind overwrite.** Force overwrite and delete must present the exact latest cloud revision.
7. **Conflict downloads never overwrite a dirty local copy.** They create a deterministic local fork with a new ID.
8. **Previous-snapshot recovery is explicit and forked.** It never overwrites local data and never claims to be the current cloud head.
9. **IndexedDB stays at version 4.** Only optional record metadata is added.
10. **World-backed active careers.** `createCareer`/`replaceCareer` always have a syncable world ID.
11. **Cloud is reachable from Welcome.** A Cloud sync button goes to the Data page, including on a fresh device.
12. **Account-scoped metadata.** Cross-account auto-sync is blocked until the user explicitly unlinks.
13. **Dedicated sync worker.** JSON stringify + gzip + SHA run off the main thread; the simulation worker and its protocol are untouched.
14. **Express + `pg` + Docker Compose.** No ORM, no new frontend state-management library.
15. **Offline means no API needed after assets load.** Cold reload needs a static host or Express; a PWA shell is a later enhancement.
16. **PostgreSQL backups are operational.** `pg_dump`/`pg_restore` procedures, retention, and a restore drill are part of the deliverable.