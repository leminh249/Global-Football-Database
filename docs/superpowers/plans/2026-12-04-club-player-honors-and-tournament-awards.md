# Club & Player Honors, Competition Achievements, and Per-Tournament Awards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-tournament individual awards (Best Player, Best Goalkeeper, Best Young Player) across club and international competitions (including single-match Super Cup Best XIs), and display comprehensive club honors, per-competition stage/finish achievements, and individual awards on `ClubPage`, `PlayerPage`, `TeamOfTournamentPage`, and `CompetitionPage`.

**Architecture:** Persist optional `awards?: TournamentAwards` directly on `TournamentXI` during `computeTeamOfTournament` rollover (with deterministic legacy fallback for older saves), and derive all club/player competition achievements and individual awards in a WeakMap-cached single-pass index (`src/features/achievements.ts`, re-exported from `src/features/queries.ts`) keyed by `state.updatedAt`. UI surfaces consume these queries and share a reusable `<TournamentAwardsStrip />` and placement badge metadata helper.

**Tech Stack:** TypeScript, React 19, Tailwind CSS v4, Zod v4, Lucide icons, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-club-player-honors-and-tournament-awards-design.md`

## Global Constraints

- Keep `SCHEMA_VERSION` unchanged; all new persisted fields (`TournamentXI.awards`) must be `.optional()` in TypeScript and Zod with no cross-reference refinements.
- Do not add `honors[]` or `awards[]` arrays onto `Club` or `Player` entities.
- Do not modify `StaffMemberPage` or existing `getClubHonors` / `getClubSeasonHistory` function signatures.
- Cache every match-scanning index in a `WeakMap<GameState, { key: string; index }>` keyed by `state.updatedAt`.
- All rankings and tie-breakers must be deterministic (final tie-break on `playerId` ascending).
- Do not count in-progress competitions or provisional off-season weeks 1–7 `SeasonAwards` as completed honors/awards.
- Single-match Super Cups (`format === 'single_match_final'` or `type` in `domestic_super_cup` / `continental_super_cup`) use `minApps = 1` and no `6.8` rating floor so they select the 11 highest-rated players in the best formation and produce all 3 per-tournament awards.
- Clubs eliminated in continental `preliminary` rounds that drop into a lower continental competition in the same season only keep the lower continental competition's achievement (not the preliminary dropout row); clubs eliminated in the lowest continental tier's preliminary round keep `'Preliminary round'`.
- Before editing any UI file, follow the `impeccable` skill (`reference/craft-floor.md`) using the existing dark editorial surface tokens (`--surface`, `--surface-2`, `--border`, `--accent`, `--text`, `--muted`).

## Review Focus

- **Single-match Super Cup with ratings below 6.8**: Must still pick 11 highest-rated players across both teams in the best formation, and emit `bestPlayer`, `bestGoalkeeper`, and `bestYoungPlayer` (pinned in Task 1).
- **Continental preliminary dropout C1 → C2 vs C3-only exit**: A club dropping from C1 preliminary into C2 gets only its C2 achievement (and players only see C2); a club eliminated in C3 preliminary without entering another continental competition keeps C3 `'Preliminary round'` (pinned in Task 2).
- **Mid-season transfer / loan participation**: A player who transfers between clubs mid-season only receives credit for club competitions and clubs they actually appeared in (pinned in Task 2).
- **Provisional off-season `SeasonAwards` and `'Contender'` legend rows**: `getPlayerIndividualAwards` must ignore `currentSeasonId` awards during off-season weeks 1–7, exclude `'Contender · '` entries on both `legends` and `legendTopScorer`, award `legend_top_scorer` only to `#1`, and deduplicate lifetime legend awards across seasons (pinned in Task 2).
- **Legacy `teamOfTournament` snapshots without `awards` field**: `resolveTournamentAwards` / `getTournamentAwards` must derive `bestPlayer` and `bestGoalkeeper` from `xi.players` and `bestYoungPlayer` from `season.matches` (falling back to U21 inside `xi.players`) without crashing or mutating state (pinned in Task 1 & Task 2).

