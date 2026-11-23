# Multi-Round WCQ, Continental Cup Qualification & Best-Ranked Tables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade World Cup Qualification to a 2-round confederation format modeled on 2022 WCQ that also serves as continental championship qualification, fix cross-group and host-slot logic flaws, and add best-ranked cross-group tables (best runners-up / best 3rd-placed teams) to WCQ and 24-team tournaments including FIFA U-20 World Cup.

**Architecture:** Keep the existing 6 `competition:wcq-*` IDs and extend `InternationalCycleState` with optional multi-round state (`qualifierStage`, `qualifierRound1Groups`, `qualifierRound1Standings`, `qualifierRound2Groups`, `qualifierRound2Standings`, `qualifierDirectQualified`, `qualifierPlayoffCandidate`, `continentalQualifiers`). Introduce a pure `src/sim/international/crossGroup.ts` module for fair PPG-normalized cross-group ranking, wire reactive Round 1 → Round 2 progression in `advanceWeek`, feed `continentalQualifiers` into `tournaments.ts`, and render round views, knockout play-off brackets, and best-ranked cross-group tables in `CompetitionPage.tsx`.

**Tech Stack:** TypeScript, React, Vitest, Testing Library, Vite.

**Spec:** `docs/superpowers/specs/2026-11-23-wcq-multi-round-continental-design.md`

## Global Constraints

- Only active senior national teams (`tier === 'senior' && active && !SANCTIONED_COUNTRIES.has(countryId)`) with enough eligible players to call up participate in WCQ; Russia (`country:rus`) remains excluded.
- World Cup hosts still play WCQ Round 1 to earn their continental cup berth on the pitch, and are skipped when awarding non-host World Cup slots (Round 2 / direct / play-off) so their WCQ berth passes to the next eligible team.
- Both biennial editions of AFCON and CONCACAF Gold Cup within a World Cup cycle draw from the most recent completed WCQ cycle's `continentalQualifiers`.
- Existing FIFA calendar constants (`INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]`, `SEASON_WEEKS = 34`) and 32-team World Cup / 24-team U-20 World Cup sizes remain unchanged.
- All new fields on `InternationalCycleState` and `Fixture` are optional so existing saved careers load cleanly.

## Review Focus

- **Unequal group sizes (e.g. 5-team vs 6-team groups):** Cross-group comparison must rank by points-per-game (PPG), then GD/game, then GF/game, so a 6-team group team does not unfairly beat a 5-team group team by playing 2 extra matches — covered by Task 1 tests.
- **WC host finishing in Round 1 top spots:** If an AFC/UEFA/CAF/CONCACAF host finishes 1st in its Round 1 group, it keeps its continental cup qualification while its WC direct/Round 2 spot passes to the next eligible non-host team without losing a World Cup slot — covered by Task 3 tests.
- **Sparse active-nation worlds (e.g. 60 active nations total):** Confederations with fewer active teams than full FIFA membership must scale group counts cleanly and fall back to 1 round when too few teams exist for a meaningful Round 2 — covered by Task 3 tests.
- **Round 1 → Round 2 standings isolation:** Completing Round 2 group matches must never mix with archived Round 1 standings, and `applyMatchResult` must not corrupt Round 2 tables if any stale Round 1 fixture is re-checked — covered by Task 2 & Task 3 tests.
- **24-team 6-group tournament UI (FIFA U-20 World Cup, Euro, Asian Cup, AFCON):** Group tables must show `Qualified` for the 4 advancing 3rd-place teams (not `—`) alongside the dedicated Best Third-Placed Teams table — covered by Task 5 tests.

---

### Task 1: Cross-Group Fair Ranking Helper (`crossGroup.ts`)

**Files:**
- Create: `src/sim/international/crossGroup.ts`
- Test: `src/sim/international/crossGroup.test.ts`

