# International Knockout Bracket Seeding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align knockout bracket generation across all international tournaments (8, 6, 4, 3, and 2 groups) with FIFA World Cup / UEFA Euro opposite-half seeding so same-group teams cannot meet in Round 1 or Round 2 of knockout.

**Architecture:** Extract pure bracket-building functions (including UEFA's official 15-combination third-place lookup table) into `src/sim/international/knockoutBracket.ts`, unit-test every bracket size and all 15 combinations exhaustively, and wire `advanceSummerTournamentStages` in `src/sim/international/tournaments.ts` to call them.

**Tech Stack:** TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-international-knockout-brackets-design.md`

## Global Constraints

- Applies to all international tournaments advancing through `advanceSummerTournamentStages` (World Cup, 6 senior continental cups, U-20 World Cup, U-19/U-20 continental championships, and regional cups).
- `knockoutBracket.ts` must remain pure and deterministic (no `GameState`/`Season` mutation, no RNG).
- Do not change group-stage rules, `getBestRankedTierRows`, or `KnockoutBracket.tsx`.

## Review Focus

- **All 15 UEFA third-place combinations (`C(6,4) = 15`):** Every combination must produce 8 pairs, 16 distinct teams, and 0 same-group R16 rematches (pinned in Task 1).
- **Non-standard/sparse third-place input:** If `qualifiedThirds` contains fewer than 4 entries or unexpected group letters, `build24TeamBracket` must fall back safely without throwing or returning `undefined` team IDs (pinned in Task 1).
- **3-group `bestRunner` from Group A vs B vs C:** All 3 cases must yield 0 same-group Semi-Finals and 4 distinct teams (pinned in Task 1).
- **Adjacent-pair progression alignment:** Tie order returned by each builder must match `advanceSummerTournamentStages`'s adjacent-pair advancement (`results[0] vs results[1]`, `results[2] vs results[3]`, ...) so opposite halves genuinely never meet before the Final (pinned in Tasks 1 & 2).
- **End-to-end tournament completion:** World Cup, Euro, and Gold Cup must still complete cleanly from group stage through Final & 3rd-place match without regressions (pinned in Task 2).

---

### Task 1: Pure `knockoutBracket.ts` Module & Exhaustive Unit Tests

**Files:**
- Create: `src/sim/international/knockoutBracket.ts`
- Test: `src/sim/international/knockoutBracket.test.ts`

**Interfaces:**
- Consumes: `NationalTeamId`, `Standing` from `../../domain/types`
- Produces:
  - `export interface QualifiedThird { group: string; teamId: NationalTeamId }`
  - `export function buildWorldCup32Bracket(sortedGroups: readonly Standing[][]): Array<[NationalTeamId, NationalTeamId]>`
  - `export function build24TeamBracket(sortedGroups: readonly Standing[][], qualifiedThirds: readonly QualifiedThird[]): Array<[NationalTeamId, NationalTeamId]>`
  - `export function build16TeamBracket(sortedGroups: readonly Standing[][]): Array<[NationalTeamId, NationalTeamId]>`
  - `export function build12TeamBracket(sortedGroups: readonly Standing[][], bestRunner: QualifiedThird): Array<[NationalTeamId, NationalTeamId]>`
  - `export function build2GroupBracket(sortedGroups: readonly Standing[][]): Array<[NationalTeamId, NationalTeamId]>`

- [ ] **Step 1: Write failing tests in `src/sim/international/knockoutBracket.test.ts`**

Write tests verifying:
1. `buildWorldCup32Bracket`: returns exact FIFA opposite-half R16 pairs (`[1A,2B], [1C,2D], [1E,2F], [1G,2H], [1B,2A], [1D,2C], [1F,2E], [1H,2G]`) and verifies that for every group A–H, 1st and 2nd are in opposite halves (`index < 4` vs `index >= 4`).
2. `build24TeamBracket`: iterates over all 15 4-group subsets of `['A','B','C','D','E','F']`, asserts 8 pairs, 16 unique teams, 0 same-group R16 matches, and that for every group A–F, 1st and 2nd are in opposite halves (`index < 4` vs `index >= 4`).
3. `build24TeamBracket` fallback: handles non-standard group labels cleanly without throwing or producing undefined IDs.
4. `build16TeamBracket`: returns `[1A,2B], [1C,2D], [1B,2A], [1D,2C]` and verifies 1st & 2nd of every group A–D are in opposite halves (`index < 2` vs `index >= 2`).
5. `build12TeamBracket`: for `bestRunner.group` in `['A', 'B', 'C']`, returns 2 SF pairs with 4 unique teams and 0 same-group matches.
6. `build2GroupBracket`: returns `[1A,2B], [1B,2A]`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/knockoutBracket.test.ts`
Expected: FAIL (`Cannot find module './knockoutBracket'`).

- [ ] **Step 3: Implement `src/sim/international/knockoutBracket.ts`**

Implement the 5 pure bracket builders using the exact FIFA World Cup, UEFA Euro 2024 15-combination table (`UEFA_24_THIRD_PLACE_TABLE`), 16-team, 12-team, and 2-group pairings from the spec, with a deterministic no-same-group fallback if a key is not in `UEFA_24_THIRD_PLACE_TABLE`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/knockoutBracket.test.ts`
Expected: PASS

---

### Task 2: Wire `knockoutBracket.ts` into `tournaments.ts` & Integration Tests

**Files:**
- Modify: `src/sim/international/tournaments.ts:930-1035`
- Test: `src/sim/international/tournaments.test.ts`

**Interfaces:**
- Consumes: `buildWorldCup32Bracket`, `build24TeamBracket`, `build16TeamBracket`, `build12TeamBracket`, `build2GroupBracket` (Task 1)
- Produces: Separated knockout fixtures in `advanceSummerTournamentStages` for all international tournaments.

- [ ] **Step 1: Write failing integration tests in `src/sim/international/tournaments.test.ts`**

Add tests verifying:
1. After World Cup (8 groups) group stage completes, R16 ties place `1A` in the top half (`round <= 4`) and `2A` in the bottom half (`round >= 5`) for all 8 groups, so no same-group pair can meet in R16, QF, or SF.
2. After UEFA Euro (6 groups) group stage completes, R16 ties place 1st and 2nd of every group A–F on opposite halves (`round <= 4` vs `round >= 5`) and produce 0 same-group R16 rematches.
3. After CONCACAF Gold Cup (4 groups) group stage completes, QF ties place 1st and 2nd of every group A–D on opposite halves (`round <= 2` vs `round >= 3`) so they cannot meet in QF or SF.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/tournaments.test.ts`
Expected: FAIL on the new opposite-half bracket assertions.

- [ ] **Step 3: Update `advanceSummerTournamentStages` in `src/sim/international/tournaments.ts`**

Import the 5 builders from `./knockoutBracket` and replace the inline pairing blocks for `numGroups === 8`, `6`, `4`, `3`, and `2` (`groupSize > 3`). Clean up the stale `16-team Copa/Gold Cup` comment in `numGroups === 4` while editing that block.

- [ ] **Step 4: Run full verification suite**

Run:
- `npx vitest run src/sim/international/knockoutBracket.test.ts src/sim/international/tournaments.test.ts src/sim/international/qualifiers.test.ts src/sim/international/competitions.test.ts src/sim/international/venues.test.ts`
- `npx tsc --noEmit`
Expected: All tests PASS and `tsc --noEmit` exits with 0 errors.
