# Youth League 8-Group Stage, 2-Legged Knockout, and Dynamic Seasonal Rotation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform youth continental competitions across all 6 confederations into an 8-group (or 4-group for OFC) double round-robin tournament followed by a 2-legged knockout (with a 1-legged final), featuring dynamic seasonal qualification based on domestic league results.

**Architecture:** Extend domain types with `'group_stage'` and `group` identifiers. Update confederation pyramid configs and seed data for expanded 32/16 club counts. Implement dynamic domestic slot selection with defending champion priority in `src/sim/schedule/youth.ts`. Generate double round-robin group fixtures across weeks 3, 5, 7, 9, 11, 13, track group standings, and advance top 2 per group into 2-legged knockout ties (R16/QF/SF) and single-leg Final. Update `CompetitionPage.tsx` to render multi-group tables alongside the knockout bracket.

**Tech Stack:** TypeScript, React 19, Zustand, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-10-youth-league-group-stage-and-rotation-design.md`

## Global Constraints

- 5 confederations (UEFA, CONMEBOL, CONCACAF, AFC, CAF) must field 32 clubs across 8 groups (A–H) of 4.
- OFC must field 16 clubs across 4 groups (A–D) of 4.
- Group stage fixtures must be double round-robin (6 matchdays per group) played on weeks `[3, 5, 7, 9, 11, 13]`.
- Knockout rounds before the final must be 2 legs with aggregate score resolution and penalty shootout tie-breaker if tied.
- The Final must be a single match.
- Qualification in season 2+ must dynamically pull from previous season's domestic league standings so that participating teams vary from season to season.
- Youth league matches must continue to field exclusively U19 squad players.
- All existing tests must remain green without regressions.

## Review Focus

- OFC has only 24 tier-1 clubs in the database: ensure exactly 16 are selected (8 NZL + 8 FIJ) without index out-of-bounds or group overflow.
- Group stage draw: ensure 4 clubs per group with home/away balance across 6 rounds.
- Knockout seeding: ensure group winners are paired with group runners-up and cannot meet their group runner-up in the first knockout stage.
- 2-legged ties: second leg must evaluate the first leg score, compute aggregate, and execute extra-time/penalties when aggregate is tied.
- Multi-season rollover: verify that clubs changing domestic league positions alters the youth league participant list across consecutive seasons.

---

### Task 1: Domain Types and Confederation Pyramid Seed Configuration

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/sim/schedule/continental.ts`
- Modify: `src/data/seed/competitions.json`
- Test: `src/sim/schedule/continental.test.ts`

**Interfaces:**
- `FixtureStage` includes `'group_stage'`
- `Fixture` has optional `group?: string`
- `Standing` has optional `group?: string`
- `CONFEDERATION_PYRAMIDS`:
  - `youthClubCount`: 32 for UEFA, CONMEBOL, CONCACAF, AFC, CAF; 16 for OFC
- `src/data/seed/competitions.json`:
  - `teamCount`: 32 for UEFA, CONMEBOL, CONCACAF, AFC, CAF youth leagues; 16 for OFC

