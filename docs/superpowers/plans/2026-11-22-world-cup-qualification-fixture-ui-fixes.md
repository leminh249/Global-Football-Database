# World Cup Qualification + International Fixture UI Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix AET/penalty display and add round labels + fixture search, while making WC intercontinental playoffs follow the 2022 confederation pairings and locking the verified 2022 qualification rules down with tests.

**Architecture:** Targeted changes only. Reuse `formatMatchScore`, `getMatchWinner`, `FixtureFilter`, and add one shared stage-label helper in `features/display.ts`. No rewrite of the approved compressed qualifier format.

**Tech Stack:** React 19, TypeScript, Zustand, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-22-world-cup-qualification-fixture-ui-fixes-design.md`

## Global Constraints

- Intercontinental playoff stays **single leg** (`leg: null`, neutral venue) — never add second legs or aggregate.
- Hosts stay **1–4** via `pickHostCount`; primary host is seeded into **Group A** position A1.
- Only nations with `active === true` (≥ `MIN_NT_SQUAD` = 21 called-up players and a keeper) enter WCQ groups.
- Stage labels stay in English, consistent with the existing app.
- Do not change `WORLD_CUP_SLOTS`, host selection, World Cup draw, or the approved single-season WCQ format.

## Review Focus

- Drawn knockout with shootout — competition fixtures and bracket must show `AET` / `X–Y pens`, not a bare draw.
- Four playoff teams with hosts in playoff confederations — pairings must be AFC↔CONMEBOL and CONCACAF↔OFC, never arbitrary cross-pairs, and host deduction must shift the candidate down one place.
- Inactive national teams (<21 called-up players) — must never appear in a WCQ group or qualified list.
- Both ties sharing `round: 1` — generic tie readers must not merge them; each tie keeps one fixture.
- Stage filter + text search — must compose with existing season/competition/week/club filters and keep pagination/empty state working.

---

### Task 1: Shared fixture stage labels

**Files:**
- Modify: `src/features/display.ts`
- Modify: `src/features/matches/MatchPage.tsx`, `src/features/competitions/CompetitionPage.tsx`, `src/features/competitions/KnockoutBracket.tsx` (replace local maps)
- Test: `src/features/display.test.ts` (create)

**Interfaces:**
- Produces: `getFixtureStageLabel(stage: FixtureStage | null): string | null` — `null` for `null`/`league_phase`.

- [ ] **Step 1: Write failing test for `getFixtureStageLabel`** asserting `'Group stage'`, `'Round of 16'`, `'Play-off'`, `'Final'`, and `null` for `null` and `league_phase`.
- [ ] **Step 2:** Run `npx vitest run src/features/display.test.ts` and confirm it fails (function missing).
- [ ] **Step 3:** Add `getFixtureStageLabel` to `src/features/display.ts` using the existing `FixtureStage` enum; replace the three local `STAGE_LABELS` maps with calls to it (keep their `ContinentalStage` extra `complete: 'Complete'` handling local to `CompetitionPage`).
- [ ] **Step 4:** Run the new test plus `npx vitest run src/features/matches/MatchPage.test.tsx src/features/competitions/KnockoutBracket.test.tsx` and confirm all pass.
- [ ] **Step 5:** Commit: `git commit -m "refactor: share fixture stage labels"`.

### Task 2: Show AET/penalties in competition fixtures and bracket

**Files:**
- Modify: `src/features/competitions/CompetitionPage.tsx:460-505`
- Modify: `src/features/competitions/KnockoutBracket.tsx:155-187`
- Test: `src/features/competitions/CompetitionPage.test.tsx`, `src/features/competitions/KnockoutBracket.test.tsx`

**Interfaces:**
- Consumes: `formatMatchScore(match, fixture)` from `src/features/matches/scoreFormat.ts`.

- [ ] **Step 1:** Write failing tests: a completed World Cup knockout fixture whose `Match` has `duration: 120` renders `AET`; one with penalty scores renders `4–3 pens`; bracket render shows `AET` on a single-leg extra-time tie.
- [ ] **Step 2:** Run those two test files and confirm the new assertions fail.
- [ ] **Step 3:** In `CompetitionPage.FixtureRow`, look up `season.matches[fixture.matchId]` and render `formatMatchScore(...).score` plus `.suffix` in place of the bare score/`FT` badge copy. In `KnockoutBracket.LegRow`, append `AET` when `match.duration === 120` and no shootout suffix is shown.
- [ ] **Step 4:** Run both test files and confirm pass.
- [ ] **Step 5:** Commit: `git commit -m "fix: show AET and penalties in competition fixtures"`.

### Task 3: Round labels and fixture search

**Files:**
- Modify: `src/features/queries.ts` (`FixtureFilter`, `getFilteredFixtures`)
- Modify: `src/features/matches/FixturesPage.tsx`
- Test: `src/features/queries.test.ts`, `src/features/matches/FixturesPage.test.tsx`

**Interfaces:**
- Consumes: `getFixtureStageLabel` from Task 1.
- Produces: `FixtureFilter.stage?: FixtureStage` and `FixtureFilter.search?: string` (case-insensitive token match against home/away display name and competition name).

- [ ] **Step 1:** Write failing tests: `getFilteredFixtures` filters by `stage` and by `search` (team name and competition name), composes with week/club, and shows stage label on an international-cup fixture row.
- [ ] **Step 2:** Run those two test files and confirm the new assertions fail.
- [ ] **Step 3:** Extend `FixtureFilter`/`getFilteredFixtures` with `stage` and `search`; add Stage/Round select and text input to `FixturesPage`, include both in active-filter chips and Clear all, pass them to `getFilteredFixtures`, and render `getFixtureStageLabel(fixture.stage)` on international-cup rows.
- [ ] **Step 4:** Run both test files and confirm pass.
- [ ] **Step 5:** Commit: `git commit -m "feat: filter fixtures by round and search"`.

### Task 4: 2022 intercontinental playoff pairings and winner resolution

**Files:**
- Modify: `src/sim/international/qualifiers.ts:363-422, 459-472`
- Test: `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: `getMatchWinner(match)` from `src/sim/match/knockout.ts`, `getWorldCupHostIds`, `rankConfederationQualifiers`.
- Produces: playoff fixtures keep `leg: null`, `stage: 'playoff'`, `round: 1 | 2` (tie index), and `cycle.playoffWinners` populated with the two winners.

