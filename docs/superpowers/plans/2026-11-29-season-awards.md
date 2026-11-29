# Season Awards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add seven annual season awards computed at rollover, persisted per season, and browsable in a dedicated `/awards` page.

**Architecture:** One pure computation module (`src/sim/season/awards.ts`) reads `season.matches` plus person records and returns a `SeasonAwards` snapshot. `startNextSeason` writes that snapshot to `GameState.awards[seasonId]` at the very start of rollover, before any roster mutation. An optional schema field keeps old saves valid; the UI is a single new lazy route.

**Tech Stack:** TypeScript 6, React 19, React Router 7, Zustand 5, Zod 4, Vitest 5, existing UI primitives (`Card`, `PageHeader`, `Select`, `EmptyState`, `DataTable` where useful). No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-29-season-awards-design.md`

## Global Constraints

- `SCHEMA_VERSION` stays `1` (`src/lib/version.ts:2`); no migration. `GameState.awards` is optional.
- Awards read `season.matches`, `player.clubHistory`, `player.internationalCaps`, `player.internationalGoals`. They never read `player.seasonStats` (reset at off-season week 0).
- Minimum participation is 10 appearances/matches for every category (`AWARD_MIN_APPEARANCES`).
- Legendary thresholds: 100 club goals, 200 club appearances, 20 international caps, 10 international goals.
- Age for Young Player is `getAge(birthDate, \`${season.year}-01-01\`) <= 21`.
- Goal events counted are only `goal` and `penalty_goal`; assists come from `relatedPlayerId` on those events.
- Ranking is deterministic: score desc, tie array desc, `personId` asc. Player award lists hold at most 10 entries; `legends` holds all qualifiers; `legendTopScorer` holds 1.
- Commands: `npm test`, `npm run typecheck`, `npm run lint`. All must pass before handoff.

---

### Task 1: Award types and Zod schema

**Files:**
- Modify: `src/domain/types.ts` (after `NationalTeamHonor` around line 276; `GameState` around line 505)
- Modify: `src/domain/schema.ts` (before `gameStateObjectSchema` at line 575; field list at lines 575-590)
- Test: `src/domain/schema.test.ts`

**Interfaces:**
- Consumes: `SeasonId`, `PlayerId`, `StaffId` (already in `types.ts`); `idSchema` (`schema.ts:6`).
- Produces: `AwardEntry`, `SeasonAwards`, `GameState.awards?: Record<SeasonId, SeasonAwards>`; Zod `awardEntrySchema`, `seasonAwardsSchema`.

- [ ] **Step 1: Write the failing test**

Append to `describe('schema and referential integrity')` in `src/domain/schema.test.ts`:

```ts
  it('accepts award snapshots and still accepts states without awards', () => {
    const state = validState();
    expect(gameStateSchema.safeParse(state).success).toBe(true);

    const seasonId = state.seasons[0].id;
    const withAwards = structuredClone(state);
    withAwards.awards = {
      [seasonId]: {
        seasonId,
        year: 2025,
        ballonDor: [{ personId: 'player:a', score: 8.4, detail: '8.40 avg rating' }],
        goldenBoot: [],
        youngPlayer: [],
        bestGoalkeeper: [],
        managerOfYear: [],
        legends: [],
        legendTopScorer: [],
      },
    };
    expect(gameStateSchema.safeParse(withAwards).success).toBe(true);

    const envelope = createExportEnvelope(withAwards, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const parsed = parseExportJson(JSON.stringify(envelope));
    expect(parsed.envelope.career.awards?.[seasonId]?.ballonDor[0]?.personId).toBe('player:a');
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/domain/schema.test.ts`
Expected: FAIL — TypeScript/`awards` property does not exist on `GameState` (or schema rejects the field).

- [ ] **Step 3: Add the domain types**

In `src/domain/types.ts`, insert after the `NationalTeamHonor` interface:

```ts
export interface AwardEntry {
  personId: PlayerId | StaffId;
  score: number;
  detail: string;
}

export interface SeasonAwards {
  seasonId: SeasonId;
  year: number;
  ballonDor: AwardEntry[];
  goldenBoot: AwardEntry[];
  youngPlayer: AwardEntry[];
  bestGoalkeeper: AwardEntry[];
  managerOfYear: AwardEntry[];
  legends: AwardEntry[];
  legendTopScorer: AwardEntry[];
}
```

In `GameState`, add after `currentSeasonId: SeasonId;`:

```ts
  awards?: Record<SeasonId, SeasonAwards>;
```

- [ ] **Step 4: Add the Zod mirrors**

In `src/domain/schema.ts`, insert immediately above `const gameStateObjectSchema`:

```ts
const awardEntrySchema = z.object({
  personId: idSchema,
  score: z.number().finite(),
  detail: z.string(),
});

const seasonAwardsSchema = z.object({
  seasonId: idSchema,
  year: z.number().int(),
  ballonDor: z.array(awardEntrySchema),
  goldenBoot: z.array(awardEntrySchema),
  youngPlayer: z.array(awardEntrySchema),
  bestGoalkeeper: z.array(awardEntrySchema),
  managerOfYear: z.array(awardEntrySchema),
  legends: z.array(awardEntrySchema),
  legendTopScorer: z.array(awardEntrySchema),
});
```

In `gameStateObjectSchema`, add after `currentSeasonId: idSchema,`:

```ts
  awards: z.record(z.string(), seasonAwardsSchema).optional(),
```

Do not add any rule to `gameStateSchema.superRefine` or `assertReferentialIntegrity` — award ids are historical snapshots and must not break imports.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- src/domain/schema.test.ts`
Expected: PASS (all existing schema tests plus the new one).

- [ ] **Step 6: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/domain/schema.test.ts
git commit -m "feat(awards): add season award types and optional schema"
```

---

### Task 2: Player award computation

**Files:**
- Create: `src/sim/season/awards.ts`
- Test: `src/sim/season/awards.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Match`, `Player` from `src/domain/types.ts`; `getAge` from `src/domain/format.ts`; fixtures `makeGameState`, `makeMatch`, `makePlayer`, `makeSeason`.
- Produces: `computeSeasonAwards(state: GameState, season: Season): SeasonAwards`, plus exported constants `AWARD_MIN_APPEARANCES`, `LEGEND_MIN_CLUB_GOALS`, `LEGEND_MIN_CLUB_APPS`, `LEGEND_MIN_INTL_CAPS`, `LEGEND_MIN_INTL_GOALS`. In this task `managerOfYear`, `legends`, and `legendTopScorer` are returned as empty arrays; Task 3 fills them.

- [ ] **Step 1: Write the failing tests**

Create `src/sim/season/awards.test.ts` with these helpers and tests:

```ts
import { describe, expect, it } from 'vitest';
import type { Match, Player, Season, Staff } from '../../domain/types';
import { makeGameState, makeMatch, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { computeSeasonAwards } from './awards';

function seasonWith(matches: Match[]): Season {
  return makeSeason({
    id: 'season:2025-26',
    year: 2025,
    matches: Object.fromEntries(matches.map((match) => [match.id, match])),
  });
}

function matchAt(index: number, ratings: Record<string, number>, events: Match['events'] = []): Match {
  return makeMatch({ id: `match:${index}`, playerRatings: ratings, events });
}

function gameFor(players: Player[], season: Season, staff: Staff[] = []) {
  return makeGameState({
    players: Object.fromEntries(players.map((player) => [player.id, player])),
    staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function goalBy(id: string): Match['events'][number] {
  return { id: `event:${id}`, minute: 12, type: 'goal', playerId: id };
}

describe('computeSeasonAwards', () => {
  it('returns seven empty lists for a season with no matches', () => {
    const season = seasonWith([]);
    expect(computeSeasonAwards(gameFor([], season), season)).toEqual({
      seasonId: season.id,
      year: 2025,
      ballonDor: [],
      goldenBoot: [],
      youngPlayer: [],
      bestGoalkeeper: [],
      managerOfYear: [],
      legends: [],
      legendTopScorer: [],
    });
  });

  it('ranks by average rating, enforces the 10-match floor, and breaks ties by goals', () => {
    const a = makePlayer({ id: 'player:a', displayName: 'Alpha', birthDate: '1995-01-01', position: 'ST' });
    const b = makePlayer({ id: 'player:b', displayName: 'Bravo', birthDate: '1995-01-01', position: 'ST' });
    const oneMatch = makePlayer({ id: 'player:c', displayName: 'Charlie', birthDate: '2004-01-01', position: 'ST' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { 'player:a': 8, 'player:b': 8 }, i < 3 ? [goalBy(a.id)] : []));
    matches.push(matchAt(99, { 'player:a': 8, 'player:c': 10 }));
    const season = seasonWith(matches);

    const awards = computeSeasonAwards(gameFor([a, b, oneMatch], season), season);
    expect(awards.ballonDor[0].personId).toBe(a.id);
    expect(awards.ballonDor[0].score).toBe(8);
    expect(awards.ballonDor.map((entry) => entry.personId)).not.toContain(oneMatch.id);
    expect(awards.goldenBoot[0].personId).toBe(a.id);
  });

  it('counts only goal and penalty_goal events for the Golden Boot', () => {
    const striker = makePlayer({ id: 'player:striker', birthDate: '1995-01-01' });
    const other = makePlayer({ id: 'player:other', birthDate: '1995-01-01' });
    const events: Match['events'] = [
      { id: 'e1', minute: 10, type: 'own_goal', playerId: striker.id },
      { id: 'e2', minute: 20, type: 'penalty_shootout_goal', playerId: striker.id },
      goalBy(other.id),
    ];
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [striker.id]: 7, [other.id]: 7 }, events));
    const season = seasonWith(matches);
    const awards = computeSeasonAwards(gameFor([striker, other], season), season);
    expect(awards.goldenBoot[0].personId).toBe(other.id);
    expect(awards.goldenBoot[0].score).toBe(10);
  });

  it('limits Young Player to players aged 21 or under on January 1', () => {
    const veteran = makePlayer({ id: 'player:old', birthDate: '1995-01-01' });
    const youngster = makePlayer({ id: 'player:young', birthDate: '2004-01-01' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [veteran.id]: 7, [youngster.id]: 9 }));
    const season = seasonWith(matches);
    const awards = computeSeasonAwards(gameFor([veteran, youngster], season), season);
    expect(awards.youngPlayer.map((entry) => entry.personId)).toEqual([youngster.id]);
  });

  it('restricts Best Goalkeeper to GK players', () => {
    const keeper = makePlayer({ id: 'player:gk', birthDate: '1995-01-01', position: 'GK' });
    const striker = makePlayer({ id: 'player:st', birthDate: '1995-01-01', position: 'ST' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [keeper.id]: 8, [striker.id]: 9 }));
    const season = seasonWith(matches);
    const awards = computeSeasonAwards(gameFor([keeper, striker], season), season);
    expect(awards.bestGoalkeeper.map((entry) => entry.personId)).toEqual([keeper.id]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/sim/season/awards.test.ts`
Expected: FAIL — `Cannot find module './awards'`.

- [ ] **Step 3: Implement aggregation and player categories**

Create `src/sim/season/awards.ts`:

```ts
import { getAge } from '../domain/format';
import type { AwardEntry, GameState, Season } from '../domain/types';

export const AWARD_MIN_APPEARANCES = 10;
export const LEGEND_MIN_CLUB_GOALS = 100;
export const LEGEND_MIN_CLUB_APPS = 200;
export const LEGEND_MIN_INTL_CAPS = 20;
export const LEGEND_MIN_INTL_GOALS = 10;

interface PlayerTally {
  apps: number;
  ratingSum: number;
  goals: number;
  assists: number;
}

interface CoachTally {
  matches: number;
  wins: number;
  draws: number;
}

interface Ranked {
  personId: string;
  score: number;
  detail: string;
  tie: number[];
}

function playerTally(map: Map<string, PlayerTally>, id: string): PlayerTally {
  let entry = map.get(id);
  if (!entry) {
    entry = { apps: 0, ratingSum: 0, goals: 0, assists: 0 };
    map.set(id, entry);
  }
  return entry;
}

function compareDesc(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return a.length - b.length;
}

function finalize(rows: Ranked[], limit = 10): AwardEntry[] {
  return rows
    .sort((a, b) => b.score - a.score || compareDesc(b.tie, a.tie) || a.personId.localeCompare(b.personId))
    .slice(0, limit)
    .map(({ personId, score, detail }) => ({ personId, score, detail }));
}

function averageRating(tally: PlayerTally): number {
  return Math.round((tally.ratingSum / tally.apps) * 100) / 100;
}

export function computeSeasonAwards(state: GameState, season: Season) {
  const playerTallies = new Map<string, PlayerTally>();
  const coachTallies = new Map<string, CoachTally>();

  for (const match of Object.values(season.matches)) {
    for (const [playerId, rating] of Object.entries(match.playerRatings)) {
      const tally = playerTally(playerTallies, playerId);
      tally.apps += 1;
      tally.ratingSum += rating;
    }
    for (const event of match.events) {
      if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
      if (event.playerId) playerTally(playerTallies, event.playerId).goals += 1;
      if (event.relatedPlayerId) playerTally(playerTallies, event.relatedPlayerId).assists += 1;
    }
  }

  const eligible = [...playerTallies.entries()]
    .filter(([personId, tally]) => tally.apps >= AWARD_MIN_APPEARANCES && Boolean(state.players[personId]))
    .map(([personId, tally]) => ({ personId, tally }));

  const ratingRows = (rows: typeof eligible): Ranked[] => rows.map(({ personId, tally }) => {
    const score = averageRating(tally);
    return {
      personId,
      score,
      detail: `${score.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
      tie: [tally.goals, tally.assists],
    };
  });

  return {
    seasonId: season.id,
    year: season.year,
    ballonDor: finalize(ratingRows(eligible)),
    goldenBoot: finalize(eligible.map(({ personId, tally }) => ({
      personId,
      score: tally.goals,
      detail: `${tally.goals} goals · ${tally.assists} assists`,
      tie: [tally.assists],
    }))),
    youngPlayer: finalize(ratingRows(eligible.filter(({ personId }) => (
      getAge(state.players[personId].birthDate, `${season.year}-01-01`) <= 21
    )))),
    bestGoalkeeper: finalize(ratingRows(eligible.filter(({ personId }) => (
      state.players[personId].position === 'GK'
    )))),
    managerOfYear: [] as AwardEntry[],
    legends: [] as AwardEntry[],
    legendTopScorer: [] as AwardEntry[],
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/sim/season/awards.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/awards.ts src/sim/season/awards.test.ts
git commit -m "feat(awards): compute player awards from season matches"
```

---

### Task 3: Manager and Legendary awards

**Files:**
- Modify: `src/sim/season/awards.ts`
- Test: `src/sim/season/awards.test.ts`

**Interfaces:**
- Consumes: `computeSeasonAwards` from Task 2; exported threshold constants; fixtures `makeStaff`.
- Produces: all seven populated lists; no signature change.

- [ ] **Step 1: Write the failing tests**

Append inside `describe('computeSeasonAwards')` in `src/sim/season/awards.test.ts`:

```ts
  it('ranks managers by points with shootouts resolved and a 10-match floor', () => {
    const coach = makeStaff({ id: 'staff:a', role: 'head_coach' });
    const rival = makeStaff({ id: 'staff:b', role: 'head_coach' });
    const bench = makeStaff({ id: 'staff:bench', role: 'assistant' });
    const matches = Array.from({ length: 10 }, (_, i) => (i === 9
      ? makeMatch({
        id: `match:${i}`,
        homeCoachId: coach.id,
        awayCoachId: rival.id,
        homeScore: 1,
        awayScore: 1,
        homePenaltyScore: 5,
        awayPenaltyScore: 4,
      })
      : makeMatch({
        id: `match:${i}`,
        homeCoachId: coach.id,
        awayCoachId: rival.id,
        homeScore: 2,
        awayScore: 0,
      })));
    matches.push(makeMatch({ id: 'match:bench', homeCoachId: bench.id, awayCoachId: rival.id }));
    const season = seasonWith(matches);

    const awards = computeSeasonAwards(gameFor([], season, [coach, rival, bench]), season);
    expect(awards.managerOfYear[0].personId).toBe(coach.id);
    expect(awards.managerOfYear[0].score).toBe(30);
    expect(awards.managerOfYear.map((entry) => entry.personId)).not.toContain(bench.id);
  });

  it('awards Legendary only to players meeting all four lifetime thresholds', () => {
    const legend = makePlayer({
      id: 'player:legend',
      birthDate: '1985-01-01',
      clubHistory: [{ seasonId: 'season:2024-25', clubId: 'club:eng-arsenal', appearances: 200, goals: 100, assists: 0 }],
      internationalCaps: 20,
      internationalGoals: 10,
    });
    const nearly = makePlayer({
      id: 'player:nearly',
      birthDate: '1985-01-01',
      clubHistory: [{ seasonId: 'season:2024-25', clubId: 'club:eng-arsenal', appearances: 200, goals: 99, assists: 0 }],
      internationalCaps: 20,
      internationalGoals: 10,
    });
    const season = seasonWith([]);
    const awards = computeSeasonAwards(gameFor([legend, nearly], season), season);

    expect(awards.legends.map((entry) => entry.personId)).toEqual([legend.id]);
    expect(awards.legendTopScorer[0].personId).toBe(legend.id);
    expect(awards.legendTopScorer[0].score).toBe(110);
  });

  it('produces identical results for repeated calls with the same state', () => {
    const player = makePlayer({ id: 'player:a', birthDate: '1995-01-01' });
    const season = seasonWith([matchAt(0, { [player.id]: 8 })]);
    const game = gameFor([player], season);
    expect(computeSeasonAwards(game, season)).toEqual(computeSeasonAwards(game, season));
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/sim/season/awards.test.ts`
Expected: FAIL — `managerOfYear`, `legends`, `legendTopScorer` are empty.

- [ ] **Step 3: Implement coach aggregation, manager ranking, and legends**

In `src/sim/season/awards.ts`, add this helper after `averageRating`:

```ts
function matchOutcome(match: Season['matches'][string], side: 'home' | 'away'): 'W' | 'D' | 'L' {
  if (match.homeScore !== match.awayScore) {
    const sideWon = side === 'home' ? match.homeScore > match.awayScore : match.awayScore > match.homeScore;
    return sideWon ? 'W' : 'L';
  }
  if (match.homePenaltyScore !== null && match.awayPenaltyScore !== null
    && match.homePenaltyScore !== match.awayPenaltyScore) {
    const sideWon = side === 'home'
      ? match.homePenaltyScore > match.awayPenaltyScore
      : match.awayPenaltyScore > match.homePenaltyScore;
    return sideWon ? 'W' : 'L';
  }
  return 'D';
}
```

Inside the `for (const match of Object.values(season.matches))` loop, after the goal-event loop, add:

```ts
    for (const [coachId, side] of [[match.homeCoachId, 'home'], [match.awayCoachId, 'away']] as const) {
      if (!coachId) continue;
      let tally = coachTallies.get(coachId);
      if (!tally) {
        tally = { matches: 0, wins: 0, draws: 0 };
        coachTallies.set(coachId, tally);
      }
      tally.matches += 1;
      const result = matchOutcome(match, side);
      if (result === 'W') tally.wins += 1;
      else if (result === 'D') tally.draws += 1;
    }
```

Replace the three empty-array placeholders in the returned object with:

```ts
    managerOfYear: finalize([...coachTallies.entries()]
      .filter(([personId, tally]) => tally.matches >= AWARD_MIN_APPEARANCES && Boolean(state.staff[personId]))
      .map(([personId, tally]) => ({
        personId,
        score: tally.wins * 3 + tally.draws,
        detail: `${tally.wins} wins · ${tally.draws} draws · ${tally.matches} matches`,
        tie: [tally.wins / tally.matches],
      }))),
    legends: legends,
    legendTopScorer: legends.slice(0, 1),
```

Add this block immediately before the `return { ... }` statement:

```ts
  const legends = finalize(Object.values(state.players)
    .map((player) => {
      const clubGoals = player.clubHistory.reduce((sum, row) => sum + row.goals, 0);
      const clubApps = player.clubHistory.reduce((sum, row) => sum + row.appearances, 0);
      const intlCaps = player.internationalCaps ?? 0;
      const intlGoals = player.internationalGoals ?? 0;
      return { personId: player.id, clubGoals, clubApps, intlCaps, intlGoals };
    })
    .filter((row) => row.clubGoals >= LEGEND_MIN_CLUB_GOALS
      && row.clubApps >= LEGEND_MIN_CLUB_APPS
      && row.intlCaps >= LEGEND_MIN_INTL_CAPS
      && row.intlGoals >= LEGEND_MIN_INTL_GOALS)
    .map((row) => ({
      personId: row.personId,
      score: row.clubGoals + row.intlGoals,
      detail: `${row.clubApps} club apps · ${row.clubGoals} club goals · ${row.intlCaps} caps · ${row.intlGoals} goals`,
      tie: [],
    })), Number.POSITIVE_INFINITY);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/sim/season/awards.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/awards.ts src/sim/season/awards.test.ts
git commit -m "feat(awards): add manager and legend rankings"
```

---

### Task 4: Persist awards at season rollover

**Files:**
- Modify: `src/sim/season/offseason.ts` (imports near line 35; `startNextSeason` at line 327)
- Test: `src/sim/season/offseason.test.ts` (existing rollover test at lines 40-70)

**Interfaces:**
- Consumes: `computeSeasonAwards` from Tasks 2-3.
- Produces: `GameState.awards[oldSeason.id]` written at rollover; no new exported function.

- [ ] **Step 1: Write the failing test**

In `src/sim/season/offseason.test.ts`, inside the test `'runs eight explicit off-season weeks and then starts a new season'`, insert immediately after `const nextSeason = startNextSeason(game);` (line 57):

```ts
    expect(game.awards?.[oldSeason.id]).toBeDefined();
    expect(game.awards?.[nextSeason.id]).toBeUndefined();
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/sim/season/offseason.test.ts`
Expected: FAIL — `game.awards` is `undefined`.

- [ ] **Step 3: Compute the snapshot before rollover mutation**

In `src/sim/season/offseason.ts`, add after the `import { applyMatchResult } from './apply';` line:

```ts
import { computeSeasonAwards } from './awards';
```

In `startNextSeason`, insert immediately after `assertWorldReadyForNextSeason(state);` (line 332) and before `const rolloverSeed = ...`:

```ts
  state.awards ??= {};
  state.awards[oldSeason.id] = computeSeasonAwards(state, oldSeason);
```

This point is after all summer tournament matches (off-season weeks 1-8) and before `developPlayers`, `processRetirements`, and `applyPromotionRelegation` mutate clubs and staff.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/sim/season/offseason.test.ts`
Expected: PASS — the snapshot exists for the old season and not for the new one.

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/offseason.ts src/sim/season/offseason.test.ts
git commit -m "feat(awards): snapshot season awards at rollover"
```

---

### Task 5: Awards page, route, and navigation

**Files:**
- Create: `src/features/awards/AwardsPage.tsx`
- Create: `src/features/awards/AwardsPage.test.tsx`
- Modify: `src/app/router.tsx` (routes near line 34)
- Modify: `src/app/layout/Sidebar.tsx` (lucide import at lines 1-12; `NAV_GROUPS` at lines 25-42)

**Interfaces:**
- Consumes: `GameState.awards`, `SeasonAwards`, `AwardEntry` from Task 1; `useCareerStore` from `src/store/careerStore`; UI primitives `Card`, `EmptyState`, `PageHeader`, `Select`; `formatSeasonLabel` from `src/domain/format.ts`.
- Produces: `AwardsPage`, route `/awards`, nav item "Awards".

- [ ] **Step 1: Write the failing test**

Create `src/features/awards/AwardsPage.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { AwardsPage } from './AwardsPage';

const player = makePlayer({ id: 'player:a', displayName: 'Alpha Star' });
const coach = makeStaff({ id: 'staff:a', displayName: 'Boss One' });
const season = makeSeason({ id: 'season:2025-26', year: 2025 });

const awards = {
  [season.id]: {
    seasonId: season.id,
    year: 2025,
    ballonDor: [{ personId: player.id, score: 8.9, detail: '8.90 avg rating' }],
    goldenBoot: [],
    youngPlayer: [],
    bestGoalkeeper: [],
    managerOfYear: [{ personId: coach.id, score: 30, detail: '10 wins' }],
    legends: [],
    legendTopScorer: [],
  },
};

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      players: { [player.id]: player },
      staff: { [coach.id]: coach },
      seasons: [season],
      currentSeasonId: season.id,
      awards,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('AwardsPage', () => {
  it('renders all seven categories with profile links', () => {
    render(<MemoryRouter><AwardsPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: "Ballon d'Or" })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Golden Boot' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Legendary Top Scorer' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Star' })).toHaveAttribute('href', '/players/player:a');
    expect(screen.getByRole('link', { name: 'Boss One' })).toHaveAttribute('href', '/staff/staff:a');
  });

  it('shows the empty state when no season has awards', () => {
    useCareerStore.setState({ career: makeGameState({ awards: undefined }) });
    render(<MemoryRouter><AwardsPage /></MemoryRouter>);
    expect(screen.getByText('No awards yet')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/features/awards/AwardsPage.test.tsx`
Expected: FAIL — `Cannot find module './AwardsPage'`.

- [ ] **Step 3: Build the page**

Create `src/features/awards/AwardsPage.tsx`:

```tsx
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, EmptyState, PageHeader, Select } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import type { AwardEntry, GameState, SeasonAwards } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';

type AwardKey = Exclude<keyof SeasonAwards, 'seasonId' | 'year'>;

const CATEGORIES: Array<{ key: AwardKey; title: string; kind: 'player' | 'staff' }> = [
  { key: 'ballonDor', title: "Ballon d'Or", kind: 'player' },
  { key: 'goldenBoot', title: 'Golden Boot', kind: 'player' },
  { key: 'youngPlayer', title: 'Young Player of the Year', kind: 'player' },
  { key: 'bestGoalkeeper', title: 'Best Goalkeeper', kind: 'player' },
  { key: 'managerOfYear', title: 'Manager of the Year', kind: 'staff' },
  { key: 'legends', title: 'Legendary', kind: 'player' },
  { key: 'legendTopScorer', title: 'Legendary Top Scorer', kind: 'player' },
];

function personName(game: GameState, id: string): string {
  return game.players[id]?.displayName ?? game.staff[id]?.displayName ?? id;
}

function AwardCard({
  game,
  title,
  entries,
  kind,
}: {
  game: GameState;
  title: string;
  entries: AwardEntry[];
  kind: 'player' | 'staff';
}) {
  return (
    <Card title={title}>
      {entries.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No qualifiers this season.</p>
      ) : (
        <ol className="space-y-2">
          {entries.map((entry, index) => (
            <li key={`${entry.personId}:${index}`} className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
                <Link
                  to={kind === 'player' ? `/players/${entry.personId}` : `/staff/${entry.personId}`}
                  className="truncate font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                >
                  {personName(game, entry.personId)}
                </Link>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]" title={entry.detail}>
                {entry.score.toFixed(2)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function AwardsPage() {
  const game = useCareerStore((state) => state.career);
  const snapshots = useMemo(
    () => Object.values(game?.awards ?? {}).sort((a, b) => b.year - a.year),
    [game?.awards],
  );
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const active = snapshots.find((snapshot) => snapshot.seasonId === selectedSeasonId) ?? snapshots[0];

  if (!game || !active) {
    return (
      <div className="space-y-6">
        <PageHeader title="Awards" description="Season awards for players and managers around the world." />
        <EmptyState title="No awards yet" description="Awards appear after you start the next season." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Awards" description={`Annual honours for the ${formatSeasonLabel(active.year)} season.`} />
      <Card>
        <Select
          label="Season"
          value={active.seasonId}
          onChange={(event) => setSelectedSeasonId(event.target.value)}
        >
          {snapshots.map((snapshot) => (
            <option key={snapshot.seasonId} value={snapshot.seasonId}>
              {formatSeasonLabel(snapshot.year)}
            </option>
          ))}
        </Select>
      </Card>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {CATEGORIES.map((category) => (
          <AwardCard
            key={category.key}
            game={game}
            title={category.title}
            kind={category.kind}
            entries={active[category.key]}
          />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Wire the route**

In `src/app/router.tsx`, insert after the `competitions/:competitionId` route line:

```ts
      { path: 'awards', ...lazyRoute(async () => (await import('../features/awards/AwardsPage')).AwardsPage, 'awards') },
```

- [ ] **Step 5: Wire the sidebar**

In `src/app/layout/Sidebar.tsx`, add `Award` to the lucide-react import list, and insert into the second `NAV_GROUPS` array immediately after the Competitions item:

```ts
    { to: '/awards', label: 'Awards', icon: Award },
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test -- src/features/awards/AwardsPage.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 7: Run the full verification suite**

Run: `npm test`
Expected: PASS — all client tests.

Run: `npm run typecheck`
Expected: PASS — no TypeScript errors.

Run: `npm run lint`
Expected: PASS — no lint/a11y errors.

- [ ] **Step 8: Commit**

```bash
git add src/features/awards/AwardsPage.tsx src/features/awards/AwardsPage.test.tsx src/app/router.tsx src/app/layout/Sidebar.tsx
git commit -m "feat(awards): add season awards page and navigation"
```
