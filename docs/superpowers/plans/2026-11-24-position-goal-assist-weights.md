# Position Goal & Assist Weights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Calibrate position-based scoring and assisting weights in the match simulation engine, add unassisted open-play goals and dedicated penalty taker selection, and align pre-career goalkeeper assist frequency.

**Architecture:** All match-day scoring, assisting, and penalty-taking changes live in `src/sim/match/engine.ts` using static `Record<Position, number>` lookup tables and lightweight helper functions (zero schema changes, zero extra allocations per minute). Historical career generation in `src/sim/generation/history.ts` is updated to match the ultra-rare GK assist rate.

**Tech Stack:** TypeScript, Vitest (`npm test` / `npx vitest run`).

**Spec:** `docs/superpowers/specs/2026-11-24-position-goal-assist-weights-design.md`

## Global Constraints

- Keep match simulation deterministic for a given `rng` seed.
- Do not change domain schemas, UI components, or public `simulateMatch` / `seedPreCareerHistory` signatures.
- Keep changes minimal and avoid unnecessary abstractions or per-minute allocations (Ponytail principle).

## Review Focus

- `pickAssister` must never select the scorer as their own assister (`relatedPlayerId !== playerId`) and must return `null` cleanly if no other active player exists.
- `pickPenaltyTaker` must exclude `GK` whenever any outfield player is active, and fall back to `side.active` without throwing if only `GK` remains.
- Penalty goals (`penalty_goal`) must always have `relatedPlayerId === undefined`.
- Open-play goals must include both assisted and unassisted (`relatedPlayerId === undefined`) outcomes at ~20% unassisted rate.
- `seedPreCareerHistory` for a `GK` with `appearances === 0` must always produce `assists === 0` (never 1 assist in 0 appearances).

---

### Task 1: Position-weighted scoring, assisting, unassisted goals, and penalty taker in `engine.ts`

**Files:**
- Modify: `src/sim/match/engine.ts:78-89`, `src/sim/match/engine.ts:358-429`
- Test: `src/sim/match/engine.test.ts`

**Interfaces:**
- Consumes: `POSITION_GROUP` from `../../domain/constants`, `weightedPick` from `../rng`
- Produces: Internal `POSITION_SHOT_WEIGHT`, `POSITION_ASSIST_WEIGHT`, `UNASSISTED_GOAL_CHANCE`, `pickAssister`, `pickPenaltyTaker` used by `simulateMatch`

- [ ] **Step 1: Write the failing tests in `src/sim/match/engine.test.ts`**

Add a test in `describe('simulateMatch', ...)` that simulates 240 matches and asserts:
- Total open-play goals > 200; unassisted open-play goals ratio is between `0.10` and `0.32`.
- Every open-play goal with `relatedPlayerId` has `relatedPlayerId !== playerId`.
- Every `penalty_goal` has `relatedPlayerId === undefined`.
- Across all assisted goals, `GK` assist share is `< 0.015` (ultra-rare, < 1.5%), and `GK` open-play goal share is `< 0.01`.
- Creative/wide positions (`AM`, `LW`, `RW`, `CM`, `LB`, `RB`) account for significantly more assists than `CB` + `GK` combined (e.g., `creativeAssists > cbAndGkAssists * 4`).
- Across all penalty events (`penalty_goal` / `penalty_miss`), `0` are taken by a `GK`, and the vast majority (> 80%) are taken by `FWD` or `MID` players.

- [ ] **Step 2: Run the new test to verify it fails**

Run: `npx vitest run src/sim/match/engine.test.ts`
Expected: FAIL (currently `GK` assist share is ~6–8%, unassisted ratio is 0%, and penalties use `pickShooter`).

- [ ] **Step 3: Update `src/sim/match/engine.ts`**