---

### Task 1: Domain Types, Zod Schema, and Per-Tournament Awards (`TournamentXI.awards` + Super Cup Best XI)

**Files:**
- Modify: `src/domain/types.ts:310-325`
- Modify: `src/domain/schema.ts:637-651`
- Modify: `src/sim/season/teamOfTournament.ts:1-206`
- Test: `src/sim/season/teamOfTournament.test.ts`

**Interfaces:**
- Consumes: `TournamentXIEntry`, `TournamentXI`, `GameState`, `Season`, `getAge` (`src/domain/format.ts`)
- Produces:
  - `export interface TournamentAwards { bestPlayer?: TournamentXIEntry; bestGoalkeeper?: TournamentXIEntry; bestYoungPlayer?: TournamentXIEntry; }` (`src/domain/types.ts`)
  - `TournamentXI.awards?: TournamentAwards` (`src/domain/types.ts` + `src/domain/schema.ts`)
  - `export function computeTeamOfTournament(state: GameState, season: Season): Record<string, TournamentXI>` (now populating `.awards` and supporting single-match Super Cup Best XI)
  - `export function deriveTournamentAwards(state: GameState, season: Season | undefined, xi: TournamentXI): TournamentAwards | null` (`src/sim/season/teamOfTournament.ts`)

- [ ] **Step 1: Write failing tests in `src/sim/season/teamOfTournament.test.ts`**

Add tests verifying:
1. `awards.bestPlayer` matches the highest-merit player in `xi.players`, `awards.bestGoalkeeper` matches the `GK` in `xi.players`, and `awards.bestYoungPlayer` picks the top U21 (`age <= 21` on `${season.year}-01-01`) player across all competition participants meeting `minApps` even when that U21 player is not in the Best XI.
2. `awards.bestYoungPlayer` falls back to the top U21 meeting `minApps` when no U21 reaches `6.8` average rating.
3. Single-match Super Cups (`type: 'domestic_super_cup'`, `format: 'single_match_final'`) select 11 highest-rated players from a single match even when some ratings are `< 6.8`, and populate `bestPlayer`, `bestGoalkeeper`, and `bestYoungPlayer`.
4. `deriveTournamentAwards(game, season, legacyXi)` derives `bestPlayer`, `bestGoalkeeper`, and `bestYoungPlayer` when `legacyXi.awards` is undefined, and returns `null` when `legacyXi.players` is empty.
5. `gameStateSchema.safeParse(...)` accepts both `TournamentXI` with `awards` and legacy `TournamentXI` without `awards`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/season/teamOfTournament.test.ts`
Expected: FAIL because `xi.awards`, Super Cup single-match XI support, and `deriveTournamentAwards` do not exist yet.

- [ ] **Step 3: Implement types, schema, and `teamOfTournament.ts` updates**

1. In `src/domain/types.ts`: define `TournamentAwards` and add `awards?: TournamentAwards` to `TournamentXI`.
2. In `src/domain/schema.ts`: add `tournamentAwardsSchema` and optional `awards: tournamentAwardsSchema.optional()` to `tournamentXISchema`.
3. In `src/sim/season/teamOfTournament.ts`:
   - Detect single-match finals: `isSingleMatchFinal = competition.format === 'single_match_final' || competition.type === 'domestic_super_cup' || competition.type === 'continental_super_cup'`.
   - Set `minApps = isSingleMatchFinal ? 1 : Math.max(TEAM_XI_MIN_APPEARANCES, Math.ceil(tournamentLength / 2))` and `ratingFloor = isSingleMatchFinal ? -Infinity : 6.8 - 1e-9`.
   - From `best.picks`:
     - `bestPlayer`: highest-ranked candidate in `best.picks` via `compareCandidates`.
     - `bestGoalkeeper`: the `position === 'GK'` entry in `entries`.
   - For `bestYoungPlayer`: collect all eligible U21 candidates (`tally.apps >= minApps && getAge(player.birthDate, `${season.year}-01-01`) <= 21`), preferring those with `average >= 6.8 - 1e-9` sorted by `compareCandidates`, else falling back to all U21 candidates meeting `minApps` sorted by `compareCandidates`.
   - Attach `awards` to `result[competitionId]` when at least one award exists.
   - Export `deriveTournamentAwards(state: GameState, season: Season | undefined, xi: TournamentXI): TournamentAwards | null` implementing the deterministic legacy fallback specified in the spec.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/season/teamOfTournament.test.ts src/domain/schema.test.ts`
