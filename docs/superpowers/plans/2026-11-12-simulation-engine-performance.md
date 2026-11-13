# Simulation Engine Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `advanceWeek` / multi-week simulation 3–5× faster by removing hot-path allocations and repeated scans while preserving every simulation result, event, lineup, rating, and RNG call.

**Architecture:** Keep the existing single-worker, in-place engine. First lock the current three-week output with a SHA-256 golden-master test, then optimize in five layers: lineup rating/selection, match-loop player access, weighted draws and cloning, weekly player scans, and the week-1 super-cup lookup. Every production task must keep the golden hash unchanged.

**Tech Stack:** TypeScript 6, Vitest 5, Node `crypto` SHA-256, existing RNG and simulation modules.

**Spec:** `docs/superpowers/specs/2026-11-12-simulation-engine-performance-design.md`

## Global Constraints

- Preserve exact scores, events, lineups, substitutions, cards, injuries, ratings, standings, and referee updates.
- Preserve the exact RNG call count and order. Every match still uses `createRng(`${state.seed}:${fixture.id}`)`.
- Do not change match formulas, probabilities, schedule, data schema, UI, worker protocol, or save/export format.
- Do not add a worker pool. Approach B stays deferred unless Approach A measures below 3×.
- Golden seed: `golden-performance`; three simulated weeks.
- Golden hash: `5637c32bf34d66bc30bd903fa3b9607d2c37679151a33cea15580777e09bfc30`.
- Golden snapshot size: `40_528_037` bytes.
- The golden test must pass unchanged after **every** production task. If it fails, revert that task's production change before continuing.
- Existing workspace has unrelated uncommitted changes (`index.html`, brand assets, competitions search/filter work). Do not modify, revert, or stage them. Never use `git add -A` or `git add .`.
- All existing tests, `npm run typecheck`, and `npm run lint` must stay green.
- Treat `buildClubRosterBuckets` as a deliberate once-per-week snapshot. Do not refresh it between matches in the same week.

## Review Focus

- Tied lineup scores must resolve to the earlier player in pool order, matching the current stable sort. Test: `keeps input order when candidate scores tie` in Task 3.
- Weighted draws must skip zero/negative weights, consume exactly one RNG draw when eligible entries exist, and throw before drawing when none exist. Test: `matches weighted draws without a mapped list` in Task 5.
- Sharing immutable player arrays must never let the match loop mutate the input squad; only the cloned `seasonStats` and `injury` may change. Test: `does not mutate the input squad while simulating` in Task 6.
- Folding the week fixture scan must still count completed/non-scheduled fixtures when serving suspensions. Test: `counts every fixture in the week when serving suspensions` in Task 7.
- Any change to RNG call count or order across a full match changes the three-week golden hash. Test: golden master in Task 1, rerun after every task.

---

### Task 1: Golden-Master Characterization Test and Baseline

**Files:**
- Create: `src/test/simulationGolden.test.ts`
- Delete: `src/test/_goldenhash.test.ts`
- Modify: `src/test/fullCareer.test.ts:24-29`
- Test: `src/test/simulationGolden.test.ts`

**Interfaces:**
- Consumes: `createNewGame(seed: string): GameState`, `advanceWeek(state: GameState): void`, `currentSeason(state: GameState): Season`.
- Produces: a characterization test that fails if any persisted simulation output changes.

- [ ] **Step 1: Create the golden-master test**

Create `src/test/simulationGolden.test.ts` with this exact snapshot shape and constants:

```ts
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import type { GameState } from '../domain/types';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';

const GOLDEN_HASH = '5637c32bf34d66bc30bd903fa3b9607d2c37679151a33cea15580777e09bfc30';
const GOLDEN_BYTES = 40_528_037;

function canonicalSnapshot(game: GameState): string {
  const season = currentSeason(game);
  const matches = Object.keys(season.matches)
    .sort()
    .map((id) => season.matches[id]);
  const fixtures = [...season.fixtures].sort((a, b) => a.id.localeCompare(b.id));
  const players = Object.keys(game.players)
    .sort()
    .map((id) => {
      const player = game.players[id];
      return {
        id: player.id,
        clubId: player.clubId,
        squad: player.squad,
        retired: player.retired,
        form: player.form,
        morale: player.morale,
        fitness: player.fitness,
        injury: player.injury,
        suspensionMatches: player.suspensionMatches,
        seasonStats: player.seasonStats,
        attributes: player.attributes,
        injuryHistory: player.injuryHistory,
      };
    });
  const referees = Object.keys(game.referees)
    .sort()
    .map((id) => {
      const referee = game.referees[id];
      return {
        id: referee.id,
        matches: referee.matches,
        yellowCards: referee.yellowCards,
        redCards: referee.redCards,
        penalties: referee.penalties,
      };
    });
  const standings = Object.keys(season.standings)
    .sort()
    .map((competitionId) => ({
      competitionId,
      rows: season.standings[competitionId],
    }));

  return JSON.stringify({ matches, fixtures, players, referees, standings });
}

describe('simulation golden master', () => {
  it('preserves three weeks of scores, events, lineups, ratings, players, referees, and standings', () => {
    const game = createNewGame('golden-performance');
    for (let week = 0; week < 3; week += 1) advanceWeek(game);

    const snapshot = canonicalSnapshot(game);
    expect(snapshot.length).toBe(GOLDEN_BYTES);
    expect(createHash('sha256').update(snapshot).digest('hex')).toBe(GOLDEN_HASH);
  }, 300_000);
});
```

- [ ] **Step 2: Run the golden test on current code**

Run: `npx vitest run src/test/simulationGolden.test.ts --reporter=verbose`
Expected: PASS, hash `5637c32...bfc30`, about 10 seconds.

- [ ] **Step 3: Delete the temporary reconnaissance file**

Delete `src/test/_goldenhash.test.ts`. It is untracked, so no `git rm` is needed.

- [ ] **Step 4: Add a 34-week baseline timing log**

In `src/test/fullCareer.test.ts`, wrap the 34-week loop:

```ts
const seasonStart = performance.now();
for (let week = 0; week < 34; week += 1) advanceWeek(game);
const seasonMs = performance.now() - seasonStart;
console.info(`fullCareer: 34 weeks in ${seasonMs.toFixed(0)} ms`);
```

Do not assert on `seasonMs`; this shared suite file runs in parallel with other simulation tests.

- [ ] **Step 5: Run the baseline measurement**

Run: `npx vitest run src/test/fullCareer.test.ts --reporter=verbose`
Expected: PASS. Record the logged `fullCareer: 34 weeks in ... ms` value (design baseline is about 38,000 ms).

- [ ] **Step 6: Commit**

```bash
git add src/test/simulationGolden.test.ts src/test/fullCareer.test.ts
git commit -m "test(sim): lock three-week simulation golden hash"
```

---

### Task 2: Accept a Precomputed Overall Rating

**Files:**
- Modify: `src/domain/ratings.ts:27-39`
- Test: `src/domain/ratings.test.ts`

**Interfaces:**
- Consumes: `getOverallRating(player: Player): number`.
- Produces: `getPositionRating(player: Player, position: Position, overall?: number): number`. When `overall` is supplied, it replaces the internal `getOverallRating(player)` call; the multipliers and rounding are unchanged.

- [ ] **Step 1: Write the failing consistency test**

Add to `src/domain/ratings.test.ts`:

```ts
it('uses a precomputed overall rating consistently', () => {
  const player = makePlayer({ position: 'CM', secondaryPositions: ['DM'] });
  const overall = getOverallRating(player);

  for (const position of ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'] as const) {
    expect(getPositionRating(player, position, overall)).toBe(getPositionRating(player, position));
  }
  expect(getPositionRating(player, 'CM', overall + 10)).toBe(overall + 10);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/domain/ratings.test.ts`