- [ ] **Step 1: Write failing tests for pyramid configurations and types**
Add test in `src/sim/schedule/continental.test.ts` checking that `CONFEDERATION_PYRAMIDS` specifies `youthClubCount === 32` for UEFA, CONMEBOL, CONCACAF, AFC, CAF, and `youthClubCount === 16` for OFC.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx vitest run src/sim/schedule/continental.test.ts`
Expected: FAIL due to previous club counts (16/8).

- [ ] **Step 3: Update `src/domain/types.ts`, `src/sim/schedule/continental.ts`, and `src/data/seed/competitions.json`**
- In `src/domain/types.ts`: add `'group_stage'` to `FixtureStage`, add `group?: string` to `Fixture` and `Standing`.
- In `src/sim/schedule/continental.ts`: update `youthClubCount` for all 6 pyramids.
- In `src/data/seed/competitions.json`: update `teamCount` for all 6 youth competitions.

- [ ] **Step 4: Run tests to verify they pass**
Run: `npx vitest run src/sim/schedule/continental.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add src/domain/types.ts src/sim/schedule/continental.ts src/data/seed/competitions.json src/sim/schedule/continental.test.ts
git commit -m "feat(youth): update pyramid configs and types for 32/16 club youth leagues"
```

---

### Task 2: Dynamic Domestic Slot Qualification and Seasonal Rotation

**Files:**
- Modify: `src/sim/schedule/youth.ts`
- Test: `src/sim/schedule/youth.test.ts`

**Interfaces:**
- `CONFEDERATION_YOUTH_SLOTS`: Record mapping confederation leagues to their youth slots.
- `selectConfederationYouthClubs(config, state, season, previousSeason?)`: Returns 32 (or 16) `ClubId`s:
  - Uses `previousSeason.standings[leagueId]` when available to pick top finishers.
  - Automatically qualifies defending youth champion from previous season.
  - Fallback to reputation for initial season.

- [ ] **Step 1: Write failing test for dynamic qualification and seasonal rotation**
Add test in `src/sim/schedule/youth.test.ts` verifying:
1. Initial season selects 32 clubs for UEFA and 16 clubs for OFC according to domestic league allocations.
2. In season 2 (with previous season domestic standings provided where some clubs moved up and down), the qualified youth clubs reflect the new domestic standings, rotating participants.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx vitest run src/sim/schedule/youth.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement dynamic youth club selection in `src/sim/schedule/youth.ts`**
- Define domestic slot quotas per league for all 6 confederations.
- Implement ranking based on previous season league standings, with defending champion reservation.
- Ensure exact counts (32 for 5 confederations, 16 for OFC) without duplicate clubs.
- Update `initializeYouthLeague(state, rng)` to pass `previousSeason` if present in `state.seasons`.

- [ ] **Step 4: Run tests to verify they pass**
Run: `npx vitest run src/sim/schedule/youth.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add src/sim/schedule/youth.ts src/sim/schedule/youth.test.ts
git commit -m "feat(youth): implement dynamic domestic slot qualification and seasonal rotation"
```

---

### Task 3: Group Stage Scheduling, Standings Initialization, and Result Application

**Files:**
- Modify: `src/sim/schedule/youth.ts`
- Modify: `src/sim/season/apply.ts`
- Test: `src/sim/schedule/youth.test.ts`
- Test: `src/sim/season/standings.test.ts`

**Interfaces:**
- `YOUTH_GROUP_WEEKS`: `[3, 5, 7, 9, 11, 13]`
- `initializeYouthLeague`:
  - Divides 32 clubs into 8 groups (A to H) of 4 (or 16 clubs into 4 groups A to D of 4 for OFC).
  - Creates 6 double round-robin fixtures per group with `stage = 'group_stage'` and `group = 'A' | ...`.
  - Initializes `season.standings[youthLeagueId]` with standings tagged with `group`.
  - Sets `season.continentalStages[youthLeagueId] = 'group_stage'`.
- `applyMatchResult`:
  - Applies match results to `season.standings` when `fixture.stage === 'group_stage'`.

- [ ] **Step 1: Write failing tests for group stage generation and standings update**
Add tests in `src/sim/schedule/youth.test.ts`:
1. Verify UEFA Youth League generates 8 groups (A–H) of 4 clubs, each group having 12 fixtures across weeks 3, 5, 7, 9, 11, 13 (48 group fixtures total).
2. Verify OFC Youth League generates 4 groups (A–D) of 4 clubs (24 group fixtures total).
3. Verify `season.standings[youthLeagueId]` contains 32 entries tagged with groups A through H.
4. Verify simulating a group match updates the corresponding club's standings row.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx vitest run src/sim/schedule/youth.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement group generation and standings logic**
- Implement `generateYouthGroupFixtures(season, competitionId, clubIds, groupCount, rng)`.
- Implement `createYouthStandings(competitionId, groupMap)`.
- Update `applyMatchResult` in `src/sim/season/apply.ts` to include `fixture.stage === 'group_stage'`.

- [ ] **Step 4: Run tests to verify they pass**
Run: `npx vitest run src/sim/schedule/youth.test.ts src/sim/season/standings.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add src/sim/schedule/youth.ts src/sim/season/apply.ts src/sim/schedule/youth.test.ts src/sim/season/standings.test.ts
git commit -m "feat(youth): generate 8-group double round-robin fixtures and track group standings"
```

---

### Task 4: Two-Legged Knockout Progression and Single-Match Final

**Files:**
- Modify: `src/sim/schedule/youth.ts`
- Test: `src/sim/schedule/youth.test.ts`

**Interfaces:**
- `YOUTH_KNOCKOUT_WEEKS`:
  - 8-group (32 clubs):
    - `round_of_16`: `[16, 18]`
    - `quarter_final`: `[21, 23]`
    - `semi_final`: `[26, 28]`
    - `final`: `32` (single match)
  - 4-group (16 clubs / OFC):
    - `quarter_final`: `[21, 23]`
    - `semi_final`: `[26, 28]`
    - `final`: `32` (single match)
- `advanceYouthLeague(state, rng)`:
  - Week 13: Top 2 from each group advance.
    - 8 groups: pairs group winners with runners-up (avoiding same group) into 2-legged Round of 16 ties. Runner-up hosts Leg 1.
    - 4 groups: pairs group winners with runners-up into 2-legged Quarter-finals ties.
  - Week 18: Resolves R16 2-legged ties (aggregate score + penalties in Leg 2 if tied), generates 2-legged QF ties.
  - Week 23: Resolves QF 2-legged ties, generates 2-legged SF ties.
  - Week 28: Resolves SF 2-legged ties, generates single-leg Final tie.
  - Week 32: Marks stage as `'complete'`.

- [ ] **Step 1: Write failing test for 2-legged knockout progression**
Add tests in `src/sim/schedule/youth.test.ts` verifying:
1. Transition from group stage to Round of 16 at Week 13 (top 2 from each group).
2. Two-legged ties for R16, QF, SF with leg 1 and leg 2 fixtures.
3. Tie resolution: aggregate score winner advances; if tied, penalty shootout resolves winner.
4. Single-match Final at week 32.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx vitest run src/sim/schedule/youth.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement 2-legged knockout progression in `src/sim/schedule/youth.ts`**
- Implement `advanceYouthLeague` supporting 2-legged ties:
  - Pairing group winners vs runners-up for Round of 16 (or QF for OFC).
  - Calculating aggregate scores from Leg 1 and Leg 2.
  - Using `simulatePenaltyShootout` when aggregate scores are level.
  - Scheduling next 2-legged round and single-leg final.

- [ ] **Step 4: Run tests to verify they pass**
Run: `npx vitest run src/sim/schedule/youth.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add src/sim/schedule/youth.ts src/sim/schedule/youth.test.ts
git commit -m "feat(youth): implement 2-legged knockout progression and single-leg final"
```

---

### Task 5: Competition UI Group Tables and Knockout Display

**Files:**
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Test: `src/features/competitions/CompetitionPage.test.tsx`

**Interfaces:**
- In `TablePanel`:
  - When `competition.type === 'youth'`:
    - Renders Group Tables grid: Group A through Group H (or A through D for OFC), each with rank, club logo/name, P, W, D, L, GF, GA, GD, Pts, Form. Top 2 marked with qualification badges.
    - Below group tables, renders `<KnockoutBracket game={game} season={season} competitionId={competition.id} />`.

- [ ] **Step 1: Write failing test for Youth League UI rendering**
Add test in `src/features/competitions/CompetitionPage.test.tsx` checking that viewing a youth competition renders the group tables (Group A through Group H) and the knockout bracket.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Update `src/features/competitions/CompetitionPage.tsx`**
- Implement `YouthGroupsView` inside `TablePanel`:
  - Partition `season.standings[competition.id]` by `standing.group`.
  - Render each group in a card with standings table and qualification badges.
  - Render `<KnockoutBracket />` underneath.

- [ ] **Step 4: Run tests to verify they pass**
Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add src/features/competitions/CompetitionPage.tsx src/features/competitions/CompetitionPage.test.tsx
git commit -m "feat(ui): display youth group stage tables and knockout bracket"
```