**Interfaces:**
- Produces:
  - `export interface BestRankedRow extends Standing { group: string; ppg: number; gdPerGame: number; gfPerGame: number; qualified: boolean; excluded: boolean }`
  - `export function sortCrossGroupStandings(rows: readonly Standing[]): Standing[]`
  - `export function getBestRankedTierRows(standings: readonly Standing[], tierIndex: number, qualifyingCount: number, excludedTeamIds?: ReadonlySet<NationalTeamId>): BestRankedRow[]`
  - `export function rankTeamsByGroupTier(standings: readonly Standing[]): NationalTeamId[]`

- [ ] **Step 1: Write the failing tests in `src/sim/international/crossGroup.test.ts`**
  - Test `sortCrossGroupStandings`: a team with 12 pts in 5 games (2.4 PPG) ranks above a team with 13 pts in 6 games (2.17 PPG); when played counts are equal (e.g. 3 games each), falls back cleanly to Pts → GD → GF → `clubId`.
  - Test `getBestRankedTierRows`: given 6 groups of 4 (like FIFA U-20 World Cup), `tierIndex = 2, qualifyingCount = 4` returns 6 rows sorted best-to-worst with top 4 `qualified: true` and bottom 2 `qualified: false`.
  - Test `getBestRankedTierRows` with `excludedTeamIds` (e.g. WC host finishing 2nd): host row is marked `excluded: true, qualified: false`, and the next eligible runner-up gets `qualified: true` so exactly `qualifyingCount` non-excluded teams qualify.
  - Test `rankTeamsByGroupTier`: all group winners ranked fairly by PPG, then all runners-up ranked fairly by PPG, then 3rd-place teams, etc., with no duplicates.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/crossGroup.test.ts`
  - Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/international/crossGroup.ts`**
  - Implement `sortCrossGroupStandings`, `getBestRankedTierRows`, and `rankTeamsByGroupTier` using `sortStandings` within each group and PPG → GD/game → GF/game → Pts → GD → GF → `clubId` across groups. Handle `played === 0` safely (PPG = 0).

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/sim/international/crossGroup.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/crossGroup.ts src/sim/international/crossGroup.test.ts`
  - `git commit -m "feat(international): add PPG-normalized cross-group ranking helper"`

---

### Task 2: Domain Types & Standings Isolation (`types.ts` & `apply.ts`)

**Files:**
- Modify: `src/domain/types.ts` (`InternationalCycleState`, `Fixture`)
- Modify: `src/sim/season/apply.ts` (guard `wcqRound` standings updates)
- Test: `src/sim/season/apply.test.ts`

**Interfaces:**
- Produces on `InternationalCycleState`:
  - `qualifierStage?: Record<CompetitionId, 'round1' | 'round2' | 'playoff' | 'complete'>`
  - `qualifierRound1Groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>`
  - `qualifierRound1Standings?: Record<CompetitionId, Standing[]>`
  - `qualifierRound2Groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>`
  - `qualifierRound2Standings?: Record<CompetitionId, Standing[]>`
  - `qualifierDirectQualified?: Partial<Record<Confederation, NationalTeamId[]>>`
  - `qualifierPlayoffCandidate?: Partial<Record<Confederation, NationalTeamId>>`
  - `continentalQualifiers?: Partial<Record<Confederation, NationalTeamId[]>>`
- Produces on `Fixture`:
  - `wcqRound?: 1 | 2`

- [ ] **Step 1: Write failing test in `src/sim/season/apply.test.ts`**
  - Test that when `fixture.wcqRound === 1` and `state.internationalCycle.qualifierStage[compId] === 'round2'`, `applyMatchResult` does not mutate Round 2 `season.standings[compId]`.
  - Test that when `fixture.wcqRound === 2` and `stage === 'group_stage'`, `applyMatchResult` updates `season.standings[compId]` normally.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/season/apply.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Update `src/domain/types.ts` and `src/sim/season/apply.ts`**
  - Add the optional fields to `InternationalCycleState` and `wcqRound?: 1 | 2` to `Fixture`.
  - In `applyMatchResult`, when updating `season.standings[fixture.competitionId]`, skip if `fixture.wcqRound === 1` and `state.internationalCycle?.qualifierStage?.[fixture.competitionId]` is `'round2' | 'playoff' | 'complete'`.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/sim/season/apply.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/domain/types.ts src/sim/season/apply.ts src/sim/season/apply.test.ts`
  - `git commit -m "feat(domain): add multi-round WCQ state fields and standings isolation"`