Expected: FAIL on the `overall + 10` assertion. Vitest transpiles TypeScript without type-checking, so the old function ignores the third argument at runtime.

- [ ] **Step 3: Implement the optional parameter**

Change the signature to `getPositionRating(player: Player, position: Position, overall?: number): number`. Compute `const playerOverall = overall ?? getOverallRating(player);` once, then use `playerOverall` in every branch. Do not change the multipliers (`0.95`, `0.9`, `0.75`, `0.3`) or `Math.round`.

- [ ] **Step 4: Run the ratings and golden tests**

Run: `npx vitest run src/domain/ratings.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/domain/ratings.ts src/domain/ratings.test.ts
git commit -m "perf(ratings): allow precomputed overall ratings"
```

---

### Task 3: Cache Lineup Ratings and Remove Sort Allocations

**Files:**
- Modify: `src/sim/match/lineup.ts`
- Test: `src/sim/match/lineup.test.ts`

**Interfaces:**
- Consumes: `getPositionRating(player, position, overall?)` from Task 2.
- Produces: no public interface change. `selectLineup` keeps its exact signature and output.
- Local helper: `function bestBy<T>(items: readonly T[], score: (item: T) => number): T | undefined` returns the first item with the highest score. Use strict `>` so ties keep the earlier item.

- [ ] **Step 1: Add the tie-order characterization test**

Add these imports at the top of `src/sim/match/lineup.test.ts` and this test inside the existing `describe('selectLineup')` block:

```ts
import { makeClub, makePlayer, makeStaff } from '../../test/fixtures';
import type { Position } from '../../domain/types';

it('keeps input order when candidate scores tie', () => {
  const club = makeClub();
  const staff = [makeStaff({ clubId: club.id, preferredFormation: '4-4-2' })];
  const positions: Position[] = [
    'GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST', 'ST',
    'GK', 'CB', 'CM', 'CM', 'LW', 'RW', 'ST',
  ];
  const players = positions.map((position, index) => makePlayer({
    id: `player:tie-${index}`,
    clubId: club.id,
    position,
    fitness: 100,
  }));

  const lineup = selectLineup({
    club,
    players,
    staff,
    formation: '4-4-2',
    rng: createRng('lineup-tie'),
  });

  expect(lineup.starters).toEqual([
    'player:tie-0',
    'player:tie-1',
    'player:tie-2',
    'player:tie-3',
    'player:tie-4',
    'player:tie-5',
    'player:tie-6',
    'player:tie-7',
    'player:tie-8',
    'player:tie-9',
    'player:tie-10',
  ]);
});
```

- [ ] **Step 2: Run the lineup tests on current code**

Run: `npx vitest run src/sim/match/lineup.test.ts --reporter=verbose`
Expected: PASS. This test is a characterization guard; it must pass before and after the refactor.

- [ ] **Step 3: Refactor `selectLineup`**

Implement these changes in `src/sim/match/lineup.ts`:

1. Add `const overallCache = new WeakMap<Player, number>();` inside `selectLineup` and an `overallOf(player)` helper that computes `getOverallRating(player)` once per player object.
2. Replace the separate `available` and `seniorUnavailable` filters with one pass over `input.players` in input order. Track `available`, `seniorUnavailable`, `hasAvailableGoalkeeper`, and `hasSeniorGoalkeeper` in that pass. The existing errors (`Not enough available players`, `No available goalkeeper`) and their order must remain unchanged.
3. Change `starterScore(player, slot)` to `starterScore(player, slot, overall)` and pass `overallOf(player)`.
4. Replace each `map(...).sort(...)[0]` selection with `bestBy(...)` or an equivalent strict-`>` scan. This includes starter slots, bench group picks, bench fill, youth call-ups, and the captain.
5. For group-filtered picks (bench groups and youth call-ups), prefilter the small candidate list before calling `bestBy`, or use an explicit scan that `continue`s non-matching players. Do not encode non-matches as `-Infinity`; `bestBy` treats the first `-Infinity` as a valid candidate.
6. For bench fill, do not sort `pool` in place. Scan for the highest `overallOf(player)`, remove that player, and repeat. This is equivalent to the current stable sort plus removal.
7. For the remaining-youth fill, keep the sorted fill order but use `overallOf` in the comparator instead of recomputing `getOverallRating`.
8. Keep the only RNG calls as `pickFormation` and the existing youth `rng.chance(0.65)` branches.

