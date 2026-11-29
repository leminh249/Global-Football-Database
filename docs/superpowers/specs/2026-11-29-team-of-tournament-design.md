# Team of the Tournament — Design

**Date:** 2026-11-29
**Scope:** New subsystem in `src/sim/season/`, new `src/features/teamOfTournament/` route, additive types/schema changes, and expansion of the shared formation catalogue. Sub-project 2 of 3 (sub-project 1 was season awards; sub-project 3 is agents).

## Intent & Why

Season awards snapshot the best people of a season, but nothing records the best XI of each individual competition. Users complete a league, cup, continental run, or World Cup and have no per-tournament lineup to look back on. All raw material already exists in `season.matches` (`playerRatings`, events, lineups).

At the same time, match generation only knows six formations, which makes team setup repetitive. Because formations are derived from `FORMATION_SLOTS`, adding more entries automatically reaches coach preferences, random match formation selection, and this new XI feature without touching the match engine.

## Goals

1. After each completed season, store one best XI per competition that had matches.
2. Cover club and international competitions, including U20; exclude only qualifiers and friendlies.
3. Choose the best-fitting formation for each competition from the full formation catalogue.
4. Show the stored XI per season and competition in a dedicated page.
5. Expand the formation catalogue from 6 to 12 without adding new positions or changing match-engine rules.
6. Keep existing saves, exports, and imports valid without a schema version bump or migration.
7. Stay deterministic: same world and seed always produce identical snapshots.

## Non-Goals & Anti-Goals

- Do **not** store XI snapshots on `Player`, `Staff`, `Club`, or `NationalTeam`.
- Do **not** add badges to player/staff profile pages.
- Do **not** modify `SCHEMA_VERSION` (`src/lib/version.ts`) or write a migration.
- Do **not** add new `Position` values (WB, SW, etc.) — the new formations reuse the existing ten positions.
- Do **not** add a formation editor UI; coaches keep their generated `preferredFormation`.
- Do **not** compute the XI from `player.form` or live `seasonStats` — those reset during off-season.

## Decisions

- **Competition scope:** every competition present in `season.matches`, except `international_qualifier` and `international_friendly`. `international_u20`, `youth`, domestic leagues/cups, continental competitions, `club_world_cup`, and senior international tournaments all count.
- **Eligibility:** a player needs at least 3 appearances in that competition (`TEAM_XI_MIN_APPEARANCES = 3`).
- **Ranking:** average `playerRatings` value in that competition, then goals, then assists, then `playerId` ascending.
- **Formation:** for each formation in `FORMATION_SLOTS`, fill each slot greedily with the highest-ranked remaining eligible player by `getPositionRating(player, slot, getOverallRating(player))`, tie-broken by competition average rating then `playerId`. Keep the formation with the highest total position rating; ties break on formation key order.
- **Snapshot shape:** one `TournamentXI` per competition, keyed by season id then competition id.
- **New formations (6):** `4-5-1`, `4-4-1-1`, `4-3-2-1`, `4-2-1-3`, `4-3-1-2`, `5-4-1`. Each has 11 slots, exactly one GK, and repeats only `CB`/`CM`/`DM`/`ST` labels, matching the existing invariant.

## Constraints

- `finalizeSeasonHistory` (`src/sim/season/lifecycle.ts:489`) resets `player.seasonStats` at off-season week 0, while summer tournaments are simulated in off-season weeks 1–8 (`src/sim/season/offseason.ts:174-200`). The XI must be computed from `season.matches`, not live stats.
- `startNextSeason` (`src/sim/season/offseason.ts:366-461`) mutates rosters and competitions; computation must run before those mutations, immediately after the awards snapshot at `:374-375`.
- `RolloverDelta` (`src/sim/delta.ts:80-90`, merge at `:742`) carries explicit game-state fields. A new optional GameState field must be added there or the worker will drop the snapshot at rollover.
- `GameState.teamOfTournament` is optional so existing indexedDB saves and exported envelopes validate unchanged; unresolved player ids must not break import validation.
- All ordering must tie-break on stable ids so results are reproducible.

