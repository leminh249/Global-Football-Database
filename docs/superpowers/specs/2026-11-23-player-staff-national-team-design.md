# Player & Staff National Team Achievements and History Design

## Intent & Why

Players and staff currently have incomplete national team representation in the UI:
- **Players** only display aggregate international totals (`Senior Caps`, `Goals`, `Assists`, `U20 Caps`, `U20 Goals`) with no year-by-year breakdown, no international tournament honors, and no international visibility on the `Players` list page.
- **Staff** already store `nationalTeamId` and `nationalTeamHistory`, but `StaffPage` displays national team coaches as `Free agent`, `StaffMemberPage` ignores `nationalTeamHistory` in its History table, neither page shows national team honors, and `finalizeSeasonHistory` does not append ongoing national team seasons to `nationalTeamHistory`.

This change gives both players and staff complete national team career visibility across detail and list views without altering the persisted `GameState` schema.

## Goals

1. **Player detail (`PlayerPage`):**
   - Show year-by-year national team statistics (Year, National Team [Senior / U20], Apps, Goals, Assists, Avg rating).
   - Show national team tournament honors (`winner`, `runner_up`, `third_place`) with year, competition name, and team flag/link.
2. **Players list (`PlayersPage`):**
   - Show an `Intl` column summarizing senior caps / goals (plus U20 indicator if applicable and a compact honors badge when the player has NT honors).
   - Support filtering and searching by National Team.
3. **Staff detail (`StaffMemberPage`):**
   - Show both Club and National Team stints in the **History** table (season, team logo/flag + link to `/clubs/:id` or `/national-teams/:id`, role, and `Current` badge).
   - Show national team tournament honors (`winner`, `runner_up`, `third_place`) with year, competition name, and team flag/link.
4. **Staff list (`StaffPage`):**
   - Display National Team (with flag + link to `/national-teams/:id`) in the Team column instead of `Free agent` when `member.nationalTeamId` is set.
   - Support filtering and searching by National Team.
   - Show a compact NT honors indicator for staff with international tournament placements.
5. **Simulation history tracking (`lifecycle.ts`):**
   - Record ongoing national team stints in `staff.nationalTeamHistory` during `finalizeSeasonHistory` so multi-season tenures are preserved accurately.

## Non-Goals

- No `GameState` schema version bump or new persisted arrays on `Player` / `Staff`.
- No pre-career (pre-Season 1) fictional international history generation.
- No changes to club-only `Player.seasonStats` aggregation in the match engine.

## Anti-Goals

- Never display an active national team coach as `Free agent` on `StaffPage`.
- Never re-scan all `season.matches` per row on `PlayersPage` / `StaffPage` (must use a single-pass `WeakMap<GameState, ...>` cache).
- Never attribute a national team honor to a player who did not appear in that tournament, or to a staff member who did not coach/assist that team in that season/tournament.

## Approaches Considered

### Approach A — Derived Query Layer + `finalizeSeasonHistory` Fix *(Selected)*
- Derive per-year player international stats (`appearances`, `goals`, `assists`, `avgRating`) and player/staff tournament honors from `state.seasons[].matches` and `state.nationalTeams[].honors`, cached per `GameState` via `WeakMap`.
- Fix `finalizeSeasonHistory` in `src/sim/season/lifecycle.ts` to append ongoing `staff.nationalTeamHistory` entries.
- **Trade-offs:** Zero schema bloat, single source of truth, works retroactively on all existing saved careers; does not include pre-Season 1 fictional international stats.

### Approach B — Persisted `Player.internationalHistory` & `honors` Arrays *(Rejected)*
- Add new arrays to `Player` and `Staff` in `types.ts` and `schema.ts`, update `applyMatchResult`, `tournaments.ts`, and `history.ts`.
- **Trade-offs:** Larger save files, more synchronization points, and existing saved careers would still require a derived fallback from `season.matches`.

## Design Details

### 1. Simulation Fix (`src/sim/season/lifecycle.ts`)
In `finalizeSeasonHistory(state)`:
- For each staff member with `staff.nationalTeamId`, ensure `staff.nationalTeamHistory` contains `{ seasonId: season.id, nationalTeamId: staff.nationalTeamId, role: staff.role }` (deduplicated by `seasonId`, `nationalTeamId`, and `role`).

