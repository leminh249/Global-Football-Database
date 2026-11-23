# Player & Staff National Team Achievements and History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show year-by-year national team stats and tournament honors for players, and national team coaching stints and tournament honors for staff, across both detail and list pages.

**Architecture:** Keep `GameState` schema unchanged (`schemaVersion: 1`). Fix `finalizeSeasonHistory` to record ongoing national team stints in `staff.nationalTeamHistory`, then derive per-year player international stats (`appearances`, `goals`, `assists`, `ratingSum`) and player/staff tournament honors (`winner`, `runner_up`, `third_place`) via a single-pass `WeakMap<GameState, InternationalIndex>` cache in `src/features/queries.ts` consumed by `PlayerPage`, `PlayersPage`, `StaffMemberPage`, and `StaffPage`.

**Tech Stack:** TypeScript, React 19, React Router 7, Tailwind CSS v4, Lucide icons, Vitest, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-23-player-staff-national-team-design.md`

## Global Constraints

- Do not bump `schemaVersion` or add new persisted arrays on `Player` or `Staff`.
- Do not change club-only `Player.seasonStats` aggregation in the match engine.
- Never show an active national team coach as `Free agent` on `StaffPage`.
- Use a `WeakMap<GameState, InternationalIndex>` cache so list pages never re-scan `season.matches` per row.
- Never attribute a national team honor to a player who did not appear in that tournament, or to a staff member who did not coach/assist that team in that season/tournament.

## Review Focus

- **Dual-tier / dual-nationality player:** A player who played for both `nt:u20:...` and `nt:senior:...` in the same calendar year must produce separate year rows per national team (sorted `senior` before `u20`) without merging stats.
- **Non-participating player during tournament win:** A player eligible for or later called up to a national team that won a tournament must NOT receive that honor if they had zero appearances in that `(seasonId, competitionId)`.
- **Assistant coach honor attribution:** An assistant coach (who is not `match.homeCoachId`/`awayCoachId`) on `nationalTeamHistory` for `(seasonId, nationalTeamId)` MUST receive that team's tournament honors for that season.
- **Duplicate/idempotent season finalization:** Calling `finalizeSeasonHistory` twice in the same season must not duplicate `staff.nationalTeamHistory` entries.
- **Unassigned vs national-team-only staff:** Staff with `clubId: null` and `nationalTeamId: 'nt:senior:...'` must display their national team (never `Free agent`), whereas staff with both `null` still display `Free agent`.

---

### Task 1: Record ongoing national team stints in `finalizeSeasonHistory`

**Files:**
- Modify: `src/sim/season/lifecycle.ts:338-374`
- Test: `src/sim/season/lifecycle.test.ts`

**Interfaces:**
- Consumes: `Staff.nationalTeamId`, `Staff.nationalTeamHistory` (`StaffNationalTeamHistory[]`)
- Produces: `finalizeSeasonHistory(state: GameState): void` appends `{ seasonId, nationalTeamId, role }` when `staff.nationalTeamId` is set, deduplicated by `(seasonId, nationalTeamId, role)`.

- [ ] **Step 1: Write the failing tests in `src/sim/season/lifecycle.test.ts`**
  - Test that `finalizeSeasonHistory` appends `{ seasonId, nationalTeamId, role }` to `staff.nationalTeamHistory` for a staff member coaching a national team (`clubId: null`, `nationalTeamId: 'nt:senior:eng'`).
  - Test idempotency: calling `finalizeSeasonHistory` twice for the same season does not create duplicate `nationalTeamHistory` rows.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/season/lifecycle.test.ts`
  - Expected: FAIL (`nationalTeamHistory` missing the finalized season entry).