## Architecture & Data Flow

### New types (`src/domain/types.ts`)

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

Add to `GameState`:

```ts
teamOfTournament?: Record<SeasonId, Record<CompetitionId, TournamentXI>>;
```

`players` holds up to 11 entries — one per filled slot. When fewer than 11 players clear the appearance threshold, remaining slots stay unfilled and the UI renders them as empty; a competition with no eligible players has an empty array but still gets a snapshot. `score` is the player's competition average rating.

### Zod mirror (`src/domain/schema.ts`)

Add `tournamentXIEntrySchema`, `tournamentXISchema`, and
`teamOfTournament: z.record(z.string(), z.record(z.string(), tournamentXISchema)).optional()`
to `gameStateObjectSchema` (`:617-633`). `playerId` stays a plain string like award `personId`; no cross-reference refinement.

### Computation module (`src/sim/season/teamOfTournament.ts`)

`computeTeamOfTournament(state: GameState, season: Season): Record<CompetitionId, TournamentXI>`

- Iterate `Object.values(season.matches)`, skip matches whose `competitionId` is missing from `state.competitions` or whose `type` is `international_qualifier` / `international_friendly`.
- Group tallies per competition using the same `playerRatings` and goal/assist event logic as `awards.ts:77-87` (`goal` and `penalty_goal` only).
- Ignore ids that are no longer present in `state.players` (stale snapshots must not break computation).
- Keep players with `apps >= TEAM_XI_MIN_APPEARANCES`; compute `average = ratingSum / apps` rounded to two decimals.
- For each formation key, greedily assign slots using `getPositionRating` (`src/domain/ratings.ts:45-57`) with `getOverallRating`, consuming each player once. Sum the position ratings; pick the highest total.
- Build `detail` as a short string from the same tallies, e.g. `8.42 avg rating · 31 goals · 12 assists`.
- Expose thresholds and scoring constants in one block.

### Integration (`src/sim/season/offseason.ts`)

At the top of `startNextSeason`, immediately after the awards snapshot:

```ts
state.teamOfTournament ??= {};
state.teamOfTournament[oldSeason.id] = computeTeamOfTournament(state, oldSeason);
```

No entry is created for competitions with zero eligible players.

### Rollover delta (`src/sim/delta.ts`)

Add `teamOfTournament?: GameState['teamOfTournament']` to `RolloverDelta` (`:80-90`) and include it in the merge (`:742`) alongside `awards`. Verify the worker path (`src/sim/worker.ts`) preserves the field through the existing delta wiring.

### Formation catalogue (`src/domain/types.ts`, `src/domain/schema.ts`, `src/domain/constants.ts`)

Extend the `Formation` union (`:18`), `formationSchema` enum (`:19`), and `FORMATION_SLOTS` (`:37-44`) with the six new formations below. All consumers derive the list from `Object.keys(FORMATION_SLOTS)`, so coach generation (`src/sim/generation/staff.ts:34`, `src/sim/international/staff.ts:21`) and match generation (`src/sim/match/lineup.ts:16,32-36`) pick them up automatically.

| Formation | Slots |
| --- | --- |
| `4-5-1` | GK, LB, CB, CB, RB, LW, CM, CM, CM, RW, ST |
| `4-4-1-1` | GK, LB, CB, CB, RB, LW, CM, CM, RW, AM, ST |
| `4-3-2-1` | GK, LB, CB, CB, RB, CM, CM, CM, LW, AM, ST |
| `4-2-1-3` | GK, LB, CB, CB, RB, DM, DM, AM, LW, ST, RW |
| `4-3-1-2` | GK, LB, CB, CB, RB, DM, CM, CM, AM, ST, ST |
| `5-4-1` | GK, LB, CB, CB, CB, RB, LW, CM, CM, RW, ST |