- [ ] **Step 4: Run lineup and golden tests**

Run: `npx vitest run src/sim/match/lineup.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/sim/match/lineup.ts src/sim/match/lineup.test.ts
git commit -m "perf(lineup): cache overall ratings and remove sort allocations"
```

---

### Task 4: Keep Active and Bench Players as Objects in the Match Loop

**Files:**
- Modify: `src/sim/match/engine.ts`
- Test: `src/sim/match/engine.test.ts`, `src/sim/match/engine.edge.test.ts`, `src/test/simulationGolden.test.ts`

**Interfaces:**
- Consumes: the existing `playerUpdates: Record<PlayerId, Player>` matchday clones.
- Produces:
  - `SideState.active: Player[]` and `SideState.bench: Player[]` replace the ID arrays.
  - `startSide(club: Club, lineup: Lineup, players: Record<PlayerId, Player>): SideState` maps `lineup.starters` and `lineup.bench` to the cloned players in the same order.
  - `simulateMatch` keeps its exact public signature and result shape.
- Keep `side.lineup` untouched: player ratings still iterate `lineup.starters` and `lineup.bench`, including players who were sent off or injured.

- [ ] **Step 1: Run the engine and golden tests before the refactor**

Run: `npx vitest run src/sim/match/engine.test.ts src/sim/match/engine.edge.test.ts src/test/simulationGolden.test.ts`
Expected: PASS.

- [ ] **Step 2: Replace ID arrays with player-object arrays**

In `src/sim/match/engine.ts`:

1. Change `SideState.active` and `SideState.bench` to `Player[]`. Keep `enteredAsSub` and `injured` as `Set<PlayerId>`.
2. Change `startSide` to accept the `playerUpdates` record and build the two arrays by mapping lineup IDs in order and filtering out missing players. Call it with `playerUpdates`.
3. Replace `activePlayers(side)` with direct `side.active` usage.
4. `activeGoalkeeper` uses `side.active.find(...)`.
5. `bestGoalkeeper` scans `side.active` with strict `>` on `attributes.goalkeeping`, keeping the first player on ties.
6. `handleKeeperLoss` checks membership with `side.active.some((candidate) => candidate.id === side.emergencyKeeperId)`.
7. `removeFromActive` captures the removed player before filtering objects by `id` (or uses `player(playerId)`), then filters. `replacePlayer` finds the incoming bench player and the outgoing active index by `id`, then replaces at the same index and removes the incoming player from the bench. Keep the array replacement immutable (`map`/`filter`) so no stale array aliases are reused.
8. `takePenalty` and `takeShot` use `side.active.length === 0`.
9. `commitFoul` uses `side.active`; replace `defending.active.includes(offender.id)` with an id comparison over objects.
10. Replace `benchFor` with `bestBenchFor(side, group: 'GK' | 'DEF' | 'MID' | 'FWD'): Player | null`, a strict-`>` scan over `side.bench` with the same group filter and overall rating, first on ties. Use it in `injurePlayer` and `substitute`.
11. In `substitute`, scan `side.active` for the least-fit non-GK player with a same-group bench option. Use strict `<` so ties keep the earlier active player. Use `bestBenchFor(side, 'GK')` for the emergency keeper branch.
12. `simulateMinute` iterates `for (const current of side.active)` and uses `current.id`.
13. Pass `home.active` and `away.active` to `simulatePenaltyShootout`.
14. Keep the local `player(id)` lookup only for the final rating loop and any other `lineup` ID lookup.
15. Replace every remaining `side.active.includes(...)` / `side.bench.includes(...)` check with an object id check (`some`, `find`, or `findIndex`).