---

### Task 6: Full Integration, Multi-Season Career Test, and Build Verification

**Files:**
- Modify: `src/sim/season/offseason.ts`
- Test: `src/test/fullCareer.test.ts`
- Test: `src/test/batchSimulation.test.ts`

**Interfaces:**
- Pass `previousSeason` to `initializeYouthLeague` during offseason rollover in `src/sim/season/offseason.ts`.
- Full career simulation runs through multiple seasons smoothly without errors, with youth leagues playing groups + 2-leg knockouts every season.

- [ ] **Step 1: Verify offseason passes `previousSeason` to `initializeYouthLeague`**
Update `src/sim/season/offseason.ts` so `initializeYouthLeague(game, createRng(...), previousSeason)` is properly called.

- [ ] **Step 2: Run full career tests**
Run: `npx vitest run src/test/fullCareer.test.ts src/test/batchSimulation.test.ts`
Expected: PASS.

- [ ] **Step 3: Run full project test suite**
Run: `npm test`
Expected: All test suites PASS (0 failures).

- [ ] **Step 4: Run typecheck and production build**
Run: `npm run build`
Expected: Clean build with zero TypeScript or Vite errors.

- [ ] **Step 5: Commit**
```bash
git add src/sim/season/offseason.ts src/test/fullCareer.test.ts src/test/batchSimulation.test.ts
git commit -m "feat(youth): complete multi-season integration and build verification"
```
