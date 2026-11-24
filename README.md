# Global Football Database

[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.3-61dafb.svg?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646cff.svg?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-38bdf8.svg?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Zustand](https://img.shields.io/badge/Zustand-5.0-brown.svg)](https://zustand.docs.pmnd.rs/)
[![Vitest](https://img.shields.io/badge/Vitest-5.0-729b1b.svg?logo=vitest&logoColor=white)](https://vitest.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A high-performance, local-first world football simulation engine and interactive management universe that runs entirely in your browser.

Featuring **556 real-world clubs** across **6 continental confederations**, **122 competitions**, over **27,000 fictional players** (senior and U19 academy squads), multi-year career histories, and **10,400+ fixtures per season** with realistic rest schedules. The simulation executes inside non-blocking Web Workers with a 100% deterministic seeded RNG, persistent IndexedDB storage, and both autonomous AI markets and user-directed transfers.

There is zero backend, zero login, and zero configuration required for local play. Cloud sync is an optional add-on (see "Cloud Sync (Optional)" below).

---

## 🌟 Key Features

### 🌍 Global Scale (6 Confederations, 556 Clubs)
- **UEFA (Europe):** England (Premier League & Championship), Spain (La Liga & Segunda), Germany (Bundesliga & 2. Bundesliga), Italy (Serie A & Serie B), France (Ligue 1 & Ligue 2), Portugal (Primeira Liga), Netherlands (Eredivisie), Belgium (Pro League), Scotland (Premiership), Turkey (Süper Lig). Full promotion, play-offs, and relegation systems across tier-1 and tier-2 pyramids.
- **CONMEBOL (South America):** Brazil (Série A), Argentina (Primera División), Colombia (Primera A), Chile (Primera División), Uruguay (Primera División).
- **CONCACAF (North/Central America):** USA (Major League Soccer), Mexico (Liga MX), Costa Rica (Liga FPD).
- **AFC (Asia):** Saudi Arabia (Pro League), Japan (J1 League), South Korea (K League 1), Vietnam (V-League 1), Australia (A-League).
- **CAF (Africa):** Egypt (Premier League), Morocco (Botola Pro), Algeria (Ligue 1), South Africa (Premiership).
- **OFC (Oceania):** New Zealand (National League), Fiji (Premier League).

### 🏆 122 Competitions & 10,400+ Fixtures
- **Continental Club Tournaments (18 Competitions):**
  - **UEFA:** Champions League, Europa League, and Conference League using the modern 36-team Swiss/League phase format, knockout play-offs, two-legged ties, and neutral-venue finals.
  - **Other Confederations:** Multi-tier tournaments including Copa Libertadores, AFC Champions League, CONCACAF Champions Cup, and CAF Champions League.
- **Continental Youth Competitions:**
  - **UEFA Youth League:** 32-club tournament with 8 double round-robin groups followed by 2-legged knockouts and a single-leg final, fielded exclusively by U19 academy squads.
  - **OFC Youth League:** 16-club continental youth competition.
- **Domestic Cups (29 Cups):** Single-leg knockout tournaments bringing together Tier 1 and Tier 2 clubs.
- **Super Cups (6 Competitions):** Season curtain-raisers scheduled in Week 1.
- **Intelligent Calendar Engine:** 10,411 annual fixtures scheduled without date clashes, guaranteeing a minimum of 2 full rest days between matches for every club.

### 👥 27,240+ Fictional Players & Staff Ecosystem
- **Senior & U19 Squads:** Each club maintains a senior team (22–26 players) and a dedicated U19 youth academy squad.
- **Realistic Demographics & Names:** Seed-based generation adhering to real-world nationality distributions, dual nationalities, and birthplace metadata.
- **Pre-Career Histories:** Players aged 20+ and coaching staff feature generated multi-year career histories (appearances, goals, previous clubs).
- **Dynamic Active Records:** Current season statistics update in real-time as matches conclude.
- **Referees:** 60+ rated match officials with distinct strictness, foul tolerance, and card distributions.

### 🔄 Dynamic Transfer Market & Interactive Signings
- **Autonomous AI Market:** Clubs independently evaluate squad depth, financial room, wage caps, and position needs to buy, sell, loan, release players, or poach managers.
- **Interactive Direct Transfers:** Dedicated transfer modal on player and staff profile pages allowing users to initiate club-to-club moves.
- **Strict Compliance:** Enforces senior squad roster limits (22–26 players), wage budgets, and transfer window regulations (mid-season weeks 18–21 and off-season).

### ⚡ Simulation Engine & Web Workers
- **Non-Blocking Architecture:** Match generation and calendar progression execute in a background Web Worker, maintaining smooth 60 FPS UI performance.
- **Deterministic Rng:** Given the same initial seed, simulation runs are 100% reproducible.
- **Multi-Week Batch Simulation:** Fast-forward by 1 week, 3 weeks, 5 weeks, or custom durations with live progress telemetry.
- **Structured Season Lifecycle:** 34-week league calendar followed by an 8-week off-season (retirements, contract rollovers, youth academy promotions, managerial adjustments, and league promotions/relegations).

### 💾 Local-First Persistence & World Management
- **IndexedDB Storage:** All world data is stored locally in the browser under database `gfd`.
- **World Management:** Create multiple independent worlds, switch between active saves, or start fresh with custom seeds.
- **JSON Backup & Import:** Full export/import system powered by strict Zod schema validation and referential-integrity verification.
- **Autosave & Recovery:** Automated snapshotting after each simulation step with fallback restoration in case of corrupted sessions.

---

## 🛠 Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | [React 19](https://react.dev/) + [React Router DOM v7](https://reactrouter.com/) |
| **Language** | [TypeScript 6.0](https://www.typescriptlang.org/) |
| **Build & Bundler** | [Vite 8.3](https://vitejs.dev/) |
| **Styling** | [Tailwind CSS v4](https://tailwindcss.com/) + Custom Design System |
| **State Management** | [Zustand v5](https://zustand.docs.pmnd.rs/) |
| **Persistence** | [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) via [idb v8](https://github.com/jakearchibald/idb) |
| **Validation** | [Zod v4](https://zod.dev/) |
| **Icons & Typography** | [Lucide React](https://lucide.dev/) + [Inter Variable Font](https://fontsource.org/fonts/inter) |
| **Testing** | [Vitest v5](https://vitest.dev/), [Testing Library](https://testing-library.com/), [jsdom](https://github.com/jsdom/jsdom) |
| **Linting & A11y** | [ESLint 10](https://eslint.org/) + `eslint-plugin-jsx-a11y` |

---

## 🚀 Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) (version 20+ recommended)
- [npm](https://www.npmjs.com/) (or pnpm / yarn)

### Installation
```bash
# Clone the repository
git clone https://github.com/leminh249/Global-Football-Database.git

# Navigate to project directory
cd Global-Football-Database

# Install dependencies
npm install

# Start local development server
npm run dev
```

Visit `http://localhost:5173` in your browser. Click **New Game**, choose a world name and optional seed, and begin simulating!

---

## 📜 Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Vite development server with Hot Module Replacement (HMR). |
| `npm run build` | Runs TypeScript type checking (`tsc -b`) and produces optimized production assets in `dist/`. |
| `npm run preview` | Serves the production build locally for testing. |
| `npm run typecheck` | Validates TypeScript types across the entire project without emitting build files. |
| `npm run test` | Executes the client test suite with Vitest. No database required. |
| `npm run test:watch` | Starts Vitest in interactive watch mode for rapid test-driven development. |
| `npm run test:server` | Runs server tests against a real PostgreSQL database via `TEST_DATABASE_URL`. |
| `npm run test:e2e` | Real large-data HTTP + PostgreSQL sync drill (`scripts/cloud-e2e.mjs`); needs a running server. |
| `npm run dev:server` | Runs the Express API with watch (`node --env-file-if-exists=.env --watch`). |
| `npm run start:server` | Runs the Express API once; also serves `dist/` when it exists. |
| `npm run db:up` / `npm run db:down` | Starts / stops the Docker Compose PostgreSQL service (host port 5433). |
| `npm run lint` | Analyzes code quality and accessibility standards via ESLint. |
| `npm run desktop:dev` | Opens the Tauri desktop window against the Vite dev server. |
| `npm run desktop:build` | Builds the Windows portable EXE and NSIS installer. |

---

## 📦 Desktop, Android & Docker

### Windows desktop

```bash
npm run desktop:dev      # development window
npm run desktop:build    # portable EXE + NSIS installer
```

Outputs:

- `src-tauri/target/release/global-football-database.exe`
- `src-tauri/target/release/bundle/nsis/*-setup.exe`

The executable is unsigned, so Windows SmartScreen may warn on first launch.

### Android

```bash
npm run build
npx cap add android
npx capacitor-assets generate --android
npx cap sync android
cd android
./gradlew assembleDebug        # Windows PowerShell: .\gradlew.bat assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`.

The `android/` folder is generated and gitignored; delete it to regenerate from
`capacitor.config.ts`. The APK is debug-signed for sideloading, not Play Store
ready.

### Docker

```bash
docker compose up --build -d
```

Open `http://localhost:8080`; stop with `docker compose down`.

The release workflow also publishes a private image:

```bash
echo $GH_TOKEN | docker login ghcr.io -u leminh249 --password-stdin
docker pull ghcr.io/leminh249/global-football-database:latest
docker run --rm -p 8080:80 ghcr.io/leminh249/global-football-database:latest
```

The token needs the `read:packages` scope.

### Releases

Pushing a `v*` tag builds and publishes:

- `GlobalFootballDatabase-<version>-windows-x64-setup.exe`
- `GlobalFootballDatabase-<version>-windows-x64-portable.exe`
- `GlobalFootballDatabase-<version>-android-debug.apk`

and the GHCR image. The repository is private, so releases and the image are
visible only to users with access.

---

## 📂 Project Architecture

```
global-football-database/
├── public/
│   └── assets/            # Club crests, competition logos, and static graphics
├── src/
│   ├── app/               # Application shell, router, sidebar, and TopBar controls
│   ├── components/        # Reusable UI primitives (Modals, Tables, Tabs, Ratings, Badges)
│   ├── data/              # Seed JSON datasets (556 clubs, 122 competitions, countries, name pools)
│   ├── domain/            # Core TypeScript models, Zod validation schemas, selectors, and ratings
│   ├── features/          # Feature views:
│   │   ├── clubs/         # Club detail, senior squad, U19 academy, staff, honors
│   │   ├── competitions/  # League tables, continental Swiss phases, tournament brackets
│   │   ├── dashboard/     # Season overview, league standings, top scorers
│   │   ├── data/          # Backup export/import, storage quotas, world reset
│   │   ├── matches/       # Match Centre, minute-by-minute timeline, statistics, fixtures
│   │   ├── players/       # Player profiles, attributes, career history, suspensions
│   │   ├── referees/      # Match official profiles and statistics
│   │   ├── search/        # Global search across clubs, players, staff, and tournaments
│   │   ├── staff/         # Coach & assistant profiles and career trajectories
│   │   ├── transfers/     # AI transfer activity feed & interactive transfer modal
│   │   └── welcome/       # Main menu, World Manager, new world generation
│   ├── lib/               # Web Worker client, IndexedDB adapter, asset resolvers, export/import utilities
│   ├── sim/               # Deterministic world generator, match engine, calendar scheduling, AI markets
│   ├── store/             # Zustand persistent store and save states
│   └── test/              # Integration tests, performance benchmarks, and test fixtures
└── vite.config.ts         # Vite bundler configuration
```

---

## 🎮 How to Play

1. **Create or Load a World:**
   - Launch the game and click **New Game** on the Welcome screen. Enter a world name (and optional numeric seed).
   - Alternatively, load an existing world or import a previously exported `.json` career file on the **Data** page.
2. **Explore the Football Universe:**
   - Browse clubs, competitions, players, and coaching staff using the sidebar or the **Global Search** (`/search`).
   - Switch between **Senior Squad** and **U19 Academy** tabs on any club profile.
3. **Simulate Fixtures:**
   - Click **Simulate week** in the top navigation bar to advance 1 week.
   - Or enter a number (e.g., 3 or 5 weeks) and click **Simulate X weeks** for high-speed multi-week progression.
4. **Manage Transfers:**
   - Monitor AI transfers on the **Transfers** page during mid-season transfer windows (weeks 18–21) and the off-season.
   - Use the **Direct Transfer** modal on any player or staff profile to negotiate and move players between clubs under strict squad and wage compliance.
5. **Continental & Off-Season Progression:**
   - Watch clubs battle through domestic cups, continental group stages, and knockout brackets.
   - After Week 34, navigate through the 8-week structured off-season covering contracts, retirements, academy promotions, and promotions/relegations.
   - Click **Start Next Season** to archive the completed year into history and roll into the new campaign.

---

## 🔒 Data Privacy & Offline Execution

- **Zero Telemetry / No Tracking:** Local play sends nothing anywhere. No user data, save files, or gameplay statistics leave your device unless you explicitly enable optional cloud sync; then only the world snapshots you choose to sync are sent to the cloud server you configure.
- **Offline First:** Once the app assets have loaded, every local feature works without an internet connection and without `/api`. A cold reload still needs a static host or the Express app; no service worker / PWA shell is included (see "Offline definition" below).
- **Portability:** Export your career as a standard JSON file at any time to back it up or transfer it between devices.

---

## ☁️ Cloud Sync (Optional)

Cloud sync moves compressed world snapshots between devices. It is opt-in and lives only in **Data → Cloud sync**: local worlds, the simulator, and export/import work with no account and no server. The server is a snapshot store, not a game authority: it stores gzip bytes and two hashes, never interprets `GameState`, and never deletes or overwrites local saves. Uploads are debounced 2 s (max wait 10 s), one in-flight upload per world, latest local state wins; conflicts and failed validations are surfaced for explicit resolution, never applied automatically.

### Local development

```bash
npm ci --legacy-peer-deps      # this repo's ESLint peer deps require --legacy-peer-deps
npm run db:up                  # Docker Postgres: host 5433 -> container 5432; creates gfd and gfd_test
cp .env.example .env           # edit if needed; DATABASE_URL is required by the server
npm run dev:server             # Express API at http://localhost:3001 (terminal 1)
npm run dev                    # Vite UI at http://localhost:5173 (terminal 2)
```

`npm run build && npm run start:server` serves the built UI and API together on port 3001; **that is the supported way to exercise the cloud UI locally** because the Vite dev server does not proxy `/api` (the client calls `/api` on its own origin). Keep both ends same-origin.

Tests (PowerShell shown; on POSIX prefix the server command with `TEST_DATABASE_URL=...`):

```powershell
npm run test                                                                     # client: no DB
$env:TEST_DATABASE_URL='postgres://gfd:gfd@localhost:5433/gfd_test'; npm run test:server
npm run typecheck
npm run lint
npm run build
$env:E2E_BASE_URL='http://localhost:3001'; npm run test:e2e                      # real stack, no mocks
```

`test:server` fails loudly when `TEST_DATABASE_URL` is missing. `test:e2e` registers a throwaway account, uploads an ~80 MiB JSON world gzipped under 64 MiB, verifies both hashes, exercises revision conflicts, then deletes its world.

### Production

- `npm run build` produces `dist/`. `npm run start:server` serves it statically (with an SPA fallback for non-`/api` GETs) from Express on `PORT` (default 3001).
- Or serve `dist/` from any static host and reverse-proxy `/api` to Express **on the same origin**. Same-origin keeps the `gfd_session` cookie working and avoids CORS; CORS is intentionally not enabled.
- Terminate TLS/HSTS at the reverse proxy and set `COOKIE_SECURE=true` so the session cookie carries `Secure`.
- `TRUST_PROXY` tells Express which proxies may set `X-Forwarded-*`: `false` (default) trusts none; a **number** is a hop count (e.g. `1`); a **string** is a list of trusted IPs/CIDRs (e.g. `10.0.0.5, 172.16.0.0/12`). `true` trusts every proxy and is only for controlled local use. Set it correctly or secure cookies and IP rate limits will misbehave behind a proxy.
- Use a dedicated PostgreSQL role (not a superuser); set `DATABASE_SSL=true` for managed databases. Secrets live in `.env`, which is git-ignored.

### Offline definition

"Offline" means the app assets are already available (loaded in the tab, cached by a static host, or served locally) and **every local feature works with `/api` unreachable**: create/simulate/switch worlds, export/import, and autosave to IndexedDB. Sync status becomes `offline` and retries on the next local save or **Sync now**. A cold reload requires a static host or the Express app: there is **no service worker / PWA shell** in this phase.

### Limits

| Limit | Value |
| --- | --- |
| Compressed world upload (`MAX_WORLD_BYTES`) | 64 MiB (67,108,864 bytes) |
| Decompressed state (`MAX_STATE_BYTES`) | 512 MiB (536,870,912 bytes), enforced during decompression |
| World id | `^[A-Za-z0-9:_-]{1,100}$` |
| Name / seed | ≤ 200 chars each |
| Season year / current week / club count | 1900–3000 / 1–40 / 0–5000 |
| Password / email | 8–200 chars / ≤ 254 chars |
| Auth rate limit | 20 requests per 10 minutes per IP and per email (`AUTH_RATE_MAX`, `AUTH_RATE_WINDOW_MS`) |

Revisions are server-generated and increment on every successful write. Each row keeps one previous snapshot, available via `GET /api/worlds/:id?version=previous`; updates require `X-Base-Revision` or `X-Overwrite-Revision`, and deletes require `X-Expected-Revision`. A stale guard returns 409 with the current world summary.

### Security

- Passwords use Node `crypto.scrypt` with a fresh 16-byte salt and N=16384, r=8, p=1 (64-byte key), verified with `timingSafeEqual`; login runs a dummy scrypt for unknown emails to equalize timing.
- Sessions last 30 days (`SESSION_DAYS`). Only the SHA-256 hash of the 32-byte token is stored. Cookie `gfd_session` is `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` only when `COOKIE_SECURE=true`.
- No CORS and same-origin-only API calls with `credentials: 'same-origin'`. All SQL is parameterized and every world query filters by the session `user_id`; ownership is never taken from the client.
- Two integrity layers: `content_sha256` is SHA-256 of the exact gzip bytes stored/sent; `state_sha256` is SHA-256 of the uncompressed UTF-8 JSON. Both are checked on upload and download; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer` are set on responses.
- A validation failure on download changes nothing locally; recovery must be requested explicitly.

### Backup and restore

The Docker volume `gfd_pgdata` is storage, **not a backup**. Back up with PostgreSQL custom format, keep copies off-host and encrypted at rest with access control, and take a fresh dump before every schema migration. Suggested retention: **7 daily, 4 weekly, 3 monthly**.

```bash
# Backup (from a machine with pg_dump, or through the compose db service)
docker compose exec -T db pg_dump -U gfd -d gfd -Fc --file=/tmp/gfd.dump
docker compose cp db:/tmp/gfd.dump ./gfd.dump

# Restore into a SEPARATE verification database (never overwrite production blindly)
docker compose exec -T db createdb -U gfd gfd_restore
docker compose cp ./gfd.dump db:/tmp/gfd.dump
docker compose exec -T db pg_restore -U gfd -d gfd_restore --no-owner /tmp/gfd.dump
docker compose exec -T db psql -U gfd -d gfd_restore -c "select count(*) from users; select count(*) from worlds;"
# For a real production restore: pg_restore --clean --if-exists --no-owner --dbname "$TARGET_URL" dump
```

Verify a world in the restored DB: `state` holds the gzip bytes, so `encode(sha256(state),'hex')` must equal `content_sha256`, while the SHA-256 of the gunzipped bytes must equal `state_sha256`. Point a server at the restored database (`DATABASE_URL=.../gfd_restore`) and download the world via `GET /api/worlds/:id`; the `X-World-Content-SHA256` and `X-World-State-SHA256` headers should match. Clean up with `docker compose exec -T db dropdb -U gfd gfd_restore` and delete the local dump.

> Drill run 2026-11-24 against this stack: counts matched (2 users, 1 retained world); the gzip-byte hash and uncompressed-state hash both matched source and response headers; restore DB and dump were removed afterward.

### Rollback

To disable cloud sync, stop the server (or block `/api` at the proxy) and keep using the app. IndexedDB database `gfd` (version 4) and its local worlds are untouched: there is no login gate, cloud deletion never removes local data, and no failed validation overwrites a local save. To roll back cloud data itself, restore a backup into a new database and repoint the server.

### Manual browser E2E checklist (operator checklist)

These steps require a real browser harness and were **not executed by this implementation** (no browser harness was available). The automated real-stack equivalent is `npm run test:e2e`; run these before release with two browser profiles:

1. Real 80 MB world upload from the Data page; worker prepares it, UI stays responsive; download on a second profile; both hashes verified.
2. Advance one week after download, upload revision 2, open on the first profile.
3. Edit both profiles → 409; resolve with both actions; confirm no local data loss.
4. Force overwrite with a stale revision → 409 again.
5. Stop the server mid-upload and mid-download → local save intact; restart and retry.
6. Sign out and sign in as another account → previous worlds show blocked, no upload.
7. Corrupt a stored cloud snapshot in the test DB → download fails validation, nothing local changes, previous recovery creates a fork.

---

## ⚖️ Disclaimer & Licenses

- All players, managers, staff, and referees simulated in this project are **fictional** entities generated deterministically from algorithmic seeds. Any resemblance to real persons is purely coincidental.
- Real-world club names, competition designations, and trademarks are utilized exclusively for educational, non-commercial descriptive purposes. All intellectual property rights belong to their respective owners.
- Code is open source and available under the [MIT License](LICENSE).