- [ ] **Step 3: Run engine and golden tests**

Run: `npx vitest run src/sim/match/engine.test.ts src/sim/match/engine.edge.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged. Pay special attention to the chaos/emergency-keeper tests and the substitution uniqueness assertion.

- [ ] **Step 4: Commit**

```bash
git add src/sim/match/engine.ts
git commit -m "perf(engine): keep active and bench players as objects"
```

---

### Task 5: Remove Weighted-Pick Allocations and Injury Filters

**Files:**
- Modify: `src/sim/rng.ts`
- Modify: `src/sim/match/engine.ts`
- Modify: `src/sim/match/referee.ts`
- Test: `src/sim/rng.test.ts`, `src/sim/match/engine.test.ts`, `src/sim/match/referee.test.ts`

**Interfaces:**
- Produces: `weightedPick<T>(rng: Rng, items: readonly T[], weightOf: (item: T) => number): T` in `src/sim/rng.ts`. It returns the item itself, unlike `rng.weighted`, which returns the `.value` wrapper.
- Semantics: selection is identical to `rng.weighted(items.map((item) => ({ value: item, weight: weightOf(item) })))`:
  - Iterate in array order.
  - Skip `weight <= 0`.
  - Sum eligible weights in order.
  - Throw `RangeError` before consuming randomness when no eligible item exists.
  - Consume exactly one `rng.next()` when eligible items exist.
  - Subtract in the same order and return the last eligible item as the floating-point fallback.
- Engine consumes it for shooters, assisters, fouls, and injury victim selection.

- [ ] **Step 1: Write the failing parity test**

Change the existing import in `src/sim/rng.test.ts` to `import { createRng, weightedPick } from './rng';`, then add:

```ts

it('matches weighted draws without a mapped list', () => {
  const items = [
    { value: 'a', weight: 0 },
    { value: 'b', weight: 2 },
    { value: 'c', weight: -1 },
    { value: 'd', weight: 3 },
  ];
  const expectedRng = createRng('weighted-parity');
  const actualRng = createRng('weighted-parity');

  const expected = Array.from({ length: 100 }, () => expectedRng.weighted(items));
  const actual = Array.from({ length: 100 }, () => weightedPick(actualRng, items, (item) => item.weight).value);

  expect(actual).toEqual(expected);
});