- [ ] **Step 3: Implement national team history recording in `src/sim/season/lifecycle.ts`**
  - In `finalizeSeasonHistory`, alongside the `staff.clubId !== null` block, if `staff.nationalTeamId` is truthy, initialize `staff.nationalTeamHistory ??= []` and push `{ seasonId: season.id, nationalTeamId: staff.nationalTeamId, role: staff.role }` if no entry with the same `seasonId`, `nationalTeamId`, and `role` exists.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/sim/season/lifecycle.test.ts`
  - Expected: PASS.

---

### Task 2: Add cached international history & honors query layer

**Files:**
- Modify: `src/features/queries.ts`
- Test: `src/features/queries.test.ts`

**Interfaces:**
- Consumes: `GameState.seasons[].matches`, `GameState.nationalTeams[].honors`, `GameState.nationalTeams[].squadPlayerIds`, `GameState.players`, `GameState.staff`, `isNationalTeamId`
- Produces (exported from `src/features/queries.ts`):
  - `export interface PlayerInternationalYearRow { year: number; nationalTeamId: NationalTeamId; tier: NationalTeamTier; appearances: number; goals: number; assists: number; ratingSum: number; }`
  - `export interface NationalTeamHonorWithTeam extends NationalTeamHonor { nationalTeamId: NationalTeamId; }`
  - `export function getPlayerInternationalHistory(state: GameState, playerId: PlayerId): PlayerInternationalYearRow[]`
  - `export function getPlayerNationalHonors(state: GameState, playerId: PlayerId): NationalTeamHonorWithTeam[]`
  - `export function getStaffNationalHonors(state: GameState, staffId: StaffId): NationalTeamHonorWithTeam[]`
  - `export function getPlayerNationalTeamIds(state: GameState, playerId: PlayerId): NationalTeamId[]`
  - `export function getStaffNationalTeamIds(state: GameState, staffId: StaffId): NationalTeamId[]`

- [ ] **Step 1: Write the failing tests in `src/features/queries.test.ts`**
  - Test `getPlayerInternationalHistory`: aggregates appearances, goals (`goal` + `penalty_goal`), assists (`relatedPlayerId`), and `ratingSum` by calendar year (`match.date.slice(0, 4)`) and `nationalTeamId`; separates `senior` and `u20` in the same year with `senior` sorted first; ignores club matches and unused bench players (not in `match.playerRatings`).
  - Test `getPlayerNationalHonors`: returns honors (`winner`, `runner_up`, `third_place`) for tournaments where the player appeared in at least one match; excludes tournaments where the player did not appear.
  - Test `getStaffNationalHonors`: attributes honors via `match.homeCoachId`/`awayCoachId` AND via `staff.nationalTeamHistory` (covering assistant coaches); deduplicates honors.
  - Test `getPlayerNationalTeamIds` and `getStaffNationalTeamIds`: includes active squad / cap-tied / played NTs for players, and current `nationalTeamId` + `nationalTeamHistory` for staff.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/queries.test.ts`
  - Expected: FAIL (exports not defined).

- [ ] **Step 3: Implement `WeakMap<GameState, InternationalIndex>` and exported helpers in `src/features/queries.ts`**
  - Single pass over `state.seasons` → international matches (`isNationalTeamId(match.homeClubId) || isNationalTeamId(match.awayClubId)`).
  - Resolve `tier` from `state.nationalTeams?.[ntId]?.tier ?? (ntId.startsWith('nt:u20:') ? 'u20' : 'senior')`.
  - Join tournament participation sets against `state.nationalTeams[ntId].honors`, deduplicating by `${ntId}:${seasonId}:${competitionId}:${placement}`.
  - Sort honors by `year` descending, then placement rank (`winner` < `runner_up` < `third_place`), then `competitionName`.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/features/queries.test.ts`
  - Expected: PASS.

---

### Task 3: Add year-by-year international stats & honors to `PlayerPage`

**Files:**
- Modify: `src/features/players/PlayerPage.tsx`
- Test: `src/features/players/PlayerPage.test.tsx`

**Interfaces:**
- Consumes: `getPlayerInternationalHistory`, `getPlayerNationalHonors` from `../queries`; `getClubDisplay`, `getCountryDisplay` from `../display`; `NationalTeamLogo` or `Flag`, `RatingBadge` from `../../components/domain`.

- [ ] **Step 1: Write the failing tests in `src/features/players/PlayerPage.test.tsx`**
  - Render `PlayerPage` with international matches across two years (e.g. 2025 & 2026, including senior + U20) and a tournament honor (`winner` / `runner_up`).
  - Assert year-by-year rows show the calendar year (`2026`, `2025`), national team link (`/national-teams/nt:senior:...`), appearances, goals, assists, and average rating.
  - Assert international honors section renders competition name, year, and placement (`Winner`, `Runner-up`, `3rd place`).

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/players/PlayerPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Update `PlayerInternationalStatsCard` in `src/features/players/PlayerPage.tsx`**
  - Keep existing 5 summary metrics and cap-tied footer.
  - Render **International honors** list with `Trophy` icon, styled placement pill (`Winner` amber, `Runner-up` slate, `3rd place` orange), competition name, year, and team flag/link when `honors.length > 0`.
  - Render **International history by year** `DataTable` (`Year`, `Team`, `Apps`, `Goals`, `Assists`, `Avg rating`) when `intlHistory.length > 0` (or clean muted empty note if none).

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/features/players/PlayerPage.test.tsx`
  - Expected: PASS.

---

### Task 4: Add international column & national team filter to `PlayersPage`

**Files:**
- Modify: `src/features/players/PlayersPage.tsx`
- Test: `src/features/players/PlayersPage.test.tsx`

