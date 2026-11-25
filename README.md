# Global Football Database

[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.3-61dafb.svg?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646cff.svg?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-38bdf8.svg?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Zustand](https://img.shields.io/badge/Zustand-5.0-brown.svg)](https://zustand.docs.pmnd.rs/)
[![Vitest](https://img.shields.io/badge/Vitest-5.0-729b1b.svg?logo=vitest&logoColor=white)](https://vitest.dev/)

Global Football Database is a local-first football simulation and management game that runs in your browser. It generates a world from bundled seed data, simulates matches in a Web Worker, and saves every world to IndexedDB. Local play needs no account, no server, and no network connection after assets load. Cloud sync between devices is an optional, opt-in add-on.

## Contents

- [Project at a glance](#project-at-a-glance)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Get started](#get-started)
- [Play the game](#play-the-game)
- [Project structure](#project-structure)
- [Optional cloud sync](#optional-cloud-sync)
- [Privacy](#privacy)
- [Desktop, Android, and Docker](#desktop-android-and-docker)
- [Disclaimer and license](#disclaimer-and-license)

## Project at a glance

The numbers below come from the seed files in `src/data/seed/`. They replace the earlier, outdated counts in this README.

| Area | Detail |
| --- | --- |
| Countries | 211, each with league data and a national team |
| Competitions | 585 domestic and continental entries |
| Clubs | 2,631 records across 237 seed files |
| Season shape | 34 league weeks plus an 8-week off-season |
| International breaks | Weeks 4, 8, 14, and 25 |
| Mid-season transfer window | Weeks 18 to 21 |
| Simulation | Seeded, reproducible, runs in a Web Worker |
| Local storage | IndexedDB database `gfd` in your browser |
| Cloud sync | Opt-in snapshot sync through an Express API and PostgreSQL |

## Features

### Worldwide coverage

The seed data spans six confederations: UEFA, CONMEBOL, CONCACAF, AFC, CAF, and OFC. Each country has domestic leagues, cups, and national team data. Top-flight and second-tier pyramids include promotion, play-offs, and relegation.

### Competitions and calendar

Domestic leagues run alongside national cups, super cups, and continental tournaments. Continental club events use a 36-team league phase with eight matches, play-offs, two-legged ties, and neutral-venue finals. The calendar engine schedules fixtures without date clashes and keeps at least two rest days between matches for every club.

Youth competitions field academy squads, including a 32-club UEFA Youth League with groups, two-legged knockouts, and a single-leg final.

### Players and staff

Every club has a senior squad and a U19 academy squad. Generation follows nationality distributions, dual nationalities, and birthplace metadata. Players aged 20 and older and coaching staff start with multi-year career histories. Current-season statistics update as matches finish. A pool of rated referees brings distinct strictness and card tendencies to each match.

### Transfers

Clubs evaluate squad depth, finances, wage caps, and positional needs. They buy, sell, loan, release, and poach managers on their own. You can also open the direct transfer modal on a player or staff profile and move them between clubs, within squad limits, wage budgets, and window rules.

### Simulation and determinism

The same seed always produces the same world and the same match results. Match generation and calendar progression run in a Web Worker, so the interface stays responsive. You can advance one week, a batch of three or five weeks, or a custom span with progress updates.

After week 34, the off-season handles contracts, retirements, academy promotions, staff changes, and league movement. You then archive the season into history and start the next campaign.

### Saves and portability

Create multiple independent worlds, switch between them, or start fresh with a new seed. Each simulation step autosaves to IndexedDB. You can export a world as JSON and import it later. Import validates the file with Zod and checks referential integrity before replacing anything.

### National teams and world editor

The national team section covers senior and U20 squads, rankings, and international fixtures. The world editor at `/editor` lets you adjust world data before or during a career.

## How it works

```text
src/data/seed/*.json          bundled clubs, competitions, countries, names
        |
        v
seeded generator              deterministic world, players, staff, calendars
        |
        v
Zustand store                 active world, UI state, actions
        |
        +--> Web Worker       match engines, week batches, transfer AI
        |          |
        |          v
        +--> IndexedDB        autosaved world snapshots (database gfd)
                   |
                   v  (opt-in only)
           cloud worker       gzip snapshot + SHA-256 hashes
                   |
                   v
           Express /api       PostgreSQL snapshot store
```

The app loads seed files as ordinary JSON with `import.meta.glob`. No game data comes from a live API at runtime. Maintenance scripts fetch club crests and competition logos from Wikipedia and Wikimedia Commons, and the resulting files live in `public/assets/`.

World generation uses a seeded random number generator. Given the same seed, the generator produces the same clubs, people, and fixtures. The store holds the active world and exposes actions to the interface. Heavy work goes to a Web Worker through `src/lib/simulationClient.ts`, which keeps long batches off the main thread.

Every world lives in IndexedDB. Autosave runs after each simulation step, so a reload restores the active world. Export and import use strict schemas, and a failed validation leaves the current world untouched.

Cloud sync is separate. When you enable it, a worker compresses the world, computes two SHA-256 hashes, and uploads the bytes. The server stores bytes and hashes without reading or interpreting game state. Downloads verify both hashes before anything changes locally.

## Tech stack

| Layer | Technology |
| --- | --- |
| Framework | React 19 with React Router 7 |
| Language | TypeScript 6.0 |
| Build tool | Vite 8.3 |
| Styling | Tailwind CSS 4 with a custom design system |
| State | Zustand 5 |
| Local storage | IndexedDB through idb 8 |
| Validation | Zod 4 |
| Icons and font | lucide-react and Inter Variable |
| Tests | Vitest 5, Testing Library, jsdom, fake-indexeddb |
| Linting and a11y | ESLint 10 with eslint-plugin-jsx-a11y |
| Optional server | Express 5, PostgreSQL 16, node-postgres |
| Packaging | Tauri 2, Capacitor 8, Docker |

## Get started

### Prerequisites

Install Node.js 24, the version used by CI and the Docker image. Project dependencies include an `.npmrc` with `legacy-peer-deps=true`, so use `npm ci` rather than plain `npm install`.

### Run the app

```bash
git clone https://github.com/leminh249/Global-Football-Database.git
cd Global-Football-Database
npm ci
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api` to port 3001, so the same setup supports local cloud sync when the Express server runs.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite with hot module replacement |
| `npm run build` | Type-check and write production files to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Check client and server TypeScript without emitting files |
| `npm run lint` | Run ESLint and accessibility checks |
| `npm test` | Run the client test suite, no database needed |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:server` | Run server tests against `TEST_DATABASE_URL` |
| `npm run test:e2e` | Run the real-stack cloud sync drill against a running server |
| `npm run db:up` | Start the Docker Postgres service on host port 5433 |
| `npm run db:down` | Stop that service |
| `npm run dev:server` | Start the Express API with watch and `.env` loaded |
| `npm run start:server` | Start the Express API, which also serves `dist/` |
| `npm run desktop:dev` | Open the Tauri development window |
| `npm run desktop:build` | Build the Windows portable EXE and NSIS installer |

## Play the game

1. Open the welcome screen and click **New Game**. Enter a world name and an optional numeric seed, or load an existing world from the **Data** page.
2. Browse clubs, competitions, players, staff, referees, and national teams through the sidebar or **Global Search** at `/search`.
3. Open any club and switch between the **Senior Squad** and **U19 Academy** tabs.
4. Click **Simulate week** in the top bar, or enter a week count and run a batch.
5. Watch AI deals on the **Transfers** page during weeks 18 to 21 and the off-season. Use the direct transfer modal on a profile to arrange your own move.
6. Follow domestic cups and continental brackets. After week 34, work through the 8-week off-season and click **Start Next Season** to archive the year.
7. Export your world from the **Data** page whenever you want a backup.

## Project structure

```text
global-football-database/
├── public/assets/          crests, logos, static graphics
├── src/
│   ├── app/                router and application shell
│   ├── components/         reusable UI primitives
│   ├── data/               bundled seed JSON and loaders
│   ├── domain/             models, schemas, ratings, selectors, constants
│   ├── features/           route views, including editor and nationalTeams
│   ├── lib/                worker client, IndexedDB, cloud API, import/export
│   ├── sim/                generator, match engine, schedule, transfers, RNG
│   ├── store/              Zustand stores for career, auth, and cloud state
│   ├── styles/             global styles and design tokens
│   └── test/               integration, soak, and golden tests
├── server/src/             Express API, auth, worlds, database, config
├── server/migrations/      PostgreSQL schema
├── scripts/                seed generators, logo fetchers, cloud E2E drill
├── docker/                 test database initializer
├── .github/workflows/      tagged release pipeline
├── docker-compose.yml      prebuilt web image on port 8080
└── compose.yaml            local app plus Postgres on port 3001
```

## Optional cloud sync

Cloud sync moves compressed world snapshots between devices. You opt in from **Data** to **Cloud sync**. Local worlds, the simulator, and export or import work with no account and no server. The server is a snapshot store, not a game authority: it stores gzip bytes and two hashes, never interprets game state, and never deletes local saves.

The app debounces uploads 2s with a 10s maximum wait and runs one upload per world at a time. The newest local state wins. Conflicts and failed validation surface for you to resolve; the app never applies them silently.

### Local development

```bash
npm ci
npm run db:up
cp .env.example .env
npm run dev:server
```

Run `npm run dev` in a second terminal. The dev server proxies `/api` to port 3001.

Server tests need a real database. On PowerShell, set the variable in the same shell before running the suite:

```powershell
$env:TEST_DATABASE_URL='postgres://gfd:gfd@localhost:5433/gfd_test'
npm run test:server
```

The E2E drill needs a running server and uses its own variables:

```powershell
$env:E2E_BASE_URL='http://localhost:3001'
npm run test:e2e
```

`npm run test:server` fails when `TEST_DATABASE_URL` is missing. `npm run test:e2e` registers a throwaway account, uploads a large world gzipped below the size limit, checks both hashes, exercises revision conflicts, then deletes its world.

### Configuration

Copy `.env.example` to `.env` and fill in your own values. `.env` is git-ignored. Never commit credentials or tokens.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required by the server. Use a dedicated, non-superuser role in production. |
| `TEST_DATABASE_URL` | Required by `npm run test:server`. |
| `PORT` | API port, defaults to 3001. |
| `COOKIE_SECURE` | Set to `true` behind HTTPS so the session cookie carries `Secure`. |
| `DATABASE_SSL` | Set to `true` for managed databases that require TLS. |
| `TRUST_PROXY` | `false` trusts no proxies, a number sets hop count, a string lists trusted IPs or CIDRs. |
| `SESSION_DAYS` | Session lifetime, defaults to 30 days. |
| `MAX_WORLD_BYTES` | Compressed upload limit, defaults to 64 MB. |
| `MAX_STATE_BYTES` | Decompressed state limit, defaults to 512 MB. |
| `AUTH_RATE_WINDOW_MS` | Auth rate window, defaults to 600000 ms. |
| `AUTH_RATE_MAX` | Auth requests per window, defaults to 20. |

Local defaults for these variables live in `.env.example`. Change them for any shared or production deployment.

### Production

`npm run build` writes `dist/`. `npm run start:server` serves it with an SPA fallback for non-`/api` GET requests on `PORT`, or you can serve `dist/` from a static host and proxy `/api` to Express on the same origin. Keep both ends same-origin: the `gfd_session` cookie then works without CORS, which the server intentionally does not enable.

Terminate TLS at the reverse proxy, set `COOKIE_SECURE=true`, and set `TRUST_PROXY` to match your proxy chain. Wrong proxy settings break secure cookies and IP rate limits. Set `DATABASE_SSL=true` when the database provider requires it.

The server caps compressed uploads at 64 MB and decompressed state at 512 MB. A world id must match `^[A-Za-z0-9:_-]{1,100}$`. Revisions increment on every write. Updates require `X-Base-Revision` or `X-Overwrite-Revision`, deletes require `X-Expected-Revision`, and stale requests return 409 with the current world summary. Each row keeps one previous snapshot at `GET /api/worlds/:id?version=previous`.

### Security

Passwords use Node `crypto.scrypt` with a fresh 16-byte salt, and the server verifies them with `timingSafeEqual`. Login runs a dummy scrypt for unknown emails to even out timing. Sessions last 30 days by default, and the server stores only the SHA-256 hash of the 32-byte token. The `gfd_session` cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` when `COOKIE_SECURE=true`.

The server parameterizes all SQL and filters every world query by the session user id. Ownership never comes from the client. Responses set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.

Two hashes protect snapshots: `content_sha256` covers the exact gzip bytes, and `state_sha256` covers the uncompressed JSON. The server checks both on upload and download. A validation failure on download changes nothing locally, and you must request recovery explicitly.

### Backup and restore

The Docker volume `gfd_pgdata` is storage, not a backup. Take a dump before each schema migration, keep copies encrypted off-host, and restrict access. A practical retention plan is 7 daily, 4 weekly, and 3 monthly dumps.

```bash
docker compose -f compose.yaml exec -T db pg_dump -U gfd -d gfd -Fc --file=/tmp/gfd.dump
docker compose -f compose.yaml cp db:/tmp/gfd.dump ./gfd.dump
```

Restore into a separate database and verify it before touching production:

```bash
docker compose -f compose.yaml exec -T db createdb -U gfd gfd_restore
docker compose -f compose.yaml cp ./gfd.dump db:/tmp/gfd.dump
docker compose -f compose.yaml exec -T db pg_restore -U gfd -d gfd_restore --no-owner /tmp/gfd.dump
```

For the restored world, `encode(sha256(state),'hex')` must equal `content_sha256`, and the hash of the gunzipped bytes must equal `state_sha256`. Point a server at the restored database and download the world through the API to confirm the response headers. Drop the verification database and delete the dump afterward.

### Rollback

To disable cloud sync, stop the server or block `/api` at the proxy. IndexedDB database `gfd` and its local worlds stay untouched. Cloud deletion never removes local data, and a failed validation never overwrites a local save. To roll back cloud data, restore a backup into a new database and repoint the server.

## Privacy

Local play sends nothing anywhere. No save, account, or gameplay statistic leaves your device unless you enable cloud sync, and then only the snapshots you choose to sync reach the server you configure.

Offline means app assets are already available, either loaded in the tab, cached by a host, or served locally. Every local feature works with `/api` unreachable: create, simulate, switch worlds, export, import, and autosave. Sync status becomes `offline` and retries on the next local save or **Sync now**. A cold reload needs a static host or the Express app because there is no service worker shell in this phase.

## Desktop, Android, and Docker

### Windows desktop

```bash
npm run desktop:dev
npm run desktop:build
```

Outputs land in `src-tauri/target/release/`, including `global-football-database.exe` and the NSIS installer under `bundle/nsis/`. The executable is unsigned, so Windows SmartScreen warns on first launch.

### Android

```bash
npm run build
npx cap add android
npx capacitor-assets generate --android
npx cap sync android
```

On Windows, build with `.\gradlew.bat assembleDebug` inside `android/`. On other platforms, use `./gradlew assembleDebug`. The debug APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. Capacitor generates the `android/` folder and git ignores it; delete it to regenerate from `capacitor.config.ts`. The APK is debug-signed for sideloading, not for store release.

### Docker

Two compose files serve different purposes. `compose.yaml` builds the app and starts Postgres on host port 3001 for local development and tests. `docker-compose.yml` runs the published GHCR image on port 8080.

```bash
docker compose up --build -d
```

Open `http://localhost:8080` for the image setup, or `http://localhost:3001` for the development stack. Stop the active stack with `docker compose down`.

The release workflow publishes the image to a private GitHub Container Registry package. Pull it by signing in with your own token that has `read:packages` scope, then follow the registry prompt. Do not paste tokens into shell history or tracked files.

### Releases

Pushing a `v*` tag runs the pipeline in `.github/workflows/release.yml`. It verifies the build and tests, then publishes a Windows installer, a Windows portable executable, an Android debug APK, and the container image. The repository is private, so releases and the image are visible only to accounts with access.

## Disclaimer and license

Every player, manager, staff member, and referee is fictional and generated from deterministic seeds. Any resemblance to a real person is coincidental.

This project uses real club names, competition names, and marks for educational, non-commercial description. Rights belong to their respective owners. The repository does not currently include a license file, so confirm usage terms with the maintainer before redistributing the code.