it('throws before consuming randomness when no weight is positive', () => {
  const rng = createRng('weighted-empty');
  const reference = createRng('weighted-empty');
  const items = [{ weight: 0 }, { weight: -1 }];

  expect(() => weightedPick(rng, items, (item) => item.weight)).toThrow(RangeError);
  expect(rng.next()).toBe(reference.next());
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/sim/rng.test.ts`
Expected: FAIL because `weightedPick` is not exported.

- [ ] **Step 3: Implement `weightedPick`**

Add to `src/sim/rng.ts`:

```ts
export function weightedPick<T>(
  rng: Rng,
  items: readonly T[],
  weightOf: (item: T) => number,
): T {
  let total = 0;
  let lastEligible: T | undefined;
  let hasEligible = false;

  for (const item of items) {
    const weight = weightOf(item);
    if (weight <= 0) continue;
    total += weight;
    lastEligible = item;
    hasEligible = true;
  }

  if (!hasEligible) {
    throw new RangeError('Cannot pick when the weighted list is empty or every weight is non-positive');
  }

  let roll = rng.next() * total;
  for (const item of items) {
    const weight = weightOf(item);
    if (weight <= 0) continue;
    roll -= weight;
    if (roll < 0) return item;
  }

  return lastEligible as T;
}
```

The final cast is safe because `hasEligible` guarantees `lastEligible` was set. Keep the weight function pure; the engine callbacks only read immutable player/referee fields.

- [ ] **Step 4: Replace engine weighted allocations**

Update the `src/sim/match/engine.ts` import to include `weightedPick` from `../rng`. In `src/sim/match/engine.ts`:

1. `pickShooter`: `weightedPick(rng, side.active, (candidate) => POSITION_SHOT_WEIGHT[candidate.position])`.
2. `pickAssister`: first scan `side.active` for any candidate whose id differs from `scorerId`; return `null` if none. Then `weightedPick(rng, side.active, (candidate) => candidate.id === scorerId ? 0 : candidate.attributes.passing + candidate.attributes.dribbling + 10)`.
3. `commitFoul`: after the empty-active check, `weightedPick(rng, side.active, (candidate) => 1 + (100 - candidate.discipline) / 50)`.
4. `injurePlayer`: replace the filtered candidate array and `rng.pick(candidates)` with a count over `side.active` excluding `side.injured`, then exactly one `rng.next()`, then walk the same filtered order to select the victim. Use `Math.floor(roll * candidateCount)` exactly like `rng.pick`. If the count is zero, return before consuming RNG.

In `src/sim/match/referee.ts`, change the import to `import { weightedPick, type Rng } from '../rng';` and replace the mapped `rng.weighted` call with:

```ts
return weightedPick(rng, referees, (referee) => 1 + (referee.consistency - 40) / 55);
```

- [ ] **Step 5: Run RNG, engine, referee, and golden tests**

Run: `npx vitest run src/sim/rng.test.ts src/sim/match/engine.test.ts src/sim/match/engine.edge.test.ts src/sim/match/referee.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged.

- [ ] **Step 6: Commit**

```bash
git add src/sim/rng.ts src/sim/rng.test.ts src/sim/match/engine.ts src/sim/match/referee.ts
git commit -m "perf(engine): remove weighted-pick and injury-filter allocations"
```

---

### Task 6: Shallow-Clone Matchday Players

**Files:**
- Modify: `src/sim/match/engine.ts:95-106`
- Test: `src/sim/match/engine.test.ts`, `src/sim/match/engine.edge.test.ts`, `src/test/simulationGolden.test.ts`

**Interfaces:**
- Produces: `clonePlayer` copies the top-level primitive fields, `seasonStats`, and `injury`; `secondaryPositions`, `attributes`, `injuryHistory`, `clubHistory`, and `transferHistory` are shared because the engine only reads them.
- `injuryHistory` remains safe because the engine replaces the array with a new array when an injury occurs; it never mutates the shared array.

- [ ] **Step 1: Add the input-immutability test**

Add to `src/sim/match/engine.test.ts`:

```ts
it('does not mutate the input squad while simulating', () => {
  const base = input('engine-input-immutability');
  const before = structuredClone(base.home.players);

  simulateMatch(base);

  expect(base.home.players).toEqual(before);
});
```

- [ ] **Step 2: Run the engine test on current code**

Run: `npx vitest run src/sim/match/engine.test.ts --reporter=verbose`
Expected: PASS. This is a characterization guard for the clone change.

- [ ] **Step 3: Shrink `clonePlayer`**

Replace the deep clone body with:

```ts
function clonePlayer(player: Player): Player {
  return {
    ...player,
    seasonStats: { ...player.seasonStats },
    injury: player.injury ? { ...player.injury } : null,
  };
}
```

Do not add caching or mutation to `attributes`, `secondaryPositions`, `clubHistory`, `transferHistory`, or `injuryHistory`.

- [ ] **Step 4: Run engine, edge, and golden tests**

Run: `npx vitest run src/sim/match/engine.test.ts src/sim/match/engine.edge.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/sim/match/engine.ts src/sim/match/engine.test.ts
git commit -m "perf(engine): shallow-clone matchday players"
```

---

### Task 7: Remove Weekly Player-Array Allocations and Fold the Fixture Scan

**Files:**
- Modify: `src/sim/season/advance.ts`
- Modify: `src/sim/season/apply.ts:22-24`
- Test: `src/sim/season/advance.test.ts`, `src/sim/season/apply.test.ts`, `src/test/simulationGolden.test.ts`

**Interfaces:**
- Consumes: none new.
- Produces: `advanceWeek` and `applyMatchResult` keep their signatures. `applyMatchResult` no longer updates `state.updatedAt`; `advanceWeek` already updates it at the end, and `advanceOffseasonWeek` already updates it after promotion playoffs.

- [ ] **Step 1: Add the completed-fixture suspension test**

Add to `src/sim/season/advance.test.ts`:

```ts
it('counts every fixture in the week when serving suspensions', () => {
  const game = makeMiniGame();
  const season = game.seasons[0];
  const idleHome = clubs[2];
  const idleAway = clubs[3];

  season.fixtures.push(makeFixture({
    id: 'fixture:mini-completed',
    seasonId: season.id,
    competitionId: 'competition:mini',
    week: 1,
    round: 1,
    date: getWeekDate(2025, 1, 'midweek'),
    homeClubId: idleHome.id,
    awayClubId: idleAway.id,
    status: 'completed',
    homeScore: 1,
    awayScore: 0,
  }));

  const suspended = Object.values(game.players).find((player) => player.clubId === idleHome.id)!;
  suspended.suspensionMatches = 1;

  advanceWeek(game);

  expect(game.players[suspended.id].suspensionMatches).toBe(0);
});
```

The scheduled fixture remains between `clubs[0]` and `clubs[1]`; the completed fixture must still make `idleHome` count as a club with a fixture.

- [ ] **Step 2: Run the advance test on current code**

Run: `npx vitest run src/sim/season/advance.test.ts --reporter=verbose`
Expected: PASS.

- [ ] **Step 3: Replace `Object.values` scans with `for...in`**

In `src/sim/season/advance.ts`:

1. `buildClubRosterBuckets`: iterate `for (const id in state.players)` and `for (const id in state.staff)`, using `state.players[id]` / `state.staff[id]`. Keep the same skip conditions, bucket order, and insertion order. Keep `referees: Object.values(state.referees)`.
2. `recoverPlayers`: iterate `for (const id in state.players)` and read `state.players[id]`. Keep every recovery, injury, suspension, form, and morale rule unchanged.

- [ ] **Step 4: Fold the weekly fixture scan**

Replace the separate `fixtures` filter and later `clubsWithFixture` scan with one pass:

```ts
const fixtures: Fixture[] = [];
const clubsWithFixture = new Set<ClubId>();
for (const fixture of season.fixtures) {
  if (fixture.week !== week) continue;
  clubsWithFixture.add(fixture.homeClubId);
  clubsWithFixture.add(fixture.awayClubId);
  if (fixture.status === 'scheduled') fixtures.push(fixture);
}
fixtures.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
```

`clubsWithFixture` must include every fixture in the week, including completed/non-scheduled ones, exactly like the old second scan. Build it before simulation; no fixture is added during the match loop.

- [ ] **Step 5: Move the timestamp ownership**

Delete `state.updatedAt = new Date().toISOString();` from `applyMatchResult` in `src/sim/season/apply.ts`. Do not add any replacement there. `advanceWeek` already sets it after the week; `advanceOffseasonWeek` already sets it after promotion playoffs.

- [ ] **Step 6: Run the weekly and golden tests**

Run: `npx vitest run src/sim/season/advance.test.ts src/sim/season/apply.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged.

- [ ] **Step 7: Commit**

```bash
git add src/sim/season/advance.ts src/sim/season/apply.ts src/sim/season/advance.test.ts
git commit -m "perf(season): remove weekly player scans and fold fixture pass"
```

---

### Task 8: Index Week-1 Super-Cup Fixtures

**Files:**
- Modify: `src/sim/schedule/supercup.ts:404-418`
- Test: `src/sim/schedule/supercup.test.ts`, `src/test/simulationGolden.test.ts`

**Interfaces:**
- Consumes: `CompetitionId`, `Fixture`.
- Produces: `advanceSuperCups(state: GameState): void` keeps its signature and completion behavior.

- [ ] **Step 1: Run the super-cup test before the change**

Run: `npx vitest run src/sim/schedule/supercup.test.ts --reporter=verbose`
Expected: PASS.

- [ ] **Step 2: Replace the per-cup linear scan with a first-match map**

In `advanceSuperCups`, inside the `season.currentWeek === 1` branch:

```ts
const fixturesByCompetition = new Map<CompetitionId, Fixture>();
for (const fixture of season.fixtures) {
  if (fixture.week !== 1 || fixture.stage !== 'final') continue;
  if (!fixturesByCompetition.has(fixture.competitionId)) {
    fixturesByCompetition.set(fixture.competitionId, fixture);
  }
}

for (const cupId of ALL_SUPER_CUPS) {
  const fixture = fixturesByCompetition.get(cupId);
  if (fixture?.status === 'completed') {
    season.continentalStages[cupId] = 'complete';
  }
}
```

The `has` guard preserves the old `.find` first-match behavior if duplicate fixtures ever exist.

- [ ] **Step 3: Run super-cup and golden tests**

Run: `npx vitest run src/sim/schedule/supercup.test.ts src/test/simulationGolden.test.ts`
Expected: PASS; golden hash unchanged.

- [ ] **Step 4: Commit**

```bash
git add src/sim/schedule/supercup.ts
git commit -m "perf(supercup): index week-one super-cup fixtures"
```

---

### Task 9: Verify Performance and Full Regression

**Files:**
- Modify: `src/test/performance.test.ts:16`
- Test: full suite, typecheck, lint, benchmarks

**Interfaces:**
- Consumes: all previous tasks.
- Produces: a tighter one-week performance budget and recorded before/after measurements.

- [ ] **Step 1: Tighten the one-week performance budget**

Change `expect(weekMs).toBeLessThan(8_000)` to `expect(weekMs).toBeLessThan(4_000)`. Keep the existing `console.info` log. Do not assert on the 34-week time in `fullCareer.test.ts`; that file runs in parallel with other tests.

- [ ] **Step 2: Run the one-week benchmark**

Run: `npx vitest run src/test/performance.test.ts --reporter=verbose`
Expected: PASS and a logged `advanceWeek` time well under 4,000 ms. Record the value.

- [ ] **Step 3: Run the 34-week benchmark**

Run: `npx vitest run src/test/fullCareer.test.ts --reporter=verbose`
Expected: PASS and a logged `fullCareer: 34 weeks in ... ms`. Record the value and compare it with the Task 1 baseline.

- [ ] **Step 4: Run the full regression suite**

Run: `npm test`
Expected: all tests pass, including the golden master, lineup, engine, edge, advance, super-cup, full-career, and referee suites.

- [ ] **Step 5: Run typecheck and lint**

Run: `npm run typecheck`
Expected: exit code 0.

Run: `npm run lint`
Expected: exit code 0.

- [ ] **Step 6: Report the measured result**

Compute the speedup from the recorded baseline and final numbers. Target is 3–5×. If the measured speedup is below 3×, stop and report the numbers to the human partner; do not start the deferred worker-pool approach in this plan.

- [ ] **Step 7: Commit**

```bash
git add src/test/performance.test.ts
git commit -m "test(sim): tighten weekly simulation performance budget"
```

---

## Final Verification Checklist

- [ ] Golden hash still `5637c32bf34d66bc30bd903fa3b9607d2c37679151a33cea15580777e09bfc30`.
- [ ] `npm test` passes.
- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] One-week and 34-week timings are recorded with the measured speedup.
- [ ] No unrelated workspace files were staged or modified.