**Interfaces:**
- Consumes: `getPlayerNationalHonors`, `getPlayerNationalTeamIds` from `../queries`; `getClubDisplay`, `getCountryDisplay` from `../display`.

- [ ] **Step 1: Write the failing tests in `src/features/players/PlayersPage.test.tsx`**
  - Render `PlayersPage` with a player who has senior caps, goals, and a national team honor, and another player with none.
  - Assert the `Intl` column displays caps/goals (e.g., `5 (2)`) and honors badge/count, and `—` for players with no caps.
  - Assert filtering by the `National team` combobox narrows to players associated with that national team and shows a removable active filter chip.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/players/PlayersPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Update `PlayersPage.tsx`**
  - Add `nationalTeamId` filter state + `Combobox` (`label="National team"`, `allOptionLabel="All national teams"`) populated from active `game.nationalTeams` with `Flag` icons.
  - Add active filter chip and reset handling for `nationalTeamId`.
  - Include player's national team names in search haystack.
  - Add `Intl` column showing senior caps / goals (plus U20 caps if senior is 0) and a compact `Trophy` badge with honor count when `honors.length > 0`.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/features/players/PlayersPage.test.tsx`
  - Expected: PASS.

---

### Task 5: Add national team history & honors to `StaffMemberPage`

**Files:**
- Modify: `src/features/staff/StaffMemberPage.tsx`
- Test: `src/features/staff/StaffPage.test.tsx`

**Interfaces:**
- Consumes: `getStaffNationalHonors` from `../queries`; `member.nationalTeamHistory`, `member.nationalTeamId`, `getClubDisplay`, `getCountryDisplay`.

- [ ] **Step 1: Write the failing tests in `src/features/staff/StaffPage.test.tsx`**
  - Render `StaffMemberPage` for a coach who has both `clubHistory` and `nationalTeamHistory` (and an active `nationalTeamId`) plus a national team tournament honor (`winner` / `third_place`).
  - Assert the `History` table renders both club and national team rows with a link to `/national-teams/:id`, `Current` badge on active national team stint, and role label.
  - Assert the `International honors` card renders competition name, year, and placement.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/staff/StaffPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Update `StaffMemberPage.tsx`**
  - Build unified `StaffHistoryRow` array merging `member.clubHistory` and `member.nationalTeamHistory` (plus a leading current-season row if `member.nationalTeamId` is set and not yet in `nationalTeamHistory` for `season.id`), sorted newest season first.
  - Update History table `Club` column to `Team`, rendering `Flag` + national team name + subtle `National team` badge + link to `/national-teams/:id` for national team rows, and `ClubLogo` + link to `/clubs/:id` for club rows.
  - Render `International honors` card when `getStaffNationalHonors(game, member.id).length > 0`.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/features/staff/StaffPage.test.tsx`
  - Expected: PASS.

---

### Task 6: Show national team, honors, and filter on `StaffPage`

**Files:**
- Modify: `src/features/staff/StaffPage.tsx`
- Test: `src/features/staff/StaffPage.test.tsx`

**Interfaces:**
- Consumes: `getStaffNationalHonors`, `getStaffNationalTeamIds` from `../queries`; `getClubDisplay`, `getCountryDisplay`.

- [ ] **Step 1: Write the failing tests in `src/features/staff/StaffPage.test.tsx`**
  - Render `StaffPage` with a club coach, a national team coach (`clubId: null`, `nationalTeamId: 'nt:senior:eng'`, with an honor), and a true free agent (`clubId: null`, `nationalTeamId: null`).
  - Assert the national team coach displays `England` (linked to `/national-teams/nt:senior:eng`) instead of `Free agent`, while the free agent still displays `Free agent`.
  - Assert the honors column shows the trophy badge for the national team coach.
  - Assert filtering by `National team` combobox narrows to the national team coach and displays a removable active filter chip.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/staff/StaffPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Update `StaffPage.tsx`**
  - Rename `Club` column header to `Team`: render National Team (`Flag` + link to `/national-teams/:id`) when `member.nationalTeamId` is set, Club when `member.clubId` is set, and `Free agent` only when both are null.
  - Add `National team` `Combobox` filter, active filter chip, reset handling, and include national team names in search haystack.
  - Add `Honors` column displaying a compact trophy badge with count when `getStaffNationalHonors(game, member.id).length > 0` (else `—`).

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/features/staff/StaffPage.test.tsx`
  - Expected: PASS.

---

### Final Verification

- [ ] Run `npm run typecheck`
- [ ] Run `npm test` (full Vitest suite)
- [ ] Run `npm run lint`
