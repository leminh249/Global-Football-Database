# Team of the Tournament Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Snapshot a best XI per competition at season rollover and display it, while expanding the shared formation catalogue from 6 to 12.

**Architecture:** One pure computation module reads `season.matches` and writes an optional `GameState.teamOfTournament` map keyed by season then competition, mirroring the existing season-awards snapshot. `startNextSeason` computes it before any mutation; `RolloverDelta` carries it through the worker. A lazy route renders the XI. Formation expansion only touches the `Formation` union, its Zod enum, and `FORMATION_SLOTS`; all consumers derive from `Object.keys(FORMATION_SLOTS)`.

**Tech Stack:** TypeScript, React 19, Zustand, Zod, Vitest, React Testing Library, Vite. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-team-of-tournament-design.md`

## Global Constraints

- Do not change `SCHEMA_VERSION` (`src/lib/version.ts`) or write a migration.
- Do not add new `Position` values; new formations use only `GK, CB, LB, RB, DM, CM, AM, LW, RW, ST`.
- Every formation has exactly 11 slots and exactly one GK.
- Optional new state field must validate when absent and survive export/import.
- All results must be deterministic; tie-break with `playerId` / formation key.
- All commits go directly to `master` (user instruction).
- Test commands use `npm test -- <path>`; full suite `npm test`, `npm run typecheck`, `npm run lint`.

---

### Task 1: Expand formation catalogue from 6 to 12

**Files:**
- Modify: `src/domain/types.ts:18`
- Modify: `src/domain/schema.ts:19`
- Modify: `src/domain/constants.ts:37-44`
- Test: `src/sim/match/lineup.test.ts`

**Interfaces:**
- Consumes: `FORMATION_SLOTS` (`src/domain/constants.ts`), `Formation` (`src/domain/types.ts`), `selectLineup` (`src/sim/match/lineup.ts:76`).
- Produces: 12 formations available to every `Object.keys(FORMATION_SLOTS)` consumer, including `computeTeamOfTournament` in Task 3.

- [ ] **Step 1: Write the failing test**

Add to the imports of `src/sim/match/lineup.test.ts`:

```ts
import { FORMATION_SLOTS } from '../../domain/constants';
import type { Formation, Position } from '../../domain/types';
```

Change the existing `import type { Position } from '../../domain/types';` line to the one above (keep a single type import). Append this test inside `describe('selectLineup', ...)`:

```ts
  it('supports twelve formations with valid 11-slot lineups', () => {
    const formations = Object.keys(FORMATION_SLOTS) as Formation[];
    expect(formations).toHaveLength(12);

    for (const formation of formations) {
      const slots = FORMATION_SLOTS[formation];
      expect(slots).toHaveLength(11);
      expect(slots.filter((slot) => slot === 'GK')).toHaveLength(1);

      const squad = generateSquad({ club, countries, namePools, rng: createRng(`squad-${formation}`), seasonYear: 2025 });
      const staff = [makeStaff({ clubId: club.id, preferredFormation: formation })];
      const lineup = selectLineup({
        club,
        players: squad,
        staff,
        formation,
        rng: createRng(`lineup-${formation}`),
      });
      expect(lineup.starters).toHaveLength(11);
    }
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/sim/match/lineup.test.ts`
Expected: FAIL with `expected 6 to be 12`.

- [ ] **Step 3: Add the six formations**

In `src/domain/types.ts`, replace the `Formation` union at line 18 with:

```ts
export type Formation = '4-3-3' | '4-2-3-1' | '4-4-2' | '3-5-2' | '5-3-2' | '4-1-4-1'
  | '4-5-1' | '4-4-1-1' | '4-3-2-1' | '4-2-1-3' | '4-3-1-2' | '5-4-1';
```

In `src/domain/schema.ts`, replace `formationSchema = z.enum([...])` at line 19 with:

```ts
const formationSchema = z.enum([
  '4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '5-3-2', '4-1-4-1',
  '4-5-1', '4-4-1-1', '4-3-2-1', '4-2-1-3', '4-3-1-2', '5-4-1',
]);
```

In `src/domain/constants.ts`, append inside `FORMATION_SLOTS` after the `'4-1-4-1'` entry:

```ts
  '4-5-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'CM', 'RW', 'ST'],
  '4-4-1-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'AM', 'ST'],
  '4-3-2-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'AM', 'ST'],
  '4-2-1-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'DM', 'AM', 'LW', 'ST', 'RW'],
  '4-3-1-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'AM', 'ST', 'ST'],
  '5-4-1': ['GK', 'LB', 'CB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST'],
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/sim/match/lineup.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/domain/constants.ts src/sim/match/lineup.test.ts
git commit -m "feat: add six more formations for match generation"
```

---

### Task 2: Add tournament XI types and Zod schema

**Files:**
- Modify: `src/domain/types.ts:285-301` and `src/domain/types.ts` `GameState` (near `:548`)
- Modify: `src/domain/schema.ts:599-615` and `src/domain/schema.ts:617-633`
- Test: `src/domain/schema.test.ts`

**Interfaces:**
- Consumes: `Formation`, `CompetitionId`, `PlayerId`, `SeasonId`, `Position` (`src/domain/types.ts`).
- Produces: `TournamentXI`, `TournamentXIEntry`, `GameState.teamOfTournament?: Record<SeasonId, Record<CompetitionId, TournamentXI>>` used by Tasks 3–5.

- [ ] **Step 1: Write the failing test**

Append this test after the award-snapshot test ending at `src/domain/schema.test.ts:559`:

```ts
  it('accepts team-of-tournament snapshots and states without them', () => {
    const state = validState();
    expect(gameStateSchema.safeParse(state).success).toBe(true);

    const seasonId = state.seasons[0].id;
    const withXI = structuredClone(state);
    withXI.teamOfTournament = {
      [seasonId]: {
        'competition:eng-premier-league': {
          seasonId,
          competitionId: 'competition:eng-premier-league',
          formation: '4-5-1',
          players: [
            { playerId: 'player:a', position: 'GK', score: 8.4, detail: '8.40 avg rating · 0 goals · 0 assists' },
          ],
        },
      },
    };
    expect(gameStateSchema.safeParse(withXI).success).toBe(true);

    const envelope = createExportEnvelope(withXI, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const parsed = parseExportJson(JSON.stringify(envelope));
    expect(parsed.envelope.career.teamOfTournament?.[seasonId]?.['competition:eng-premier-league']?.players[0]?.playerId).toBe('player:a');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/domain/schema.test.ts`
Expected: FAIL — TypeScript/compile error, `teamOfTournament` does not exist on `GameState`.

- [ ] **Step 3: Add the types**

In `src/domain/types.ts`, insert after `SeasonAwards` (ends line 301):

```ts
export interface TournamentXIEntry {
  playerId: PlayerId;
  position: Position;
  score: number;
  detail: string;
}

export interface TournamentXI {
  seasonId: SeasonId;
  competitionId: CompetitionId;
  formation: Formation;
  players: TournamentXIEntry[];
}
```

In the `GameState` interface, directly after the `awards?: ...` field (near `:548`), add:

```ts
  teamOfTournament?: Record<SeasonId, Record<CompetitionId, TournamentXI>>;
```

- [ ] **Step 4: Add the Zod mirrors**

In `src/domain/schema.ts`, insert after `seasonAwardsSchema` (ends line 615):

```ts
const tournamentXIEntrySchema = z.object({
  playerId: idSchema,
  position: positionSchema,
  score: z.number().finite(),
  detail: z.string(),
});

const tournamentXISchema = z.object({
  seasonId: idSchema,
  competitionId: idSchema,
  formation: formationSchema,
  players: z.array(tournamentXIEntrySchema),
});
```

In `gameStateObjectSchema` (`:617-633`), add after the `awards` line:

```ts
  teamOfTournament: z.record(z.string(), z.record(z.string(), tournamentXISchema)).optional(),
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- src/domain/schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/domain/schema.test.ts
git commit -m "feat: add tournament XI state types and schema"
```

---

### Task 3: Compute the best XI per competition

**Files:**
- Create: `src/sim/season/teamOfTournament.ts`
- Test: `src/sim/season/teamOfTournament.test.ts`

**Interfaces:**
- Consumes: `FORMATION_SLOTS` (`src/domain/constants.ts`), `getPositionRating`, `getOverallRating` (`src/domain/ratings.ts`), `GameState`, `Season`, `TournamentXI` (Task 2).
- Produces: `computeTeamOfTournament(state: GameState, season: Season): Record<string, TournamentXI>` and `TEAM_XI_MIN_APPEARANCES = 3`, consumed by Task 4.

- [ ] **Step 1: Write the failing test**

Create `src/sim/season/teamOfTournament.test.ts` with:

```ts
import { describe, expect, it } from 'vitest';
import { FORMATION_SLOTS } from '../../domain/constants';
import type { Match, Player } from '../../domain/types';
import { makeCompetition, makeGameState, makeMatch, makePlayer, makeSeason } from '../../test/fixtures';
import { computeTeamOfTournament, TEAM_XI_MIN_APPEARANCES } from './teamOfTournament';

const LEAGUE = 'competition:eng-premier-league';
const WCQ = 'competition:wcq-uefa';
const FRIENDLY = 'competition:international-friendlies';
const U20 = 'competition:fifa-u20-world-cup';

const competitions = {
  [LEAGUE]: makeCompetition({ id: LEAGUE, type: 'league' }),
  [WCQ]: makeCompetition({ id: WCQ, type: 'international_qualifier' }),
  [FRIENDLY]: makeCompetition({ id: FRIENDLY, type: 'international_friendly' }),
  [U20]: makeCompetition({ id: U20, type: 'international_u20' }),
};

function playersFor(positions: Player['position'][]): Player[] {
  return positions.map((position, index) => makePlayer({
    id: `player:p${index}`,
    displayName: `Player ${index}`,
    position,
  }));
}

function matchesFor(competitionId: string, roster: Player[], apps: number): Match[] {
  return Array.from({ length: apps }, (_, week) => makeMatch({
    id: `match:${competitionId}:${week}`,
    competitionId,
    playerRatings: Object.fromEntries(roster.map((player) => [player.id, 7])),
  }));
}

function worldFor(roster: Player[], matches: Match[]) {
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    matches: Object.fromEntries(matches.map((match) => [match.id, match])),
  });
  const game = makeGameState({
    players: Object.fromEntries(roster.map((player) => [player.id, player])),
    competitions,
    seasons: [season],
    currentSeasonId: season.id,
  });
  return { game, season };
}

describe('computeTeamOfTournament', () => {
  it('returns an empty map for a season with no matches', () => {
    const { game, season } = worldFor([], []);
    expect(computeTeamOfTournament(game, season)).toEqual({});
  });

  it('skips qualifiers and friendlies but keeps U20 and league matches', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const matches = [LEAGUE, WCQ, FRIENDLY, U20].flatMap((id) => matchesFor(id, roster, TEAM_XI_MIN_APPEARANCES));
    const { game, season } = worldFor(roster, matches);

    expect(Object.keys(computeTeamOfTournament(game, season)).sort()).toEqual([LEAGUE, U20].sort());
  });

  it('excludes players below the appearance floor', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const short = worldFor(roster, matchesFor(LEAGUE, roster, TEAM_XI_MIN_APPEARANCES - 1));
    expect(computeTeamOfTournament(short.game, short.season)[LEAGUE].players).toHaveLength(0);

    const full = worldFor(roster, matchesFor(LEAGUE, roster, TEAM_XI_MIN_APPEARANCES));
    expect(computeTeamOfTournament(full.game, full.season)[LEAGUE].players).toHaveLength(11);
  });

  it('keeps competitions separate and records the competition average as score', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const league = matchesFor(LEAGUE, roster, 3).map((match) => ({ ...match, playerRatings: { ...match.playerRatings, 'player:p0': 9 } }));
    const u20 = matchesFor(U20, roster, 3);
    const { game, season } = worldFor(roster, [...league, ...u20]);
    const result = computeTeamOfTournament(game, season);

    expect(result[LEAGUE].players.find((entry) => entry.playerId === 'player:p0')?.score).toBe(9);
    expect(result[U20].players.find((entry) => entry.playerId === 'player:p0')?.score).toBe(7);
    expect(result[LEAGUE].seasonId).toBe(season.id);
  });

  it('picks the formation whose slots fit the available players best', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const { game, season } = worldFor(roster, matchesFor(LEAGUE, roster, 3));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.formation).toBe('4-3-3');
    expect(xi.players).toHaveLength(11);
    expect(xi.players.map((entry) => entry.position)).toEqual(FORMATION_SLOTS['4-3-3']);
  });

  it('produces identical results for repeated calls with the same state', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const { game, season } = worldFor(roster, matchesFor(LEAGUE, roster, 3));
    expect(computeTeamOfTournament(game, season)).toEqual(computeTeamOfTournament(game, season));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/sim/season/teamOfTournament.test.ts`
Expected: FAIL — cannot find module `./teamOfTournament`.

- [ ] **Step 3: Implement the computation**

Create `src/sim/season/teamOfTournament.ts` with:

```ts
import { FORMATION_SLOTS } from '../../domain/constants';
import { getPositionRating } from '../../domain/ratings';
import type { Formation, GameState, Position, Season, TournamentXI, TournamentXIEntry } from '../../domain/types';

export const TEAM_XI_MIN_APPEARANCES = 3;

interface Tally {
  apps: number;
  ratingSum: number;
  goals: number;
  assists: number;
}

interface Candidate {
  playerId: string;
  rating: number;
  goals: number;
  assists: number;
  detail: string;
}

const EXCLUDED_TYPES = new Set(['international_qualifier', 'international_friendly']);

function tallyOf(map: Map<string, Tally>, id: string): Tally {
  let tally = map.get(id);
  if (!tally) {
    tally = { apps: 0, ratingSum: 0, goals: 0, assists: 0 };
    map.set(id, tally);
  }
  return tally;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  return b.rating - a.rating || b.goals - a.goals || b.assists - a.assists
    || a.playerId.localeCompare(b.playerId);
}

export function computeTeamOfTournament(state: GameState, season: Season): Record<string, TournamentXI> {
  const byCompetition = new Map<string, Map<string, Tally>>();

  for (const match of Object.values(season.matches)) {
    const competition = state.competitions[match.competitionId];
    if (!competition || EXCLUDED_TYPES.has(competition.type)) continue;

    let tallies = byCompetition.get(match.competitionId);
    if (!tallies) {
      tallies = new Map();
      byCompetition.set(match.competitionId, tallies);
    }

    for (const [playerId, rating] of Object.entries(match.playerRatings)) {
      const tally = tallyOf(tallies, playerId);
      tally.apps += 1;
      tally.ratingSum += rating;
    }
    for (const event of match.events) {
      if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
      if (event.playerId) tallyOf(tallies, event.playerId).goals += 1;
      if (event.relatedPlayerId) tallyOf(tallies, event.relatedPlayerId).assists += 1;
    }
  }

  const result: Record<string, TournamentXI> = {};
  for (const [competitionId, tallies] of byCompetition) {
    const candidates: Candidate[] = [];
    for (const [playerId, tally] of tallies) {
      if (tally.apps < TEAM_XI_MIN_APPEARANCES || !state.players[playerId]) continue;
      const rating = Math.round((tally.ratingSum / tally.apps) * 100) / 100;
      candidates.push({
        playerId,
        rating,
        goals: tally.goals,
        assists: tally.assists,
        detail: `${rating.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
      });
    }

    let best: { formation: Formation; entries: TournamentXIEntry[]; total: number } | null = null;
    for (const [formation, slots] of Object.entries(FORMATION_SLOTS) as Array<[Formation, Position[]]>) {
      const remaining = [...candidates];
      const entries: TournamentXIEntry[] = [];
      let total = 0;

      for (const position of slots) {
        const options = remaining
          .map((candidate) => ({ candidate, fit: getPositionRating(state.players[candidate.playerId], position) }))
          .sort((a, b) => b.fit - a.fit || compareCandidates(a.candidate, b.candidate));
        const chosen = options[0];
        if (!chosen) break;
        remaining.splice(remaining.indexOf(chosen.candidate), 1);
        total += chosen.fit;
        entries.push({
          playerId: chosen.candidate.playerId,
          position,
          score: chosen.candidate.rating,
          detail: chosen.candidate.detail,
        });
      }

      if (!best || total > best.total || (total === best.total && formation < best.formation)) {
        best = { formation, entries, total };
      }
    }

    result[competitionId] = {
      seasonId: season.id,
      competitionId,
      formation: best!.formation,
      players: best!.entries,
    };
  }
  return result;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/sim/season/teamOfTournament.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/teamOfTournament.ts src/sim/season/teamOfTournament.test.ts
git commit -m "feat: compute team of the tournament per competition"
```

---

### Task 4: Persist snapshots through season rollover

**Files:**
- Modify: `src/sim/season/offseason.ts:374-375`
- Modify: `src/sim/delta.ts:80-90` and `:728-745`
- Modify: `src/sim/worker.ts:65-75`
- Test: `src/sim/season/offseason.test.ts:59-60`
- Test: `src/sim/rolloverDelta.test.ts:74-76`

**Interfaces:**
- Consumes: `computeTeamOfTournament` (Task 3), `state.awards` snapshot pattern.
- Produces: `state.teamOfTournament[oldSeasonId]` after rollover, preserved by `applySimulationDelta`.

- [ ] **Step 1: Write the failing tests**

In `src/sim/season/offseason.test.ts`, extend the assertions at `:59-60`:

```ts
    expect(game.teamOfTournament?.[oldSeason.id]).toBeDefined();
    expect(game.teamOfTournament?.[nextSeason.id]).toBeUndefined();
```

In `src/sim/rolloverDelta.test.ts`, append after line 76:

```ts
    expect(actual.teamOfTournament).toEqual(expected.teamOfTournament);
    expect(actual.teamOfTournament?.[oldSeasonId]).toBeDefined();
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/sim/season/offseason.test.ts src/sim/rolloverDelta.test.ts`
Expected: FAIL — `game.teamOfTournament` is undefined / snapshots not equal.

- [ ] **Step 3: Wire the computation into rollover**

In `src/sim/season/offseason.ts`, add the import of `computeTeamOfTournament` next to the awards import, and insert immediately after the awards snapshot (around `:375`):

```ts
  state.teamOfTournament ??= {};
  state.teamOfTournament[oldSeason.id] = computeTeamOfTournament(state, oldSeason);
```

In `src/sim/delta.ts`, add to `RolloverDelta` (`:80-90`) after `awards?`:

```ts
  teamOfTournament?: GameState['teamOfTournament'];
```

In the object returned by `applySimulationDelta` (`:728-745`), add after the `awards:` line:

```ts
    teamOfTournament: rollover
      ? (rollover.teamOfTournament ?? base.teamOfTournament)
      : base.teamOfTournament,
```

In `src/sim/worker.ts`, add to the `rollover` object (`:65-75`) after `awards: state.awards,`:

```ts
            teamOfTournament: state.teamOfTournament,
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/sim/season/offseason.test.ts src/sim/rolloverDelta.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/offseason.ts src/sim/delta.ts src/sim/worker.ts src/sim/season/offseason.test.ts src/sim/rolloverDelta.test.ts
git commit -m "feat: snapshot tournament XIs at season rollover"
```

---

### Task 5: Display the XI in a dedicated page

**Files:**
- Create: `src/features/teamOfTournament/TeamOfTournamentPage.tsx`
- Test: `src/features/teamOfTournament/TeamOfTournamentPage.test.tsx`
- Modify: `src/app/router.tsx:36`, `src/app/layout/Sidebar.tsx:1-13,31-39`

**Interfaces:**
- Consumes: `GameState.teamOfTournament` (Task 2), `matchesCategory` (`src/features/competitions/competitionFilters.ts:57`), `Card`, `EmptyState`, `PageHeader`, `Select` (`src/components/ui`).
- Produces: lazy route `/team-of-tournament` and sidebar link "Team of the Tournament".

- [ ] **Step 1: Write the failing test**

Create `src/features/teamOfTournament/TeamOfTournamentPage.test.tsx` with:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeCompetition, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { TeamOfTournamentPage } from './TeamOfTournamentPage';

const season = makeSeason({ id: 'season:2025-26', year: 2025 });
const player = makePlayer({ id: 'player:a', displayName: 'Alpha Star', position: 'GK' });
const competition = makeCompetition({ id: 'competition:eng-premier-league', name: 'Premier League', type: 'league' });

const snapshots = {
  [season.id]: {
    [competition.id]: {
      seasonId: season.id,
      competitionId: competition.id,
      formation: '4-3-3' as const,
      players: [{ playerId: player.id, position: 'GK' as const, score: 8.4, detail: '8.40 avg rating · 0 goals · 0 assists' }],
    },
  },
};

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      players: { [player.id]: player },
      competitions: { [competition.id]: competition },
      seasons: [season],
      currentSeasonId: season.id,
      teamOfTournament: snapshots,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('TeamOfTournamentPage', () => {
  it('renders the XI with profile links', () => {
    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Team of the Tournament' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Star' })).toHaveAttribute('href', '/players/player:a');
    expect(screen.getByRole('option', { name: 'Premier League' })).toBeInTheDocument();
  });

  it('shows the empty state when no snapshots exist', () => {
    useCareerStore.setState({ career: makeGameState({ teamOfTournament: undefined }) });
    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);
    expect(screen.getByText('No team of the tournament yet')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/features/teamOfTournament/TeamOfTournamentPage.test.tsx`
Expected: FAIL — cannot find module `./TeamOfTournamentPage`.

- [ ] **Step 3: Implement the page**

Create `src/features/teamOfTournament/TeamOfTournamentPage.tsx` with:

```tsx
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, EmptyState, PageHeader, Select } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import type { GameState, TournamentXI } from '../../domain/types';
import { matchesCategory, type CompetitionCategory } from '../competitions/competitionFilters';
import { useCareerStore } from '../../store/careerStore';

const CATEGORIES: Array<[Exclude<CompetitionCategory, 'all'>, string]> = [
  ['top', 'Top leagues'],
  ['second', 'Second tiers'],
  ['third', 'Third tiers'],
  ['domestic_cups', 'Domestic cups'],
  ['super_cups', 'Super cups'],
  ['continental', 'Continental & club world'],
  ['youth', 'Youth'],
  ['international', 'International'],
];

function seasonYear(game: GameState, seasonId: string): number {
  return game.seasons.find((season) => season.id === seasonId)?.year ?? 0;
}

export function TeamOfTournamentPage() {
  const game = useCareerStore((state) => state.career);
  const snapshots = useMemo(
    () => Object.entries(game?.teamOfTournament ?? {})
      .sort((a, b) => seasonYear(game!, b[0]) - seasonYear(game!, a[0])),
    [game],
  );
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const [selectedCompetitionId, setSelectedCompetitionId] = useState('');
  const activeSnapshots: Record<string, TournamentXI> = snapshots.find(([id]) => id === selectedSeasonId)?.[1] ?? snapshots[0]?.[1] ?? {};

  if (!game || snapshots.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Team of the Tournament" description="The best XI of every competition, after each season." />
        <EmptyState title="No team of the tournament yet" description="Snapshots appear after you start the next season." />
      </div>
    );
  }

  const grouped = CATEGORIES
    .map(([category, label]) => ({
      label,
      items: Object.values(activeSnapshots)
        .filter((xi) => {
          const competition = game.competitions[xi.competitionId];
          return competition && matchesCategory(competition, category);
        })
        .sort((a, b) => (game.competitions[a.competitionId]?.name ?? '').localeCompare(game.competitions[b.competitionId]?.name ?? '')),
    }))
    .filter((group) => group.items.length > 0);
  const activeXI = activeSnapshots[selectedCompetitionId] ?? grouped[0]?.items[0];
  const activeSeasonId = snapshots.find(([id]) => id === selectedSeasonId)?.[0] ?? snapshots[0][0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team of the Tournament"
        description={`Best XIs for the ${formatSeasonLabel(seasonYear(game, activeSeasonId))} season.`}
      />
      <Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Select label="Season" value={activeSeasonId} onChange={(event) => {
            setSelectedSeasonId(event.target.value);
            setSelectedCompetitionId('');
          }}>
            {snapshots.map(([seasonId]) => (
              <option key={seasonId} value={seasonId}>{formatSeasonLabel(seasonYear(game, seasonId))}</option>
            ))}
          </Select>
          <Select label="Competition" value={activeXI?.competitionId ?? ''} onChange={(event) => setSelectedCompetitionId(event.target.value)}>
            {grouped.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map((xi) => (
                  <option key={xi.competitionId} value={xi.competitionId}>
                    {game.competitions[xi.competitionId]?.name ?? xi.competitionId}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>
      </Card>
      {activeXI ? (
        <Card title={`${activeXI.formation} · Best XI`}>
          <ol className="space-y-2">
            {activeXI.players.map((entry, index) => (
              <li key={`${entry.position}:${index}`} className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="w-12 shrink-0 text-xs tabular-nums text-[var(--muted)]">{entry.position}</span>
                  <Link
                    to={`/players/${entry.playerId}`}
                    className="truncate font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                  >
                    {game.players[entry.playerId]?.displayName ?? entry.playerId}
                  </Link>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]" title={entry.detail}>
                  {entry.score.toFixed(2)}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <EmptyState title="No XI for this competition" description="This competition had no eligible players." />
      )}
    </div>
  );
}
```

- [ ] **Step 4: Wire route and sidebar**

In `src/app/router.tsx`, add after the `awards` route (`:36`):

```tsx
      { path: 'team-of-tournament', ...lazyRoute(async () => (await import('../features/teamOfTournament/TeamOfTournamentPage')).TeamOfTournamentPage, 'team of the tournament') },
```

In `src/app/layout/Sidebar.tsx`, add `ListOrdered` to the `lucide-react` import list and add this item after the Awards item (`:33`):

```tsx
    { to: '/team-of-tournament', label: 'Team of the Tournament', icon: ListOrdered },
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- src/features/teamOfTournament/TeamOfTournamentPage.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/features/teamOfTournament src/app/router.tsx src/app/layout/Sidebar.tsx
git commit -m "feat: display team of the tournament page"
```

---

### Task 6: Full verification

**Files:** none (verification only).

**Interfaces:**
- Consumes: all tasks above.

- [ ] **Step 1: Run the full client suite**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 3: Run lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 4: Confirm commit state**

Run: `git log --oneline -6; git status --short`
Expected: five feature commits on `master`, clean working tree. If a verification-only fix was needed, commit it with `git commit -m "fix: team of the tournament verification"`.