- [ ] **Step 1:** Write failing tests: with the four default playoff confederations, the two ties are AFC–CONMEBOL and CONCACAF–OFC (set standings directly in the test), each tie has exactly one fixture, `round` values are 1 and 2, and `resolveWorldCupQualifiedTeams` includes both winners and fills `cycle.playoffWinners`.
- [ ] **Step 2:** Run `npx vitest run src/sim/international/qualifiers.test.ts` and confirm the new assertions fail.
- [ ] **Step 3:** Replace the full `rng.shuffle(playoffTeams)` with confederation-driven pairing: derive each candidate's confederation, pair AFC with CONMEBOL and CONCACAF with OFC (fallback to the old shuffle only when a pairing side is missing), use `rng.next()` solely to decide nominal home side, and assign tie index to `round`. Resolve winners with `getMatchWinner(match) ?? f.homeClubId` and write them to `cycle.playoffWinners`.
- [ ] **Step 4:** Run the qualifiers test file and confirm pass.
- [ ] **Step 5:** Commit: `git commit -m "fix: pair intercontinental playoffs per 2022 rules"`.

### Task 5: Lock down 2022 qualification invariants

**Files:**
- Test only: `src/sim/international/qualifiers.test.ts`, `src/sim/international/tournaments.test.ts` (or new `worldCup2022Rules.test.ts`)

- [ ] **Step 1:** Write failing-free (characterisation) tests asserting: `WORLD_CUP_SLOTS` totals 31 direct/half slots + hosts; hosts are 1–4, all from the top-80 of one confederation and within its top 6; `resolveWorldCupQualifiedTeams` returns 32 unique active nations including every host; every WCQ group member is active with `squadPlayerIds.length >= 21`; the World Cup draw places all hosts in the first groups (primary host first, i.e. Group A) and respects the one-per-confederation / max-two-UEFA constraint.
- [ ] **Step 2:** Run the test files and confirm all pass (these document already-correct behaviour).
- [ ] **Step 3:** Commit: `git commit -m "test: lock down 2022 World Cup qualification rules"`.

### Task 6: Full verification

- [ ] **Step 1:** Run `npm run typecheck`, `npm run lint`, and `npm test`.
- [ ] **Step 2:** Confirm no new failures; record the three pre-existing failures (2 performance budget, 1 international integration timeout) as unchanged baseline.
- [ ] **Step 3:** Report results; do not commit baseline failures as fixes.