Expected: PASS (0 failures).

---

### Task 2: Club & Player Competition Achievements and Individual Awards Index

**Files:**
- Create: `src/features/achievements.ts`
- Modify: `src/features/queries.ts` (re-export public types & functions from `./achievements`)
- Create: `src/features/achievements.test.ts`

**Interfaces:**
- Consumes: `getCompetitionTable` (`src/features/queries.ts`), `getMatchWinner` (`src/sim/match/knockout.ts`), `isNationalTeamId` (`src/domain/teams.ts`), `getFixtureStageLabel` (`src/features/display.ts`), `deriveTournamentAwards` (`src/sim/season/teamOfTournament.ts`)
- Produces (exported from `src/features/achievements.ts` and re-exported from `src/features/queries.ts`):
  - `ClubAchievementOutcome`, `ClubCompetitionAchievement`, `ClubHonorSummaryRow`, `PlayerClubAchievement`, `PlayerIndividualAwardKind`, `PlayerIndividualAward`
  - `getClubCompetitionAchievements(state: GameState, clubId: ClubId): ClubCompetitionAchievement[]`
  - `getClubHonorSummary(state: GameState, clubId: ClubId): ClubHonorSummaryRow[]`
  - `getPlayerClubAchievements(state: GameState, playerId: PlayerId): PlayerClubAchievement[]`
  - `getPlayerIndividualAwards(state: GameState, playerId: PlayerId): PlayerIndividualAward[]`
  - `getTournamentAwards(state: GameState, seasonId: SeasonId, competitionId: CompetitionId): TournamentAwards | null`

- [ ] **Step 1: Write failing tests in `src/features/achievements.test.ts`**

