# Per-World FIFA Rankings, Knockout Redesign & Hosted Tournaments — Design

Date: 2026-11-22
Status: Proposed

## 1. Intent & Why

Three user-facing problems in the current build:

1. FIFA rankings look like a single "common world" table. Worlds are already isolated save slots, but every new world copies the same starting order from `src/data/seed/countries.json`, so two fresh worlds show identical rankings until simulated.
2. The knockout bracket stacks every round vertically in small, flat cards with no connectors and no round navigation, which the user finds uncomfortable to read.
3. UEFA Euro and the FIFA World Cup already draw 1–4 hosts, but the draw happens silently at offseason week 0, there is no screen where the user can inspect the draw before the tournament starts, and matches have no venue — only an `isNeutralVenue` boolean.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Each new world gets a FIFA starting order derived from that world's seed, so world 1 and world 2 differ immediately; ranks keep updating independently from matches.
- Knockout stage is viewed one round at a time with a clear round selector and larger, easier-to-scan ties.
- Euro and World Cup hosts (1–4, random) and the completed group draw are visible **before** the tournament begins.
- Euro and World Cup matches are played at the drawn hosts' stadiums, shown in fixtures/match centre, and the venue host receives home advantage when it plays.

### Non-Goals
- No cross-world leaderboard or world-comparison screen.
- No host/venue system for Asian Cup, AFCON, Copa América, Gold Cup, OFC, U20 or regional cups.
- No new bracket route, no redesign of the rest of the app's visual system.

### Anti-Goals
- Do not re-seed rankings on world load — persistence and determinism must hold.
- Do not touch `state.clubs` or club stadium data; national teams stay isolated from the club ecosystem.
- Do not break the literal strings `"Knockout bracket"` and the stage-description copy asserted by `CompetitionPage.test.tsx`.

## 3. Constraints

- Zero backend; state lives in IndexedDB save slots and the Web Worker. Only one `GameState` is in memory at a time.
- All randomness uses the existing `createRng` with deterministic seeds.
- Existing saves must keep working: all new fields are optional and default cleanly.
- Tailwind CSS v4 tokens only (`--surface`, `--surface-2`, `--border`, `--accent`, `--muted`, emerald winner highlight). The knockout redesign is a scoped component refinement inside the established dark UI, not a new visual world.
- `SEASON_WEEKS = 34`, `OFFSEASON_WEEKS = 8` unchanged.

## 4. Approaches Considered

### 4.1 FIFA starting order
- **A (selected):** In `bootstrapNationalTeams()` (`src/sim/international/squads.ts:158-182`), use `createRng(`${state.seed}:fifa-seed`)` to shuffle the seeded points curve across countries, then write the resulting `fifaRank` back to `country.fifaRank`. One place, deterministic, engine untouched; the coefficient baseline also becomes world-specific, which is consistent with "per world".
- B: shuffle only in the display layer — rejected: engine, tiers, qualification and UI would disagree.
- C: re-seed on every load — rejected: breaks persistence and save integrity.

### 4.2 Knockout view
- **A (selected):** Keep `KnockoutBracket.tsx`'s `buildTie` logic; add local `useState` for the active round, a pill/tab selector with previous/next controls, and render only that round's ties in a roomier responsive grid with larger logos/scores and clearer winner styling. Minimal new code, keeps tests and all data logic intact.
- B: new bracket route/component — rejected: extra surface, duplicated logic.
- C: accordion that expands every round in place — rejected: still requires scrolling and hides the overall progression.

