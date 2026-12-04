# Club & Player Honors, Competition Achievements, and Per-Tournament Awards — Design

**Date:** 2026-12-04
**Scope:** Additive optional `TournamentXI.awards` snapshot in `src/domain/` + `src/sim/season/teamOfTournament.ts`, cached club/player achievement and individual award queries in `src/features/`, and upgraded UI on `ClubPage`, `PlayerPage`, `TeamOfTournamentPage`, and `CompetitionPage`.

## Intent & Why

Currently, honors and competition achievements are heavily skewed toward national teams:
- `NationalTeamPage` and `PlayerPage` display structured international honors (Winner, Runner-up, 3rd place) with competition logos and placement badges.
- `ClubPage` only shows flat winner-only badges (`getClubHonors`) and a league-only `Season history` table (`getClubSeasonHistory`), omitting runner-up finishes, domestic cups, super cups, continental competitions, Club World Cup, and youth competitions.
- `PlayerPage` displays **no** club honors, **no** club competition achievements (e.g. Champions League semi-final, league title, domestic cup runner-up), and **no** individual awards (`GameState.awards` or `GameState.teamOfTournament`).
- Competitions (both club and international) compute a `Team of the Tournament` XI at season rollover, but do not award dedicated per-competition individual honors (**Best Player**, **Best Goalkeeper**, **Best Young Player**).

This feature brings club competitions, player profiles, and tournament awards up to full parity: every club and player page clearly shows all trophies, detailed stage/finish achievements per competition and season, and individual awards — always explicitly naming the competition and season.

## Goals

1. **Per-tournament individual awards (club & international):** Every competition eligible for `Team of the Tournament` awards **Best Player**, **Best Goalkeeper**, and **Best Young Player** at season rollover, persisted as an optional immutable snapshot on `TournamentXI` with a deterministic fallback for older saves.
2. **Club honors & detailed competition achievements (`ClubPage`):** Display a structured Trophy Cabinet / Honors summary (Winner, Runner-up, 3rd place) grouped by competition, plus a full Competition History table covering **all** club competition types (leagues, domestic cups, domestic super cups, continental cups, continental super cups, Club World Cup, youth) with explicit competition names, seasons, and exact achievements (Winner, Runner-up, 3rd place, Semi-final, Quarter-final, Round of 16, Play-off, Group/League phase, or league finish `#N of M`).
3. **Player club honors, achievements & individual awards (`PlayerPage`):** Display (a) **Individual Awards** (Season Awards from `GameState.awards`, per-competition Best Player / Best Goalkeeper / Best Young Player, and Team of the Tournament XI selections — each naming the exact competition and season), (b) **Club Honors** (Winner / Runner-up / 3rd place across club competitions), and (c) **Club Competition Achievements** (detailed per-season, per-competition breakdown with club, achievement/stage, apps, goals, assists) alongside existing international honors and history.
4. **Tournament awards visibility (`TeamOfTournamentPage` & `CompetitionPage`):** Surface Best Player, Best Goalkeeper, and Best Young Player directly on both pages for every completed competition (club and international).
5. **Zero breaking changes to saves:** Keep `SCHEMA_VERSION` unchanged, avoid duplicating honor arrays onto `Player` or `Club` entities, and ensure existing saves immediately display derived club/player achievements and fallback tournament awards without migration.

## Non-Goals & Anti-Goals

- Do **not** add `honors[]` or `awards[]` arrays to `Club` or `Player` domain entities (prevents save bloat and stale duplication).
- Do **not** bump `SCHEMA_VERSION` or write a save migration.
- Do **not** modify `StaffMemberPage` in this task (out of requested scope; club and player pages only).
- Do **not** alter existing simulation rules, match engine, or `getClubHonors` / `getClubSeasonHistory` function signatures (keep backward compatibility for existing callers and tests).
- Do **not** count incomplete / in-progress current-season standings or active knockout runs as completed trophies/honors; clearly mark in-progress competitions as such in achievement tables.
- Do **not** show international qualifiers (`international_qualifier`, `u20_qualifier`) or friendlies (`international_friendly`) in per-tournament awards (match existing `computeTeamOfTournament` exclusion rules).