1. Update `POSITION_SHOT_WEIGHT` (`Record<Position, number>`):
   `GK: 0.002, CB: 0.45, LB: 0.35, RB: 0.35, DM: 0.55, CM: 1.15, AM: 2.4, LW: 3.2, RW: 3.2, ST: 5.5`
2. Add `POSITION_ASSIST_WEIGHT` (`Record<Position, number>`):
   `GK: 0.05, CB: 0.25, DM: 0.9, LB: 1.6, RB: 1.6, ST: 1.8, CM: 2.2, LW: 3.2, RW: 3.2, AM: 3.8`
3. Add `const UNASSISTED_GOAL_CHANCE = 0.2;`
4. Update `pickAssister(side: SideState, scorerId: PlayerId): Player | null`:
   - If `rng.chance(UNASSISTED_GOAL_CHANCE)` return `null`.
   - Check if any active player has `candidate.id !== scorerId`; if not, return `null`.
   - Return `weightedPick(rng, side.active, (candidate) => candidate.id === scorerId ? 0 : POSITION_ASSIST_WEIGHT[candidate.position] * (0.5 + (candidate.attributes.passing + candidate.attributes.dribbling) / 160))`.
5. Add `pickPenaltyTaker(side: SideState): Player`:
   - Iterate `side.active` preferring non-`GK` players; score each with `candidate.attributes.shooting + (group === 'FWD' ? 12 : group === 'MID' ? 6 : 0)` where `group = POSITION_GROUP[candidate.position]`.
   - Fall back to highest-scoring player in `side.active` if only `GK` remains.
6. In `takePenalty`, replace `const taker = pickShooter(attacking);` with `const taker = pickPenaltyTaker(attacking);`.

- [ ] **Step 4: Run `engine.test.ts` to verify all tests pass**

Run: `npx vitest run src/sim/match/engine.test.ts`
Expected: PASS (all existing and new tests pass).

- [ ] **Step 5: Commit Task 1**

```bash
git add src/sim/match/engine.ts src/sim/match/engine.test.ts
git commit -m "feat(sim): balance position goal/assist weights and penalty taker selection"
```

---

### Task 2: Align pre-career goalkeeper assist rate in `history.ts`

**Files:**
- Modify: `src/sim/generation/history.ts:188-196`
- Test: `src/sim/generation/history.test.ts`

**Interfaces:**
- Consumes: `POSITION_GROUP`, `Rng`
- Produces: Updated `statLine` behavior inside `seedPreCareerHistory`

- [ ] **Step 1: Write the failing test in `src/sim/generation/history.test.ts`**

Add a test `keeps goalkeeper career assists ultra-rare and zero when appearances are zero` that generates pre-career history for 100 `GK` players (`birthDate: '1990-01-01'`, `position: 'GK'`) and asserts:
- Every season entry has `goals === 0` and `assists <= 1`.
- Every entry with `appearances === 0` has `assists === 0`.
- Across all GK seasons with `appearances > 0`, the assist rate (`totalAssists / totalActiveSeasons`) is `< 0.12` (currently ~1.0 because `rng.int(0, 2)` averages 1.0).

- [ ] **Step 2: Run the new test to verify it fails**

Run: `npx vitest run src/sim/generation/history.test.ts`
Expected: FAIL (currently `assists` reaches 2 and average is ~1.0 per season).

- [ ] **Step 3: Update `statLine` in `src/sim/generation/history.ts`**

In the `if (group === 'GK')` branch:
```ts
if (group === 'GK') {
  return { goals: 0, assists: appearances > 0 && rng.chance(0.05) ? 1 : 0 };
}
```

- [ ] **Step 4: Run `history.test.ts` and full verification**

Run: `npx vitest run src/sim/generation/history.test.ts`
Expected: PASS

Run: `npx vitest run` and `npm run build`
Expected: All tests pass and production build succeeds.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/sim/generation/history.ts src/sim/generation/history.test.ts
git commit -m "fix(sim): make pre-career goalkeeper assists ultra-rare"
```