---

### Task 3: Multi-Round 2022-Style WCQ Engine & Continental Qualification (`qualifiers.ts` & `advance.ts`)

**Files:**
- Modify: `src/sim/international/qualifiers.ts`
- Modify: `src/sim/season/advance.ts`
- Modify: `src/sim/international/index.ts`
- Test: `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: `sortCrossGroupStandings`, `getBestRankedTierRows`, `rankTeamsByGroupTier` from `./crossGroup`
- Produces (exported from `qualifiers.ts` and re-exported from `index.ts`):
  - `export function advanceWorldCupQualifiers(state: GameState, season: Season, completedWeek: number, rng: Rng): void`
  - `export interface QualifierStatusDetail { wcStatus: 'host' | 'qualified' | 'round2' | 'playoff' | null; continentalQualified: boolean; continentalLabel: string | null }`
  - `export function getQualifierDetailedStatuses(state: GameState, season: Season, competitionId: CompetitionId, round?: 1 | 2): Map<NationalTeamId, QualifierStatusDetail>`
  - `export interface WcqBestRankedSpec { title: string; tierIndex: number; qualifyingCount: number; qualificationLabel: string; excludedTeamIds: ReadonlySet<NationalTeamId> }`
  - `export function getWcqBestRankedSpec(state: GameState, competitionId: CompetitionId, round: 1 | 2): WcqBestRankedSpec | null`
  - Preserves existing exported signatures: `initializeWorldCupQualifiersForSeason`, `getQualifierTeamStatuses`, `areConfederationQualifiersComplete`, `isWorldCupQualificationComplete`, `scheduleIntercontinentalPlayoffs`, `recordIntercontinentalPlayoffWinners`, `resolveWorldCupQualifiedTeams`, `syncQualifierStandingsToCycle`, `getWorldCupHostIds`, `getConfederationDirectSlots`, `selectWorldCupHosts`.

- [ ] **Step 1: Write failing tests in `src/sim/international/qualifiers.test.ts`**
  - Update the host-exclusion test to assert the new rule: WC host(s) **do** play WCQ Round 1 (to compete for continental qualification) while remaining excluded from Russia (`country:rus`), and non-active teams are excluded.
  - Add full 3-season cycle test (2027/28 → 2028/29 → 2029/30 for WC 2030, with all 210 non-sanctioned nations active):
    - Assert AFC progresses Round 1 (8 groups) → Round 2 (2 groups of 6) → AFC single-leg 4th-round play-off → 4 direct + 1 intercontinental play-off candidate, and records top 24 in `cycle.continentalQualifiers.AFC`.
    - Assert UEFA progresses Round 1 (10 groups) → Round 2 Play-offs (3 paths of 4, SF + Final) → 13 direct (adjusted for co-hosts) and records top 24 in `cycle.continentalQualifiers.UEFA`.
    - Assert CAF progresses Round 1 (10 groups) → Round 2 Play-offs (5 two-legged ties) → 5 direct and records top 24 in `cycle.continentalQualifiers.CAF`.
    - Assert CONCACAF progresses Round 1 (6 groups, single RR) → Round 2 Octagonal (1 group of 8, double RR) → 3 direct + 1 intercontinental play-off candidate and records top 16 in `cycle.continentalQualifiers.CONCACAF`.
    - Assert CONMEBOL plays 10-team double RR (18 matchdays) → 4 direct + 1 intercontinental play-off candidate.
    - Assert OFC progresses Round 1 (2 groups) → Round 2 Knockout (SF + Final) → 1 intercontinental play-off candidate and records top 8 in `cycle.continentalQualifiers.OFC`.
    - Assert `resolveWorldCupQualifiedTeams` returns exactly 32 unique active teams including all WC hosts, and if a WC host finishes top of its Round 1 group, its WC slot passes to the next eligible non-host team.
  - Add sparse-world test (60 active nations) verifying clean scaling and completion before Week 25 with 32 unique WC teams.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/qualifiers.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement multi-round WCQ in `src/sim/international/qualifiers.ts`, wire `advanceWorldCupQualifiers` in `src/sim/season/advance.ts`, and re-export in `src/sim/international/index.ts`**
  - Include active WC hosts in Round 1 groups (so they compete for continental cups); exclude WC hosts when picking Round 2 / direct / play-off WC slots.
  - Scale group counts cleanly for any active team count (`AFC`: up to 8 groups of 5–6; `UEFA`: up to 10 groups of 5–6; `CAF`: up to 10 groups of 5–6; `CONCACAF`: up to 6 groups of 5–6 single RR; `CONMEBOL`: 1 league; `OFC`: 2 groups). Fall back to single-round group stage if a confederation has too few active teams for a 2nd round or during the compressed 2025/26 cycle.
  - In `advanceWorldCupQualifiers`, run after each FIFA break week (`INTERNATIONAL_BREAK_WEEKS`): archive Round 1 standings, record `cycle.continentalQualifiers[conf]`, schedule Round 2 groups or knockout ties into upcoming break slots (all completing ≤ Season 2 Week 14), and finalize `qualifierDirectQualified` / `qualifierPlayoffCandidate` on completion.
  - Preserve `continentalQualifiers` across cycle resets in `ensureCycleState` (just like `u20Qualifiers`).
  - Update `areConfederationQualifiersComplete` to check that all confederations have reached `'complete'` (or have no incomplete WCQ fixtures and no pending Round 2).

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run src/sim/international/qualifiers.test.ts src/sim/international/integration.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/qualifiers.ts src/sim/international/qualifiers.test.ts src/sim/season/advance.ts src/sim/international/index.ts`
  - `git commit -m "feat(international): implement 2-round WCQ and continental qualification"`