### 4.3 Hosts, draw and venues
- **A (selected):** Draw hosts and groups once, early: at world creation for the first summer tournament and at season rollover for later ones (`initializeSummerTournaments` is called earlier and guarded against re-running). Show the draw in a new **Draw** tab on `CompetitionPage` with host flags/stadiums and the group cards. Add `Fixture.venueHostId?: NationalTeamId`, and `stadium`/`city` on `NationalTeam` (derived from the country's largest club stadium or `${country} National Stadium`). Display the venue in fixture rows and MatchPage; pass the venue host into `internationalContext` so that host gets the 1.035 home multiplier, with neutral rules when neither finalist hosts.
- B: reveal at offseason week 0 only — rejected: that is the tournament start, not "before it starts".
- C: apply to every international tournament — rejected by user; keep scope to Euro + World Cup.
- D: store a full venue object on every fixture — rejected: duplicates stadium data; `venueHostId` keeps one source of truth.

## 5. Detailed Design

### 5.1 Per-world FIFA seed (`src/sim/international/squads.ts`)
`bootstrapNationalTeams(state, onDate)` currently assigns `seedFifaPoints(country.fifaRank)` per country. Change to: build the ordered seed-points array once, shuffle a copy with `createRng(`${state.seed}:fifa-seed`)`, assign shuffled points to countries in stable `countryId` order, then write back `fifaRank`, `previousFifaRank`, `strengthTier` on the NT and `fifaRank` on `Country`. Existing worlds (with `nationalTeams` already present) are untouched. Tests: two seeds produce different orders; same seed reproduces the same order; ranks are a permutation of 1..N.

### 5.2 Knockout round view (`src/features/competitions/KnockoutBracket.tsx`)
- `STAGES` stays; add `useState<number>` for the active round, defaulting to the round with the most recent fixtures.
- Header: round pills (e.g. `R16 · QF · SF · Final`) using existing `Tabs` styling language, plus previous/next icon buttons; show `Round X of Y`.
- Body: one round only — grid `md:grid-cols-2 xl:grid-cols-3`, each tie in a roomier card (`p-4`), larger club logos (`size={24}`), emphasized score/aggregate, winner row in emerald tint, loser muted, leg links below. Keep the exact stage-description hint text for tests.
- No data/simulation changes. `PlayoffBracket` keeps its own layout.

### 5.3 Draw, hosts and venues
- `src/sim/international/tournaments.ts`: expose the draw step so it can run at season start (world creation / `startNextSeason`) for the tournaments whose `summerYear` matches; guard with a check for existing group fixtures or `season.continentalStages[compId]`. Keep the offseason week-0 call as a fallback for legacy saves.
- Hosts: WC uses `selectWorldCupHosts`; Euro uses `pickTournamentHosts`; both already produce 1–4 ids. Store into `season.tournamentHosts` at draw time.
- `src/domain/types.ts` + `schema.ts`: optional `NationalTeam.stadium?: string`, `NationalTeam.city?: string`, optional `Fixture.venueHostId?: NationalTeamId`. Bootstrap stadiums for active NTs in `bootstrapNationalTeams`; no club state touched.
- `src/sim/international/tournaments.ts`: when creating group and knockout fixtures, set `venueHostId` — prefer a host in the tie (group: a host in the group; knockout: primary host, final at primary host), else rotate across hosts. `isNeutralVenue = venueHostId === null || (venueHostId !== homeTeam && venueHostId !== awayTeam)`.
- `src/sim/match/strength.ts` + `src/sim/season/advance.ts`: pass `venueHostId` into `internationalContext`; `isHome` bonus applies to the venue host when it is one of the two teams; both teams neutral otherwise.
- `src/features/competitions/CompetitionPage.tsx`: add a **Draw** tab (shown for Euro/WC once drawn) with a host strip (flag, country, stadium, city) and group cards listing all drawn teams. Reuse `Flag`/`NationalTeamLogo`, `Card`, `Badge`.
- `src/features/matches/FixturesPage.tsx`, `src/features/competitions/CompetitionPage.tsx` fixture rows and `src/features/matches/MatchPage.tsx`: show `Stadium, City` when `venueHostId` resolves.

## 6. Left to the Builder

- Exact shuffle helper placement (inline in `bootstrapNationalTeams` vs a tiny local function) — builder call.
- Whether the round pills use the shared `Tabs` primitive or a simpler button row — builder call, must match the incumbent visual system.
- Stadium naming fallback string for nations with no club stadium in the active world — builder call.
- Test organization; run `npm run typecheck`, targeted Vitest files, then full test suite.