## Constraints

- `GameState` snapshots are validated by Zod (`src/domain/schema.ts`); any new persisted fields must be `.optional()` and must not introduce strict cross-reference failures for retired/moved players.
- `computeTeamOfTournament` runs at rollover in `startNextSeason` (`src/sim/season/offseason.ts:440`) before rosters/ages/retirements are mutated.
- Existing indexedDB saves may have `teamOfTournament[seasonId][compId]` without the new `awards` field; UI/query code must gracefully derive `bestPlayer` and `bestGoalkeeper` from `xi.players` and `bestYoungPlayer` from `season.matches` when `xi.awards` is absent.
- Query performance must stay fast on full 211-nation worlds (130k+ players, tens of thousands of matches): all match-scanning indexes must be cached in a `WeakMap<GameState, { key: string; index }>` keyed by `state.updatedAt`, following the exact pattern of `buildInternationalIndex` in `src/features/queries.ts`.
- All rankings and tie-breakers must be 100% deterministic (final tie-breaker on `playerId` ascending).

## Approaches Considered

1. **Approach 1 (Selected): Optional `awards` snapshot on `TournamentXI` + WeakMap-cached derived query index for club/player achievements.**
   - Extends `TournamentXI` with optional `awards?: TournamentAwards` computed once at rollover inside `computeTeamOfTournament`, with automatic read-time fallback for older saves.
   - Derives club honors, club competition achievements, player club achievements, and player individual awards in WeakMap-cached single-pass indexes in `src/features/queries.ts`.
   - *Why selected:* Freezes per-tournament awards alongside `GameState.awards` and `teamOfTournament` with tiny payload size, preserves 100% compatibility with old saves, and requires zero migration.
2. **Approach 2 (Not selected): Pure derived queries with no schema additions.**
   - Avoids touching `types.ts` / `schema.ts`, but prevents freezing `bestYoungPlayer` in the season snapshot and forces scanning `season.matches` for every tournament on every load.
3. **Approach 3 (Not selected): Persist `honors[]` directly on `Club` and `Player`.**
   - Violates the repository's established snapshot design (`2026-11-29-season-awards-design.md`), bloats save/export files across 130k+ players, and would not backfill historical seasons in existing saves.

## Architecture & Data Flow

### 1. Domain Types & Zod Schema (`src/domain/types.ts`, `src/domain/schema.ts`)

Add `TournamentAwards` reusing `TournamentXIEntry`:

```ts
export interface TournamentAwards {
  bestPlayer?: TournamentXIEntry;
  bestGoalkeeper?: TournamentXIEntry;
  bestYoungPlayer?: TournamentXIEntry;
}

export interface TournamentXI {
  seasonId: SeasonId;
  competitionId: CompetitionId;
  formation: Formation;
  players: TournamentXIEntry[];
  awards?: TournamentAwards;
}
```

In `src/domain/schema.ts`, add:
- `tournamentAwardsSchema = z.object({ bestPlayer: tournamentXIEntrySchema.optional(), bestGoalkeeper: tournamentXIEntrySchema.optional(), bestYoungPlayer: tournamentXIEntrySchema.optional() })`
- `awards: tournamentAwardsSchema.optional()` on `tournamentXISchema`.

No `SCHEMA_VERSION` change and no cross-reference refinements on `awards`.

### 2. Per-Tournament Awards Computation (`src/sim/season/teamOfTournament.ts`)

Inside `computeTeamOfTournament(state, season)` — which iterates every non-excluded competition (`league`, `cup`, `domestic_cup`, `domestic_super_cup`, `continental`, `continental_super_cup`, `club_world_cup`, `youth`, `international_tournament`, `international_nations_league`, `international_regional`, `international_u20` excluding `u20_qualifier` & `international_friendly`) — compute `awards` alongside `best.picks`:

- **Single-match Super Cups (`competition.format === 'single_match_final'` or `type` in `domestic_super_cup` / `continental_super_cup`):**
  - Use `minApps = 1` (instead of `TEAM_XI_MIN_APPEARANCES = 3`) and do **not** drop players below the `6.8` rating floor when forming the XI, so the Best XI picks the 11 highest-rated players in the best formation from that single match.
  - Because the Best XI now has 11 players, Super Cups also receive all 3 per-tournament individual awards (`bestPlayer`, `bestGoalkeeper`, `bestYoungPlayer` with `minApps = 1`).
- **All other competitions:** keep `minApps = Math.max(TEAM_XI_MIN_APPEARANCES, Math.ceil(tournamentLength / 2))` and the `6.8` average-rating floor unchanged.

- **Best Player (`bestPlayer`):**
  - Derived strictly from `best.picks` (the selected Team of the Tournament XI).
  - Pick the entry with the highest `candidate.merit`, tie-breaking by `candidate.rating` desc, `candidate.goals` desc, `candidate.assists` desc, `candidate.playerId` asc.
  - Undefined only if `best.picks` is empty.
- **Best Goalkeeper (`bestGoalkeeper`):**
  - Derived strictly from `best.picks`: the `GK` entry in the selected Team of the Tournament XI (if present).
- **Best Young Player (`bestYoungPlayer`):**
  - Evaluated across **all** players with `tally.apps >= minApps` in that competition during `season` whose age at `${season.year}-01-01` is `<= 21` (`getAge(player.birthDate, `${season.year}-01-01`) <= 21`, matching `Young Player of the Year` in `src/sim/season/awards.ts`).
  - Note: Youth competitions (`youth`, `international_u20`) use the exact same rule (all participants are <= 21, so the top eligible young player wins).
  - Prefer candidates with `average >= 6.8 - 1e-9` (same quality floor as Team of the Tournament), ranked by `compareCandidates` (`merit` desc, `rating` desc, `goals` desc, `assists` desc, `playerId` asc).
  - Fallback: if no U21 player in the competition reached `average >= 6.8`, pick the highest-ranked U21 player meeting `tally.apps >= minApps` using `compareCandidates` so tournaments with young participants still produce a winner.
  - Formatted as a `TournamentXIEntry` (`playerId`, `position: player.position`, `score: rating`, `detail`, optional `clubId` via `resolveSeasonClubId`).

Export a deterministic helper `resolveTournamentAwards(state, seasonId, competitionId)` for reading snapshot awards with legacy fallback:
- Reads `state.teamOfTournament?.[seasonId]?.[competitionId]` (finalized post-rollover snapshots only, matching `TeamOfTournamentPage` behavior — no live/provisional computation before rollover).
- If `xi` does not exist or `xi.players.length === 0`, returns `null`.
- If `xi.awards` is present, returns `xi.awards` directly.
- Otherwise (legacy save):
  - `bestPlayer`: highest `score` in `xi.players` (tie-break: parsed goals desc, parsed assists desc, `playerId` asc).
  - `bestGoalkeeper`: `xi.players.find(p => p.position === 'GK')`.
  - `bestYoungPlayer`: computed from `season.matches` for that competition using the exact same U21 rule above if `season` is present in `state.seasons`, otherwise best U21 inside `xi.players`.

Also ensure `TeamOfTournamentPage` uses `resolveTournamentAwards`'s `bestPlayer` as its MVP so the MVP badge on the pitch/list is 100% consistent with Best Player.

### 3. Club & Player Achievements and Individual Awards Index (`src/features/queries.ts`)

Add a WeakMap-cached index `ClubAchievementsIndex` keyed by `state.updatedAt` (same caching pattern as `internationalIndexCache`), covering all club competition types:
`CLUB_COMPETITION_TYPES = new Set(['league', 'cup', 'domestic_cup', 'domestic_super_cup', 'continental', 'continental_super_cup', 'club_world_cup', 'youth'])`.

