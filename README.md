# Global Football Database

A local-first men's football simulation that runs entirely in the browser. Ten European domestic competitions use real clubs, competition names, and locally stored logos; every player, coach, assistant, and referee is fictional. A 34-week season runs alongside a 36-team Champions League and Europa League, followed by an eight-week off-season, promotion and relegation, and a fully browsable history. Careers are saved to IndexedDB and move between browsers as JSON exports. There is no backend, login, or environment configuration.

## Features

- **198 clubs in 10 domestic competitions** across England, Spain, Italy, Germany, and France, split into five tier-1 and five tier-2 leagues.
- **5,148 fictional players, 396 staff members, and 60 referees** generated from a seed. Each club starts with 26 players and keeps a 22–26 player squad through rollover.
- **36-team UCL and UEL fields** drawn from the five tier-1 leagues, with disjoint entrants, an eight-match league phase, and knockout rounds. Ties have no away-goals rule; level ties go to extra time and penalties.
- **34-week calendar** with mid-season transfer windows in weeks 18–21 and an eight-step off-season.
- **Three up and three down** per league pair: two automatic promotions, one promotion play-off winner from 3rd–6th, and three relegations. Tier 2 is the lowest simulated tier and has no relegation.
- **AI-only transfers and staff market.** Clubs buy, sell, release, and replace players; the user does not sign players.
- **Match centre** with a minute-by-minute timeline, goals, cards, injuries, substitutions, referee, coaches, starting XI, bench, and statistics. There is no 2D pitch.
- **Full history.** Old seasons, tables, honours, and complete match timelines remain browsable after rollover.
- **Transfers browser and global search** across clubs, players, staff, referees, and competitions.
- **Export/import and storage controls** on the Data page, including import preview, validation, and a danger zone.
- **Dark, English-only, responsive UI** with keyboard focus styles and accessibility linting.

## Fictional content and data sources

All players, coaches, assistants, and referees are fictional. Real club and competition identities are used to describe the simulated world and remain the property of their owners; this project is non-commercial.

Club and competition logos are stored locally under `public/assets/`. Their source URLs are recorded in `src/data/assets-manifest.json`. When a logo is missing or fails to load, the UI shows an initials badge instead of inventing a crest. National flags are loaded from [flagcdn.com](https://flagcdn.com/).

## Quick start

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`. The app starts with no career; create one with a seed or import a previous export on the Data page.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server. |
| `npm run build` | Type-check with `tsc -b` and build static assets into `dist/`. |
| `npm run preview` | Preview the production build locally. |
| `npm run lint` | Run ESLint, including `eslint-plugin-jsx-a11y` recommended rules. |
| `npm run test` | Run the complete Vitest suite once. |
| `npm run test:watch` | Run Vitest in watch mode. |
| `npm run typecheck` | Type-check the project without emitting files. |

## How to play

1. Create a career from a seed (the same seed always produces the same world) or import an exported JSON career.
2. Use **Simulate week** in the top bar. Tables, results, player statistics, and match timelines update together.
3. During weeks 18–21 the top bar shows a transfer-window badge; completed AI moves appear on the Transfers page.
4. After week 34, advance through the eight off-season weeks. Contracts, retirements, youth intake, development, and the AI market resolve during this period.
5. Press **Start next season** to roll over. The previous season stays intact and its matches remain browsable.
6. Use the Data page to export a backup, import a career, start a new world, request persistent storage, or delete the local database.

The user never buys or sells players; all transfer activity is AI-driven.

## Data and save model

- **IndexedDB database `gfd`** stores the current career, the previous save as a backup, and app/schema metadata.
- The store autosaves after every simulation step. If the latest record cannot be read, loading falls back to the previous save and flags the restoration.
- **Export envelope fields:** `schemaVersion`, `appVersion`, `exportedAt`, `seed`, and the complete `career` state.
- **Import validation:** Zod schema validation, version checks, and referential-integrity checks run before a preview is shown. Nothing replaces the current career until the preview is confirmed.
- A freshly generated 2025/26 world exports at roughly **7 MB**. The file grows as match timelines accumulate; a full season is commonly in the **15–30 MB** range, and the Data page warns above 50 MB.
- Careers are per-browser. Export regularly if you want a portable backup.

## Architecture map

| Path | Responsibility |
| --- | --- |
| `src/domain` | Core types, Zod schemas, integrity rules, selectors, ratings, formatting, constants. |
| `src/data` | Seed JSON for countries, competitions, clubs, and name pools, plus the logo manifest. |
| `src/sim` | Deterministic world generation, scheduling, match engine, continental progression, season lifecycle, AI transfers, and the Web Worker entry point. |
| `src/store` | Zustand career store and IndexedDB persistence. |
| `src/features` | Route-level pages and read models for the dashboard, competitions, clubs, players, staff, referees, fixtures, matches, transfers, search, and data management. |
| `src/components` | Reusable UI primitives and domain display components such as logos, flags, ratings, and badges. |
| `src/lib` | Worker client, storage, export/import helpers, asset URLs, and shared hooks. |
| `src/app` | Router, app shell, sidebar, and top bar. |
| `src/test` | Shared fixtures, the full-career integration test, and the performance guard. |

## Determinism and testing

- All randomness flows through the seeded `Rng`; production code does not use `Math.random`.
- The full-career integration test generates a world, simulates all 34 weeks, runs all eight off-season weeks, starts the next season, verifies promotion history and squad bounds, and round-trips the entire career through export/import. Old match timelines are compared before and after.
- The performance test guards one generated week at **under five seconds** (deliberately looser than the three-second product target to avoid flaky CI).
- UI tests use Vitest, Testing Library, and jsdom. Accessibility includes skip navigation, labelled dialogs, Escape-to-close and focus restoration, visible focus rings, and `eslint-plugin-jsx-a11y` recommended rules.

## Performance notes

- Simulation runs in a Web Worker so the main thread stays responsive. The worker receives only the current season; completed seasons stay on the main thread as history.
- In the Node test environment, a fresh world generates in about **70 ms** and a full week simulates in about **300 ms**. The browser adds worker messaging and IndexedDB serialization; the product target is under three seconds per week.
- The Data page estimates export size before downloading. Very large careers can take several seconds to serialize and may be too large to share easily.
- Fixture and transfer lists paginate rather than rendering entire seasons at once.

## Known limitations

- No national teams and no competitions beyond the domestic ten, UCL, and UEL.
- Tier 2 is the lowest simulated tier; there is no tier 3 and no relegation from tier 2.
- No user-controlled transfers, tactics, or squad management; the AI runs the market.
- Match details are timeline-based; there is no 2D or 3D pitch.
- No login or cloud sync. Careers live in one browser unless exported.
- Some clubs may not have a usable logo and show an initials badge.
- Men's football only.
- The seed dataset is the 2025/26 season; all people are fictional.

## Deployment

Run `npm run build` and deploy the static `dist/` directory to Vercel, Netlify, Cloudflare Pages, or any static host. There is no backend and no environment variables. Because the app uses client-side routes, configure the host to fall back to `index.html` for unknown paths.

## Browser support

Modern desktop Chrome, Edge, Firefox, and Safari with Web Workers, IndexedDB, and Web Crypto. The layout is responsive down to phone widths. Private-browsing modes may restrict storage or clear IndexedDB when the session ends.