Write unit tests covering:
1. Completed league achievements: `#1` (`winner`, `isHonor: true`), `#2` (`runner_up`, `isHonor: true`), `#3` (`third_place`, `isHonor: true`), `#4+` (`league_finish`, `isHonor: false`, label `#4 of 4`), plus in-progress league (`completed: false`, `outcome: 'in_progress'`, `isHonor: false`).
2. Non-league club competitions (domestic cup, domestic super cup, continental, continental super cup, Club World Cup, youth): `winner`, `runner_up`, `third_place`, `fourth_place`, `semi_final`, `quarter_final`, `round_of_16`, `playoff`, `group_stage`, `league_phase`, and in-progress active knockout run.
3. Continental preliminary dropout: club eliminated in C1 preliminary and playing C2 in the same season gets ONLY its C2 row; club eliminated in C3 preliminary with no other continental competition keeps C3 `'Preliminary round'`.
4. `getClubHonorSummary`: groups podium finishes (`winners`, `runnersUp`, `thirdPlaces`) by competition newest-season-first and excludes non-podium or in-progress runs.
5. `getPlayerClubAchievements`: credits only competitions & clubs where the player appeared (`typeof match.playerRatings[playerId] === 'number'`), accurately splits mid-season transfer/loan stints across two clubs, and aggregates per-competition `appearances`, `goals`, `assists`.
6. `getPlayerIndividualAwards`: aggregates `SeasonAwards` (ranks 1–3 for Ballon d'Or / Golden Boot / Young Player / Best Goalkeeper; skips provisional `currentSeasonId` when `offseasonWeek < 8`; excludes `'Contender · '` rows; awards `legend_top_scorer` only to `#1`; deduplicates lifetime `legend` & `legend_top_scorer`), plus `team_of_tournament` XI and `tournament_best_player` / `tournament_best_goalkeeper` / `tournament_best_young_player` (both from persisted `xi.awards` and legacy fallback).
7. `getTournamentAwards`: returns persisted `xi.awards`, falls back deterministically for legacy snapshots, and returns `null` when no snapshot exists.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/achievements.test.ts`
Expected: FAIL with module not found (`./achievements`).

- [ ] **Step 3: Implement `src/features/achievements.ts` and re-export from `src/features/queries.ts`**

Implement the WeakMap-cached index keyed by `state.updatedAt` with single-pass season/fixture/match aggregation, exact competition prestige & outcome ordering, continental preliminary dropout filtering, and legacy `deriveTournamentAwards` caching. Re-export all types and query functions from `src/features/queries.ts`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/achievements.test.ts src/features/queries.test.ts`
Expected: PASS (0 failures).

---

### Task 3: Shared Achievement Badge Meta & Reusable `<TournamentAwardsStrip />`

**Files:**
- Modify: `src/features/display.ts:75-103`
- Create: `src/features/awards/TournamentAwardsStrip.tsx`
- Create: `src/features/awards/TournamentAwardsStrip.test.tsx`

**Interfaces:**
- Consumes: `ClubAchievementOutcome` (`src/features/achievements.ts`), `TournamentAwards`, `GameState`, `SeasonId`, `CompetitionId` (`src/domain/types.ts`), `seasonClubIdFor`, `parseTournamentDetail` (`src/features/teamOfTournament/formationLayout.ts`), `Flag`, `ClubLogo`, `NationalTeamLogo`, `PositionBadge`, `RatingBadge` (`src/components/domain`)
- Produces:
  - `export function getAchievementBadgeMeta(outcome: ClubAchievementOutcome, completed?: boolean): { label?: string; pillClass: string; iconClass: string; tier: 'gold' | 'silver' | 'bronze' | 'deep' | 'neutral' | 'live' }` (`src/features/display.ts`)
  - `export function TournamentAwardsStrip(props: { game: GameState; seasonId: SeasonId; competitionId: CompetitionId; awards: TournamentAwards; showTeamLink?: boolean }): JSX.Element | null` (`src/features/awards/TournamentAwardsStrip.tsx`)

- [ ] **Step 1: Read `impeccable` `craft-floor.md` before writing UI code**

Read `C:\Users\Admin\.gemini\config\skills\impeccable\reference\craft-floor.md` to ensure craft standards are respected.

- [ ] **Step 2: Write failing tests in `src/features/awards/TournamentAwardsStrip.test.tsx`**

Verify that `<TournamentAwardsStrip />`:
1. Renders **Best Player**, **Best Goalkeeper**, and **Best Young Player** cards with player links (`/players/:id`), rating badges, goals/assists stats, and club context (for club competitions) or nation context (for international competitions).
2. Gracefully omits any missing award slot and returns `null` when all three slots are empty.
3. Renders the optional link to `/team-of-tournament?competitionId=...&seasonId=...` when `showTeamLink` is true.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/features/awards/TournamentAwardsStrip.test.tsx`
Expected: FAIL because `TournamentAwardsStrip` does not exist yet.

- [ ] **Step 4: Implement `getAchievementBadgeMeta` in `src/features/display.ts` and `<TournamentAwardsStrip />`**

Craft clean, scannable dark-editorial cards with gold/sky/emerald accent distinction (Best Player = amber crown/trophy, Best Goalkeeper = sky shield, Best Young Player = emerald sparkles), tabular numerals, responsive 3-column grid (`grid-cols-1 md:grid-cols-3`), and accessible headings.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/features/awards/TournamentAwardsStrip.test.tsx`
Expected: PASS (0 failures).

---

### Task 4: Tournament Awards on `TeamOfTournamentPage` & `CompetitionPage`

**Files:**
- Modify: `src/features/teamOfTournament/TeamOfTournamentPage.tsx`
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Modify: `src/features/teamOfTournament/TeamOfTournamentPage.test.tsx`
- Modify/Create: `src/features/competitions/CompetitionPage.test.tsx`

**Interfaces:**
- Consumes: `getTournamentAwards` (`src/features/queries.ts`), `TournamentAwardsStrip` (`src/features/awards/TournamentAwardsStrip.tsx`)
- Produces: Tournament Awards section on both `TeamOfTournamentPage` and `CompetitionPage` Stats tab (both club and international competitions).

- [ ] **Step 1: Write failing tests**

1. In `src/features/teamOfTournament/TeamOfTournamentPage.test.tsx`: assert Best Player, Best Goalkeeper, and Best Young Player render for both club and international competitions, and MVP syncs with `awards.bestPlayer`.
2. In `src/features/competitions/CompetitionPage.test.tsx`: assert the `Stats` tab renders the `Tournament awards` strip (Best Player, Best Goalkeeper, Best Young Player) when a `teamOfTournament` snapshot exists for that season & competition (tested for both a club competition and an international tournament), and hides it cleanly when no snapshot exists.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/features/teamOfTournament/TeamOfTournamentPage.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: FAIL on the new tournament awards assertions.

- [ ] **Step 3: Integrate `<TournamentAwardsStrip />` in `TeamOfTournamentPage.tsx` and `CompetitionPage.tsx`**

1. In `TeamOfTournamentPage.tsx`: compute `resolvedAwards = getTournamentAwards(game, activeSeasonId, activeXI.competitionId)`, use `resolvedAwards?.bestPlayer ?? findMvpEntry(entries)` as `mvpEntry`, and render `<TournamentAwardsStrip />` directly above the pitch/list stage.
2. In `CompetitionPage.tsx`: inside `StatsPanel`, read `tournamentAwards = getTournamentAwards(game, season.id, competition.id)` and render `<TournamentAwardsStrip showTeamLink />` above the Top Scorers / Top Assists grid (and still render it even if scorers/assists are empty if awards exist).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/teamOfTournament/TeamOfTournamentPage.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: PASS (0 failures).

---

### Task 5: Club Trophy Cabinet & All-Competitions History on `ClubPage`

**Files:**
- Modify: `src/features/clubs/ClubPage.tsx:325-425`
- Modify: `src/features/clubs/ClubPage.test.tsx`

**Interfaces:**
- Consumes: `getClubHonorSummary`, `getClubCompetitionAchievements` (`src/features/queries.ts`), `getAchievementBadgeMeta` (`src/features/display.ts`), `CompetitionLogo` (`src/components/domain`)
- Produces: Upgraded `ClubHistory` panel inside `ClubPage` (`History` tab) showing grouped Trophy Cabinet (Winner / Runner-up / 3rd place per competition with logos & clickable season links) and filterable `Competition history` table across all club competition types.

- [ ] **Step 1: Write failing tests in `src/features/clubs/ClubPage.test.tsx`**

Update/add tests verifying:
1. `History` tab renders grouped Trophy Cabinet (`Honors` card) showing competition name, logo, counts, and Runner-up / Winner / 3rd place badges across league, domestic cup, super cup, continental, and Club World Cup competitions.
2. `Competition history` table shows all club competitions (not just leagues) with Season, Competition (linked to `/competitions/:id?season=:seasonId`), Achievement (`Winner`, `Runner-up`, `Semi-final`, `Quarter-final`, `#4 of 20`), and Details (`3 pts · 1 P` for leagues).
3. Category filter pills (`All`, `Leagues`, `Cups`, `Continental & World`, `Youth`) filter the competition history rows accurately.
4. Keep existing assertions for `Squad`, `Staff`, `Wage room`, `U19 Academy`, and national-team redirect intact.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/clubs/ClubPage.test.tsx`
Expected: FAIL on the new trophy cabinet & all-competition history assertions.

- [ ] **Step 3: Upgrade `ClubHistory` in `src/features/clubs/ClubPage.tsx`**

Implement:
- Grouped Trophy Cabinet inside `Card title="Honors"` using `getClubHonorSummary` (with CompetitionLogo, linked competition name, trophy/medal summary counts, and season badges linked to `/competitions/:id?season=:seasonId`).
- Filterable `Competition history` card using `getClubCompetitionAchievements` with category filter pills (`All`, `Leagues`, `Cups`, `Continental & World`, `Youth`), styled achievement badges via `getAchievementBadgeMeta`, and league record details.
- Preserve `Promotion and relegation` card unchanged.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/clubs/ClubPage.test.tsx`
Expected: PASS (0 failures).

---

### Task 6: Player Club Honors, Competition Achievements & Individual Awards on `PlayerPage`

**Files:**
- Modify: `src/features/players/PlayerPage.tsx`
- Modify: `src/features/players/PlayerPage.test.tsx`

**Interfaces:**
- Consumes: `getPlayerClubAchievements`, `getPlayerIndividualAwards` (`src/features/queries.ts`), `getAchievementBadgeMeta` (`src/features/display.ts`), `AwardEmblem` (`src/features/awards/AwardEmblem.tsx`)
- Produces: `PlayerClubHonorsCard`, `PlayerIndividualAwardsCard`, and `PlayerClubAchievementsCard` on `PlayerPage`.

- [ ] **Step 1: Write failing tests in `src/features/players/PlayerPage.test.tsx`**

Add tests verifying:
1. `Club honors` card renders club podium honors (Winner, Runner-up, 3rd place) with competition name + link, season, club name + link, and placement pill — while preserving `International honors` unchanged.
2. `Individual awards` card renders Season Awards (e.g. Ballon d'Or `#1`, Golden Boot `#2`), per-competition awards (Best Player, Best Goalkeeper, Best Young Player with explicit competition name & season), and Team of the Tournament selections (linked to `/team-of-tournament?competitionId=...&seasonId=...`).
3. `Club competition achievements` card lists all club competitions the player appeared in (including knockout stages like `Semi-final`, `Quarter-final`, and league finishes like `#4 of 20`) with explicit competition name, club, season, achievement badge, apps, goals, and assists, plus working filter pills (`All`, `Honors only`, `Continental & World`, `Cups`, `Leagues`).
4. Empty states render cleanly when a player has no club honors or no individual awards.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/players/PlayerPage.test.tsx`
Expected: FAIL on the new club honors, individual awards, and club competition achievements assertions.

- [ ] **Step 3: Implement `PlayerClubHonorsCard`, `PlayerIndividualAwardsCard`, and `PlayerClubAchievementsCard` in `src/features/players/PlayerPage.tsx`**

Place `PlayerClubHonorsCard` and `PlayerIndividualAwardsCard` in a clean responsive 2-column grid directly below the Attributes / Stats section, and `PlayerClubAchievementsCard` right above/below `ClubHistoryCard`. Ensure every honor, achievement, and tournament award explicitly displays the competition name, `CompetitionLogo`, season label, and link.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/players/PlayerPage.test.tsx`
Expected: PASS (0 failures).

---

### Task 7: Full Verification, Visual/Build Check & Commit to `master`

**Files:**
- Review all modified/created files via `git status` and `git diff`

- [ ] **Step 1: Run full typecheck, lint, test suite, and production build**

Run:
1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `npm run build`
Expected: All 4 commands exit with code 0 and 0 failures.

- [ ] **Step 2: Verify requirements line-by-line against the spec**

Check every Goal, Global Constraint, and Review Focus item against the actual diff and test results.

- [ ] **Step 3: Commit cleanly to `master`**

Stage only feature files (plus spec and plan docs — leaving untracked `artifacts/performance/*` untouched) and commit to `master` with a clear commit message. Verify with `git status` and `git log -1`.