### 2. Query Layer (`src/features/queries.ts`)
Add a `WeakMap<GameState, InternationalIndex>` cache populated in a single pass over `state.seasons` and `state.nationalTeams`:
- **Per-year player stats (`PlayerInternationalYearRow`):**
  - `{ year: number; nationalTeamId: NationalTeamId; tier: NationalTeamTier; appearances: number; goals: number; assists: number; ratingSum: number }`
  - Derived from international matches (`isNationalTeamId(match.homeClubId) || isNationalTeamId(match.awayClubId)`):
    - Calendar year from `match.date.slice(0, 4)` (fallback to `season.year`).
    - Appearance counted when `playerId in match.playerRatings` and player is in that side's `starters` or `bench`.
    - Goals (`goal`, `penalty_goal`) and assists (`relatedPlayerId` on those events) attributed to the player's side for that match.
    - Sorted newest year first, then `senior` before `u20`, then `nationalTeamId`.
- **Player national honors (`NationalTeamHonorWithTeam`):**
  - `{ seasonId, year, competitionId, competitionName, placement, nationalTeamId }`
  - Matched when `team.honors` has `(seasonId, competitionId)` and the player appeared in at least one match for `nationalTeamId` in that `(seasonId, competitionId)`.
  - Sorted newest year first, then placement (`winner` → `runner_up` → `third_place`).
- **Staff national honors (`NationalTeamHonorWithTeam`):**
  - Matched when `team.honors` has `(seasonId, competitionId)` and the staff member was `homeCoachId`/`awayCoachId` for `nationalTeamId` in any match of that `(seasonId, competitionId)` OR has a `nationalTeamHistory` entry for `(seasonId, nationalTeamId)` (covers assistant coaches and ensures accuracy across seasons).
- **Helper exports:**
  - `getPlayerInternationalHistory(state, playerId)`
  - `getPlayerNationalHonors(state, playerId)`
  - `getStaffNationalHonors(state, staffId)`
  - `getPlayerNationalTeamIds(state, playerId)` (current squad membership, `capTiedCountryId` senior team, and any NT played for in `season.matches`).

### 3. UI Changes

- **`PlayerPage.tsx`:**
  - Enhance `PlayerInternationalStatsCard` to include:
    1. Existing 5 summary stats + cap-tied link.
    2. **International honors** list/badges (Winner / Runner-up / 3rd place, competition name, year, team flag/link) when non-empty.
    3. **Year-by-year international appearances** `DataTable` (`Year`, `Team` [flag + name + Senior/U20], `Apps`, `Goals`, `Assists`, `Avg rating`).
- **`PlayersPage.tsx`:**
  - Add `National team` `Combobox` filter (active national teams with flag icons).
  - Include player's national team names in search haystack.
  - Add `Intl` column displaying senior caps & goals (e.g. `12 (4)` or `—`) and a compact trophy badge if the player has national team honors.
- **`StaffMemberPage.tsx`:**
  - Add **International honors** card/section when `getStaffNationalHonors(game, member.id).length > 0`.
  - Update **History** table to merge `member.clubHistory` and `member.nationalTeamHistory` (plus current season entry if `member.nationalTeamId` is set and not yet recorded for `season.id`), rendering either `ClubLogo` → `/clubs/:id` or `Flag` + `National team` badge → `/national-teams/:id`, sorted newest season first.
- **`StaffPage.tsx`:**
  - Update the `Club` column to `Team`: render National Team (`Flag` + link to `/national-teams/:id`) when `member.nationalTeamId` is set, Club when `member.clubId` is set, and `Free agent` only when both are null.
  - Add `National team` `Combobox` filter and include national team name in search haystack.
  - Add `Honors` column (or compact trophy badge) showing national team honors count/summary.

## What's Left to the Builder

- Exact badge styling for `winner` (gold/amber), `runner_up` (slate/silver), and `third_place` (bronze/orange) consistent with `NationalTeamPage.tsx`.
- Comprehensive unit and component tests covering `lifecycle.ts`, `queries.ts`, `PlayerPage`, `PlayersPage`, `StaffMemberPage`, and `StaffPage`.