#### Achievement Outcomes & Types

```ts
export type ClubAchievementOutcome =
  | 'winner'
  | 'runner_up'
  | 'third_place'
  | 'fourth_place'
  | 'semi_final'
  | 'quarter_final'
  | 'round_of_16'
  | 'playoff'
  | 'group_stage'
  | 'league_phase'
  | 'round_of_32'
  | 'preliminary'
  | 'league_finish'
  | 'in_progress';

export interface ClubCompetitionAchievement {
  seasonId: SeasonId;
  seasonYear: number;
  competitionId: CompetitionId;
  competitionName: string;
  competitionType: CompetitionType;
  clubId: ClubId;
  outcome: ClubAchievementOutcome;
  label: string;          // e.g. 'Winner', 'Runner-up', '3rd place', 'Semi-final', '#4 of 20'
  completed: boolean;     // false only when competition is still ongoing for this club
  isHonor: boolean;       // true iff completed && outcome in ('winner', 'runner_up', 'third_place')
  rank?: number;          // league finish 1..N (when type === 'league')
  totalTeams?: number;    // league team count
  points?: number;        // league points
  played?: number;        // league matches played
}

export interface ClubHonorSummaryRow {
  competitionId: CompetitionId;
  competitionName: string;
  competitionType: CompetitionType;
  winners: SeasonId[];     // newest first
  runnersUp: SeasonId[];   // newest first
  thirdPlaces: SeasonId[]; // newest first
}

export interface PlayerClubAchievement extends ClubCompetitionAchievement {
  appearances: number;
  goals: number;
  assists: number;
}

export type PlayerIndividualAwardKind =
  | 'ballon_dor'
  | 'golden_boot'
  | 'young_player'
  | 'best_goalkeeper'
  | 'legend'
  | 'legend_top_scorer'
  | 'tournament_best_player'
  | 'tournament_best_goalkeeper'
  | 'tournament_best_young_player'
  | 'team_of_tournament';

export interface PlayerIndividualAward {
  kind: PlayerIndividualAwardKind;
  title: string;                // e.g. "Ballon d'Or", "Best Player", "Team of the Tournament"
  seasonId: SeasonId;
  seasonYear: number;
  competitionId?: CompetitionId;
  competitionName?: string;     // always set for tournament_* and team_of_tournament
  clubId?: ClubId;
  rank?: number;                // 1, 2, 3 for SeasonAwards podium; undefined for single-winner/XI awards
  score: number;
  detail: string;
}
```

#### Resolution Rules for Each Club Competition in Each Season

For each `season` (newest first) and each club competition present in the **union** of `Object.keys(season.competitionClubs)` and `season.fixtures.map(f => f.competitionId)` where `CLUB_COMPETITION_TYPES.has(competition.type)`:

*Participating clubs* for a non-league competition are the union of `season.competitionClubs[competitionId]` and all `homeClubId` / `awayClubId` appearing in completed fixtures for `competitionId` in `season`, **except** for continental preliminary dropouts that continued into a lower continental competition: if `competition.type === 'continental'`, `clubId` is NOT in `season.competitionClubs[competitionId]`, all of `clubId`'s completed fixtures in `competitionId` were in `stage === 'preliminary'`, AND `clubId` participated in another `continental` competition in the same season (e.g. dropped from C1 preliminary into C2, or C2 preliminary into C3), skip the preliminary dropout row so only the lower continental competition's achievement is recorded. Clubs eliminated in the lowest tier's preliminary round (e.g. C3 preliminary losers that do not play in any other continental competition that season) keep their `'Preliminary round'` row.

