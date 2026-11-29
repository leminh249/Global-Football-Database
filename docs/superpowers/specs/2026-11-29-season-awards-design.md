# Season Awards — Design

**Date:** 2026-11-29
**Scope:** New subsystem in `src/sim/season/`, new `src/features/awards/` route, plus additive types/schema changes. Sub-project 1 of 3 (then team of the tournament, then agents).

## Intent & Why

The world currently records honors only for national teams (`NationalTeam.honors`) and derives club honors from fixtures. There is no player-level or manager-level recognition, and no lifetime "legend" status. Users finish a season and get no annual awards, even though all the raw material (per-match ratings, goals, assists, coach results, archived club history, international caps/goals) already exists.

This design adds seven annual awards computed once per completed season and kept as a snapshot so they survive the off-season stats reset and season rollover:

1. Ballon d'Or
2. Golden Boot
3. Young Player of the Year
4. Best Goalkeeper
5. Manager of the Year
6. Legendary (lifetime title)
7. Legendary Top Scorer (most career goals among legends)

All values are derived from match data at rollover time, not from `player.form` (which regresses to 5 every week and therefore only reflects late-season shape).

## Goals

1. Compute awards for the whole world (every club and national team), with a minimum-participation threshold.
2. Persist one immutable snapshot per season in `GameState.awards`, keyed by season id.
3. Show archived awards in a dedicated `/awards` page with a season selector and links to player/staff profiles.
4. Keep existing saves, exports, and imports valid without a schema version bump or migration.
5. Remain deterministic: the same world and seed always produce identical awards.

## Non-Goals & Anti-Goals

- Do **not** use `Player.form` as an award input.
- Do **not** add per-player or per-staff award arrays; awards are season snapshots, not person attributes.
- Do **not** modify `SCHEMA_VERSION` (`src/lib/version.ts`) or write a migration.
- Do **not** add referential-integrity checks for award person ids (see Constraints).
- Do **not** change the simulation engine, match engine, or existing stat aggregation helpers.
- Do **not** add badges to `PlayerPage` / `StaffMemberPage` in this sub-project.
- Do **not** build the team-of-the-tournament or agent features here; those are separate sub-projects.

## Constraints

- `finalizeSeasonHistory` (`src/sim/season/lifecycle.ts:488`) resets `player.seasonStats` at off-season week 0, so awards must read `season.matches`, `player.clubHistory`, and the cumulative international counters instead.
- Summer international tournaments advance during off-season weeks 1–8 (`src/sim/season/offseason.ts:159`), so awards cannot be computed at off-season week 0 without omitting World Cup performances.
- `startNextSeason` (`src/sim/season/offseason.ts:327`) mutates rosters, clubs, salaries, and staff immediately. Awards must be computed at the very start of that function, before `developPlayers`, `processRetirements`, `applyPromotionRelegation`, and related steps.
- `GameState.awards` is optional so that existing indexedDB saves and exported envelopes validate unchanged. Award entries are historical snapshots; a retired or moved person keeps the id, and import must not fail because of a stale award id.
- All ranking rules must be deterministic and tie-break on a stable field (`personId`) so results are reproducible.

## Approaches Considered

1. **Approach 1 (Selected): season snapshot in `GameState.awards`.** One computation at rollover, tiny persisted payload, automatic export/import via the existing whole-state envelope.
2. **Approach 2 (Not selected): pure derived selector over `seasons[].matches`.** No schema change, but recomputes on every render, can change after rollover, and cannot present a frozen annual result.
3. **Approach 3 (Not selected): `awards[]` on `Player` and `Staff`.** Makes profile badges easy but duplicates data across entities, requires touching both person schemas, and spreads one feature across many generation and validation paths.

## Architecture & Data Flow

### New types (`src/domain/types.ts`)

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

Add to `GameState`:

```ts
awards?: Record<SeasonId, SeasonAwards>;
```

All player award lists hold the top 10 entries. `legends` holds every qualifying legend. `legendTopScorer` holds the single top entry (or an empty array if nobody qualifies).

### Zod mirror (`src/domain/schema.ts`)

Add `awardEntrySchema`, `seasonAwardsSchema`, and `awards: z.record(z.string(), seasonAwardsSchema).optional()` to `gameStateObjectSchema`. Keep `personId` a plain string like other id fields; no cross-reference refinement.

### Computation module (`src/sim/season/awards.ts`)

`computeSeasonAwards(state: GameState, season: Season): SeasonAwards`

Single pass over `Object.values(season.matches)`:

- For every `pid` in `match.playerRatings`, accumulate `{ apps, ratingSum }` for that player. Only entries that are present count as an appearance.
- For every event of type `goal` or `penalty_goal`, increment the `playerId` goal count and the `relatedPlayerId` assist count when present. Exclude `own_goal`, `penalty_shootout_goal`, and `penalty_miss`.
- For coaches, use `match.homeCoachId` / `match.awayCoachId`. Win/draw/loss comes from `homeScore` vs `awayScore`; when level and both penalty scores are non-null, the higher penalty score wins. Otherwise it is a draw. Accumulate `{ matches, wins, draws }` per coach.

Then derive each category with these exact rules:

| Category | Eligibility | Ranking score | Tie-break |
| --- | --- | --- | --- |
| Ballon d'Or | player `apps >= 10` | `ratingSum / apps` | goals desc, assists desc, `personId` asc |
| Golden Boot | player `apps >= 10` | goals | assists desc, `personId` asc |
| Young Player | player `apps >= 10`, age at Jan 1 of `season.year` `<= 21` | `ratingSum / apps` | goals desc, assists desc, `personId` asc |
| Best Goalkeeper | player `position === 'GK'`, `apps >= 10` | `ratingSum / apps` | goals desc, `personId` asc |
| Manager of the Year | staff `matches >= 10` | `wins * 3 + draws` | win rate desc, `personId` asc |
| Legendary | see below | career club goals + international goals | `personId` asc |
| Legendary Top Scorer | first entry of `legends` | same as Legendary | already ordered |

Legendary eligibility is evaluated against lifetime totals:

- `clubGoals = sum(player.clubHistory[].goals)`
- `clubApps = sum(player.clubHistory[].appearances)`
- `intlCaps = player.internationalCaps ?? 0`
- `intlGoals = player.internationalGoals ?? 0`
- Qualifies when `clubGoals >= 100`, `clubApps >= 200`, `intlCaps >= 20`, and `intlGoals >= 10`.

These four numbers live in one exported constant block in `awards.ts` so they can be tuned later.

`detail` is a short human-readable string built from the same inputs, e.g. `8.42 avg rating · 31 goals · 12 assists`, `31 goals`, or `112 apps · 68 goals`.

Age is computed from `player.birthDate` at January 1 of `season.year`, so a player turning 22 during the season remains eligible for that season's Young Player award.

### Integration point (`src/sim/season/offseason.ts`)

At the top of `startNextSeason`, immediately after `assertWorldReadyForNextSeason(state)`:

```ts
state.awards ??= {};
state.awards[oldSeason.id] = computeSeasonAwards(state, oldSeason);
```

This runs before any rollover mutation. If a season has no matches, all award arrays are empty; no error is thrown.

### UI (`src/features/awards/AwardsPage.tsx`)

- Lazy route `/awards` in `src/app/router.tsx`, sidebar item "Awards" with the lucide `Award` icon in `src/app/layout/Sidebar.tsx`.
- Season selector lists seasons with a stored award snapshot, newest year first. Default selection is the newest.
- Render a heading with the season year, then seven cards. Each card shows the winner's name (linked to `/players/:playerId` or `/staff/:staffId`), score, detail, and a ranked top-10 list. The Legendary card shows all qualifying legends and highlights the Legendary Top Scorer.
- Empty state: "Awards appear after you start the next season." shown when `game.awards` has no entries.
- Reuse existing design tokens, card primitives, and link patterns from `src/features/competitions/CompetitionPage.tsx` (`StatsPanel` / `ScorerTable`). No new dependencies.

## Error Handling & Edge Cases

- Missing `awards` is treated as `{}` everywhere it is read.
- A season with zero matches or no qualifying players produces an empty snapshot, not a crash.
- Free agents are eligible for player awards because ratings come from matches, not from current `clubId`.
- `personId` in an award is never dereferenced during import validation; the UI resolves the display name from the current `players` / `staff` maps at render time and falls back to the id when a person is missing.
- Recomputing awards for the same season id overwrites that snapshot deterministically; no merge logic is needed.

## Testing Strategy (TDD — tests before implementation)

1. `src/sim/season/awards.test.ts`
   - Empty season returns seven empty lists.
   - Minimum-appearance threshold excludes a one-match high-rating player.
   - Ballon d'Or ranks by average rating and breaks ties by goals, assists, then id.
   - Golden Boot counts only `goal` and `penalty_goal`; own goals and shootout goals do not count.
   - Young Player respects the January 1 age cutoff at 21.
   - Best Goalkeeper considers only `position === 'GK'`.
   - Manager of the Year uses `wins * 3 + draws`, resolves shootouts, and enforces the 10-match floor.
   - Legendary requires all four lifetime thresholds; Legendary Top Scorer is the highest qualifying total.
   - Two calls with the same state produce deeply equal results.
2. `src/sim/season/offseason.test.ts` — after `startNextSeason`, `state.awards[oldSeason.id]` exists and the new season has no award entry.
3. `src/domain/schema.test.ts` — a state without `awards` still validates; a state with awards validates and survives export/import round-trip.
4. `src/features/awards/AwardsPage.test.tsx` — renders all seven categories with profile links, and renders the empty state when no snapshots exist.

Full client suite (`npm test`), typecheck (`npm run typecheck`), and lint (`npm run lint`) must pass before the sub-project is considered done.

## Files Touched

- `src/domain/types.ts` — new award types; `GameState.awards`.
- `src/domain/schema.ts` — Zod mirrors.
- `src/sim/season/awards.ts` — new computation module.
- `src/sim/season/offseason.ts` — integration call at rollover start.
- `src/app/router.tsx`, `src/app/layout/Sidebar.tsx` — route and nav item.
- `src/features/awards/AwardsPage.tsx` — new page.
- Tests: `src/sim/season/awards.test.ts`, `src/sim/season/offseason.test.ts`, `src/domain/schema.test.ts`, `src/features/awards/AwardsPage.test.tsx`.

## Risks & Follow-ups

- The four Legendary thresholds are design choices, not domain facts; they are isolated in one constant block for later tuning.
- Awards only appear after the user presses "Start next season"; this is the only point where all domestic and summer competitions are complete and rosters are still pre-rollover.
- No per-player badges are added in this sub-project; that would require a second pass over `PlayerPage` and `StaffMemberPage`.