### UI (`src/features/teamOfTournament/TeamOfTournamentPage.tsx`)

- Lazy route `/team-of-tournament` in `src/app/router.tsx` and a sidebar item in `src/app/layout/Sidebar.tsx`, mirroring the `/awards` route.
- Season selector lists seasons with snapshots, newest first. Competition selector lists competitions with an XI for the selected season, grouped by category using `src/features/competitions/competitionFilters.ts`.
- Render the selected formation with its slot labels, each filled player linked to `/players/:id` with score and detail; unfilled slots display a dash. Reuse `Card`, `EmptyState`, `PageHeader`, `Select`, and `Flag` from existing components. No new dependency.

## Error Handling & Edge Cases

- Missing `teamOfTournament` is treated as `{}` everywhere it is read.
- A season with no matches, or a competition with no eligible players, produces no snapshot — no crash.
- Qualifier and friendly ids are skipped even if they have matches; U20 matches are included.
- Player ids are never dereferenced during import validation; the UI resolves names from the current `players` map and falls back to the id.
- Recomputing a season id overwrites its snapshots deterministically; no merge logic.
- Every new formation has exactly 11 slots and one GK so persisted lineups still pass `starters.length(11)`.

## Testing Strategy (TDD — tests before implementation)

1. `src/sim/season/teamOfTournament.test.ts`
   - Empty season returns `{}`.
   - Qualifier and friendly matches are skipped; U20 matches are included.
   - Matches are grouped by competition id, not aggregated across the whole season.
   - A player with fewer than 3 appearances in a competition is excluded.
   - Ranking tie-breaks: rating, goals, assists, `playerId`.
   - The formation with the best total position rating is selected and stored.
   - Two calls with the same state produce deeply equal results.
2. `src/sim/season/offseason.test.ts` — after `startNextSeason`, the old season has snapshots and the new season has none.
3. `src/domain/schema.test.ts` — state without `teamOfTournament` validates; state with it survives export/import round-trip; new formations validate in lineup and coach schemas.
4. `src/sim/match/lineup.test.ts` — generated lineups are valid for each of the 12 formations (11 starters, one GK).
5. `src/features/teamOfTournament/TeamOfTournamentPage.test.tsx` — renders 11 slots with profile links and an empty state.
6. Full `npm test`, `npm run typecheck`, `npm run lint` must pass before the sub-project is done.

## Files Touched

- `src/domain/types.ts` — new XI types, `GameState.teamOfTournament`, six new `Formation` values.
- `src/domain/schema.ts` — Zod mirrors, `formationSchema` enum, optional GameState field.
- `src/domain/constants.ts` — six new `FORMATION_SLOTS`.
- `src/sim/season/teamOfTournament.ts` — new computation module.
- `src/sim/season/offseason.ts` — snapshot call at rollover start.
- `src/sim/delta.ts` — `RolloverDelta` field and merge; `src/sim/worker.ts` if needed.
- `src/app/router.tsx`, `src/app/layout/Sidebar.tsx` — route and nav item.
- `src/features/teamOfTournament/TeamOfTournamentPage.tsx` — new page.
- Tests: `teamOfTournament.test.ts`, `offseason.test.ts`, `schema.test.ts`, `lineup.test.ts`, `TeamOfTournamentPage.test.tsx`.
- `docs/superpowers/specs/2026-11-29-team-of-tournament-design.md` — this document.

## Risks & Follow-ups

- Formation choice optimises attribute fit (`getPositionRating`), not tournament performance alone; the XI ranking still uses match ratings, so a high-rated player can lose his slot to a better positional fit.
- There are many competitions per season; snapshots are small (11 rows each) but the map grows with seasons.
- No per-player badges in this sub-project; that remains a separate pass.
- The agents sub-project (sub-project 3) is still untouched.