---

### Task 4: Wire Continental Cup Selection to WCQ Qualifiers (`tournaments.ts`)

**Files:**
- Modify: `src/sim/international/tournaments.ts`
- Test: `src/sim/international/tournaments.test.ts`

**Interfaces:**
- Consumes: `state.internationalCycle.continentalQualifiers` populated by Task 3, and `getBestRankedTierRows` from `./crossGroup`.
- Produces: `selectParticipants` uses `continentalQualifiers` for `kind === 'continental'` (Euro, Asian Cup, AFCON, Gold Cup, OFC Nations Cup, plus CONCACAF guests for Copa América), with FIFA rank fallback for any missing/deactivated slots. Also aligns 6-group 3rd-place advancement in `advanceSummerTournamentStages` to use `getBestRankedTierRows`.

- [ ] **Step 1: Write failing tests in `src/sim/international/tournaments.test.ts`**
  - Test that when `state.internationalCycle.continentalQualifiers.AFC` contains 24 specific teams (including lower-ranked teams that overperformed in WCQ), `initializeSummerTournaments` for an Asian Cup year (`summerYear = 2027`) selects those exact 24 teams instead of blindly picking top-24 FIFA rank.
  - Test that biennial AFCON (`summerYear = 2027` and `summerYear = 2029`) and Gold Cup both reuse `continentalQualifiers` across both odd years until the next WCQ updates it.
  - Test that Copa América fills CONCACAF guest slots from `continentalQualifiers.CONCACAF` first.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/tournaments.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Update `src/sim/international/tournaments.ts`**
  - In `selectParticipants` for `spec.kind === 'continental'`, prioritize active teams from `state.internationalCycle?.continentalQualifiers?.[spec.confederation]` (and `continentalQualifiers?.[spec.allowGuestsFrom]` for guests), then backfill with remaining active confederation teams by FIFA rank if needed.
  - In `advanceSummerTournamentStages` for `numGroups === 6`, use `getBestRankedTierRows(standings, 2, 4)` so backend and UI share the exact same 3rd-place ranking logic.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/sim/international/tournaments.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/tournaments.ts src/sim/international/tournaments.test.ts`
  - `git commit -m "feat(international): qualify continental cups from WCQ results"`

---

### Task 5: Best-Ranked Cross-Group Tables & Multi-Round WCQ UI (`CompetitionPage.tsx`)

**Files:**
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Test: `src/features/competitions/CompetitionPage.test.tsx`

**Interfaces:**
- Consumes: `getBestRankedTierRows` from `../../sim/international/crossGroup`, `getQualifierDetailedStatuses` and `getWcqBestRankedSpec` from `../../sim/international`.

- [ ] **Step 1: Write failing UI tests in `src/features/competitions/CompetitionPage.test.tsx`**
  - Test **FIFA U-20 World Cup** (6 groups of 4):
    - Renders `"Best third-placed teams"` card listing all 6 third-placed teams with their Group, P, W, D, L, GD, Pts, and Status (`Qualified` for top 4, `—` for bottom 2).
    - The 4 advancing 3rd-placed teams also show `Qualified` in their respective Group A–F tables (fixing the old `index < 2` hard-code).
  - Test **UEFA Euro / AFC Asian Cup / AFCON** (6 groups of 4): also renders `"Best third-placed teams"` card.
  - Test **WCQ AFC** with Round 1 + Round 2 data:
    - Shows Round 1 / Round 2 toggle (defaulting to the active round), displays `"Best runners-up"` table in Round 1, displays both World Cup and `Asian Cup` status badges, and renders `KnockoutBracket` when play-off fixtures exist.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Update `src/features/competitions/CompetitionPage.tsx`**
  - Add a reusable `BestRankedTableCard` helper component (rendering Pos, Nation, Grp, P, W, D, L, GD, Pts, PPG when group sizes differ, Status).
  - For 6-group tournaments (`competition.id === 'competition:fifa-u20-world-cup'`, `competition:uefa-euro`, `competition:afc-asian-cup`, `competition:caf-afcon` when `groupKeys.length === 6`), compute `bestThirdRows = getBestRankedTierRows(allStandings, 2, 4)`, mark those 4 `clubId`s as `Qualified` in the group table Status column, and render `BestRankedTableCard` right below the group tables.
  - For `isConfedQualifier`:
    - Read Round 1 archived standings (`game.internationalCycle?.qualifierRound1Standings?.[competition.id]`) and Round 2 standings (`season.standings[competition.id]` / `qualifierRound2Standings`) and render a clean Round 1 / Round 2 selector when both rounds exist.
    - Render detailed dual badges from `getQualifierDetailedStatuses` (`World Cup`, `Round 2`, `Play-off`, `Host`, and continental badge `Asian Cup` / `Euro` / `AFCON` / `Gold Cup` / `OFC Cup`).
    - Render `BestRankedTableCard` using `getWcqBestRankedSpec` whenever cross-group ranking applies.
    - Render `KnockoutBracket` when the WCQ competition has knockout fixtures (`semi_final`, `final`, `playoff`).

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/features/competitions/CompetitionPage.tsx src/features/competitions/CompetitionPage.test.tsx`
  - `git commit -m "feat(ui): add best-ranked cross-group tables and multi-round WCQ view"`

---

### Task 6: Full Regression Verification & Build Check

**Files:**
- None (verification only; fix any test regressions if discovered).

- [ ] **Step 1: Run full test suite**
  - Run: `npm test`
  - Expected: All test files pass with 0 failures.

- [ ] **Step 2: Run TypeScript check and production build**
  - Run: `npm run build`
  - Expected: Clean build with 0 TypeScript or Vite errors.