1. **League (`competition.type === 'league'`):**
   - Compute table once via `getCompetitionTable(season, competitionId)` (`totalTeams = table.length`).
   - `allCompleted = compFixtures.length > 0 && compFixtures.every(f => f.status === 'completed')`.
   - For each row at `index` (`rank = index + 1`):
     - If `allCompleted`:
       - `rank === 1`: `outcome: 'winner'`, `label: 'Winner'`, `completed: true`, `isHonor: true`.
       - `rank === 2`: `outcome: 'runner_up'`, `label: 'Runner-up'`, `completed: true`, `isHonor: true`.
       - `rank === 3`: `outcome: 'third_place'`, `label: '3rd place'`, `completed: true`, `isHonor: true`.
       - `rank >= 4`: `outcome: 'league_finish'`, `label: '#${rank} of ${totalTeams}'`, `completed: true`, `isHonor: false`.
     - Else (ongoing):
       - `outcome: 'in_progress'`, `label: '#${rank} of ${totalTeams}'`, `completed: false`, `isHonor: false`.

2. **Knockout / Cup / Continental / Super Cup / Club World Cup / Youth (`competition.type !== 'league'`):**
   - Inspect all fixtures of `competitionId` in `season`:
     - If a completed `final` fixture exists (`matchId !== null`):
       - Winner (`getMatchWinner(match)`) → `outcome: 'winner'`, `label: 'Winner'`, `completed: true`, `isHonor: true`.
       - Other finalist → `outcome: 'runner_up'`, `label: 'Runner-up'`, `completed: true`, `isHonor: true`.
     - If a completed `third_place` fixture exists (`matchId !== null`):
       - Winner → `outcome: 'third_place'`, `label: '3rd place'`, `completed: true`, `isHonor: true`.
       - Loser → `outcome: 'fourth_place'`, `label: '4th place'`, `completed: true`, `isHonor: false`.
     - For every other participating club (from the union above) that has played at least one completed fixture in `competitionId`:
       - Find its highest completed fixture stage using `STAGE_ORDER` (`preliminary < round_of_32 < league_phase = group_stage < playoff < round_of_16 < quarter_final < semi_final < third_place < final`).
       - Has upcoming scheduled fixture in `competitionId`? If yes AND `season.id === state.currentSeasonId` AND `season.continentalStages[competitionId] !== 'complete'`, then `completed: false`, `outcome: 'in_progress'`, `label: getFixtureStageLabel(highestStage) ?? 'In progress'`.
       - Otherwise `completed: true`, `outcome: highestStage`, `label: getFixtureStageLabel(highestStage) ?? 'Participated'`, `isHonor: false`.
     - Clubs in `competitionClubs` with 0 completed fixtures yet in the active season are omitted until they play, avoiding empty noise rows.

#### Player Participation Mapping

In the same single pass over `season.matches` (skipping matches where both teams are national teams):
- For each club match (`!isNationalTeamId(teamId)`), for every `playerId` in `lineup.starters` and `lineup.bench` where `typeof match.playerRatings[playerId] === 'number'`, accumulate `{ appearances, goals, assists }` per `(playerId, seasonId, competitionId, clubId)`.
- Join each player's `(seasonId, competitionId, clubId)` participation buckets against the resolved `ClubCompetitionAchievement` map.
- This guarantees:
  - A player transferred or loaned mid-season only receives credit for competitions and clubs they actually played in.
  - Players immediately see club achievements across all simulated seasons on existing saves.

#### Player Individual Awards Aggregation

- From `state.awards` (skip provisional in-progress current-season snapshots: include a season only if `seasonId !== state.currentSeasonId` OR the current season has finished all off-season matches, i.e. `currentSeason.phase === 'offseason' && currentSeason.offseasonWeek >= 8`):
  - For `ballonDor`, `goldenBoot`, `youngPlayer`, `bestGoalkeeper`: include entries where `rank <= 3` (index 0 → Winner, index 1 → 2nd, index 2 → 3rd).
  - For `legends`: include only qualified legends (`!entry.detail.startsWith('Contender')`), deduplicated across seasons by keeping the most recent qualifying season snapshot.
  - For `legendTopScorer`: include only `#1` (`legendTopScorer[0]`) when it is a qualified legend (`!entry.detail.startsWith('Contender')`), deduplicated across seasons by keeping the most recent qualifying season snapshot.
- From `state.teamOfTournament` (for every season & competition):
  - If `playerId` is in `xi.players`: emit `team_of_tournament` with `competitionId`, `competitionName`, `seasonId`, `seasonYear`, `clubId`, `score`, `detail`.
  - Resolve `awards = resolveTournamentAwards(state, seasonId, competitionId)`:
    - If `awards.bestPlayer?.playerId === playerId`: emit `tournament_best_player` (`Best Player`).
    - If `awards.bestGoalkeeper?.playerId === playerId`: emit `tournament_best_goalkeeper` (`Best Goalkeeper`).
    - If `awards.bestYoungPlayer?.playerId === playerId`: emit `tournament_best_young_player` (`Best Young Player`).
- Sort `PlayerIndividualAward[]` newest season first, then award prestige (`ballon_dor` → `golden_boot` → `best_goalkeeper` → `young_player` → `legend_top_scorer` → `legend` → `tournament_best_player` → `tournament_best_goalkeeper` → `tournament_best_young_player` → `team_of_tournament`), then `competitionName` asc.

#### Exported Query Functions

- `getClubCompetitionAchievements(state: GameState, clubId: ClubId): ClubCompetitionAchievement[]`
- `getClubHonorSummary(state: GameState, clubId: ClubId): ClubHonorSummaryRow[]`
- `getPlayerClubAchievements(state: GameState, playerId: PlayerId): PlayerClubAchievement[]`
- `getPlayerIndividualAwards(state: GameState, playerId: PlayerId): PlayerIndividualAward[]`
- `getTournamentAwards(state: GameState, seasonId: SeasonId, competitionId: CompetitionId): TournamentAwards | null`
- Keep existing `getClubHonors` and `getClubSeasonHistory` unchanged.

### 4. UI Design Across Pages

All UI work follows the repository's existing dark editorial design system (`--surface`, `--surface-2`, `--border`, `--accent`, `--text`, `--muted`, `Card`, `Badge`, `DataTable`, `CompetitionLogo`, `ClubLogo`, `Flag`, `RatingBadge`) and `impeccable` craft principles (`Operate` mode: scannable, dense-yet-airy hierarchy, tabular numerals, clear visual distinction between trophies, knockout runs, and league finishes).

#### A. Shared Placement & Award Styling Helpers (`src/features/display.ts` + `src/features/awards/TournamentAwardsStrip.tsx`)
- Extend placement badge styling (`getAchievementBadgeMeta(outcome, completed)`) so:
  - `winner` → Gold (`amber`) + Trophy icon
  - `runner_up` → Silver (`slate`) + Medal/Trophy icon
  - `third_place` → Bronze (`orange`) + Medal icon
  - `semi_final` / `quarter_final` → Emerald/Sky subtle pill
  - Earlier knockout stages / league finishes → Neutral muted pill
  - `in_progress` → Subtle dashed/info pill labeled with current stage/rank + `In progress`
- Reusable `<TournamentAwardsStrip game={game} seasonId={seasonId} competitionId={competitionId} awards={awards} />` showing a 3-column responsive grid for **Best Player**, **Best Goalkeeper**, and **Best Young Player** (each card with award label, icon, player link, flag, club/nation badge, position badge, rating badge, and compact stats).

#### B. `ClubPage.tsx` (History tab)
- Keep the default `Squad` tab and 7-card top stat grid untouched (lazy achievement index computation only when viewing `History` tab).
- **History tab** contains:
  1. **Trophy Cabinet & Honors (`Card title="Honors"`):**
     - Summary grid of competitions where the club has at least one podium finish (`Winner`, `Runner-up`, `3rd place`), showing `CompetitionLogo`, competition name (link to `/competitions/:id`), trophy count (`×3`), and clickable season pills (`2025/26`, etc.) with gold/silver/bronze distinction.
     - Empty state when no completed podium honors exist yet.
  2. **Competition History (`Card title="Competition history"`):**
     - Category filter pills (`All`, `Leagues`, `Cups`, `Continental & World`, `Youth`) + optional Honors-only toggle.
     - `DataTable` covering **all** club competitions per season with columns:
       - `Season` (e.g. `2025/26`)
       - `Competition` (`CompetitionLogo` + name linked to `/competitions/:id?season=:seasonId`)
       - `Achievement` (styled badge: `Winner`, `Runner-up`, `3rd place`, `Semi-final`, `Quarter-final`, `#4 of 20`, plus `In progress` tag when active)
       - `Record` (for leagues: `72 pts · 38 P`; for knockout competitions: `Completed` or stage info / empty dash)
  3. **Promotion and relegation** card (unchanged).

#### C. `PlayerPage.tsx`
- **Honors & Individual Awards section** (placed prominently right below the attributes/stats grid, above Club History):
  - **Club Honors** card:
    - Lists all completed club podium finishes (`Winner`, `Runner-up`, `3rd place`) with `CompetitionLogo`, competition name (linked to `/competitions/:id?season=:seasonId`), season label, `ClubLogo` + club name (linked to `/clubs/:id`), and Gold/Silver/Bronze placement pill — matching the visual clarity of `International honors` while also showing a compact trophy count summary strip when a player has won multiple titles!
    - Shows clean empty message when the player has no club honors yet.
  - **Individual Awards** card:
    - Grouped cleanly into (1) **Major & Tournament Awards** (Ballon d'Or, Golden Boot, Young Player, Best Goalkeeper, Legendary, plus per-competition Best Player / Best Goalkeeper / Best Young Player — every tournament award explicitly displaying `CompetitionLogo` + competition name + season) and (2) **Team of the Tournament** selections (compact list/pills showing `CompetitionLogo` + competition name + season + rating, linked to `/team-of-tournament?competitionId=...&seasonId=...`).
- **Club Competition Achievements card** (below or tabbed alongside `ClubHistoryCard`):
  - Full table of all club competitions the player participated in across seasons:
    - Filter pills: `All` / `Honors only` / `Continental & World` / `Domestic Cups` / `Leagues`
    - Columns: `Season` | `Competition` (logo + full name + link) | `Club` (logo + name + link) | `Achievement` (styled badge: `Winner`, `Runner-up`, `Semi-final`, `Quarter-final`, `#2 of 20`, etc.) | `Apps` | `Goals` | `Assists`.
- **International Career card**: remains intact (retaining international stats & international honors), while international tournament individual awards (e.g. FIFA World Cup Best Player / Best Goalkeeper / Best Young Player) also appear in **Individual Awards** with the international competition name and logo.

#### D. `TeamOfTournamentPage.tsx` & `CompetitionPage.tsx`
- **`TeamOfTournamentPage.tsx`**:
  - Render `<TournamentAwardsStrip />` directly above the pitch/list stage for the selected `(activeSeasonId, activeXI.competitionId)`.
  - Sync `mvpEntry` with `resolvedAwards.bestPlayer` (falling back to `findMvpEntry` if absent).
- **`CompetitionPage.tsx`**:
  - Inside `StatsPanel`, render `<TournamentAwardsStrip />` above the Top Scorers / Top Assists cards whenever `getTournamentAwards(game, season.id, competition.id)` returns awards, with an action link to `/team-of-tournament?competitionId=...&seasonId=...`.

### 5. What Is Left to the Builder

- Exact file split for new helper modules (e.g., placing `TournamentAwardsStrip` in `src/features/awards/TournamentAwardsStrip.tsx` and achievement index helpers in `src/features/queries.ts` or a dedicated `src/features/achievements.ts` re-exported from `queries.ts`).
- Exact Tailwind spacing, responsive breakpoints, and icon choices (`Trophy`, `Medal`, `Award`, `Shield`, `Sparkles`, `Crown`) consistent with existing components and `impeccable` craft floor.
- Updating affected existing test expectations in `ClubPage.test.tsx` (where the History tab upgrades from league-only table to all-competitions history) while adding comprehensive unit & component tests for every new query, rollover calculation, and UI view.
