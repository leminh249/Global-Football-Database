# National Teams & International Competitions Design

Date: 2026-11-21
Status: Approved

## 1. Intent & Why

`global-football-database` currently simulates a deep multi-continent club ecosystem (104 seeded domestic leagues, continental club cups, youth U19 leagues, transfers, staff, and 211 seeded FIFA countries), but international football does not exist yet. Countries only serve as player/club nationalities and static metadata.

Adding a full **National Teams (Senior + U20)** and **International Competitions** layer brings the 211-nation database to life: players earn international call-ups based on club form and fitness, national teams rise and fall in live **FIFA Rankings** across multi-year cycles, fictional domestic and foreign coaches manage national squads, and the world plays authentic **World Cups, Qualifiers, Continental Cups, Regional Cups, U20 World Cups, and International Friendlies**.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **211 FIFA Nations with Dynamic Activation**: All 211 countries from `src/data/seed/countries.json` are supported. A country activates a Senior or U20 National Team only when it has at least **21 eligible, non-retired players** in the world; countries below the threshold do not field a national team until enough players exist.
- **Form & Fitness-Driven Call-Ups (21–26 Players)**: Before each FIFA break and tournament, each active national team calls up **21–26 players** (23 for standard windows/qualifiers/regional/U20; up to 26 for World Cup & Continental Finals), weighted by overall rating, current **form**, **fitness**, and positional balance, excluding injured players.
- **Dynamic FIFA Ranking & Engine Impact**: Live FIFA Ranking points update after every completed senior international match using a weighted Elo/FIFA SUM formula. Live rank determines each nation's tier (**strong / average / weak**), which feeds into the match engine alongside player fitness and neutral-venue rules.
- **Fictional Coaches & Staff (Domestic or Foreign)**: Each active national team has a Head Coach and Assistant Coach, either domestic or foreign, recruited from free agents/club coaches or newly generated from `namePools`.
- **Authentic Multi-Year International Calendar**:
  - **4 FIFA Days windows** per regular season (40-week calendar) for World Cup Qualifiers and International Friendlies (both intra-confederation and inter-confederation).
  - **Summer Offseason Finals** (during the existing 8-week offseason) on realistic 2-year and 4-year cycles:
    - **FIFA World Cup** (32 teams, 4-year cycle) + **World Cup Qualifiers** (6 confederations).
    - **Continental Cups**: UEFA Euro, AFC Asian Cup, CONMEBOL Copa América, CAF AFCON, CONCACAF Gold Cup, OFC Nations Cup.
    - **Regional Cups** (Wiki-based formats): AFF Championship, WAFF Championship, SAFF Championship, EAFF E-1 Championship, CAFA Nations Cup.
    - **FIFA U-20 World Cup** (2-year cycle, **6-team groups**).
- **Full UI Integration**: Dedicated National Teams & FIFA Rankings views, team detail pages (Senior & U20), international competitions in Competitions/Fixtures/Matches, and international career stats on Player and Staff pages.

### Non-Goals
- User-controlled national team management or manual squad selection (the app remains an observer/world simulator).
- Women's national teams, Olympic football, U17/U23 tournaments, or FIFA Club World Cup.
- Manual national team roster editing inside the World Editor.

### Anti-Goals
- **Polluting `state.clubs`**: National teams must never be stored in `state.clubs`, appear on `ClubsPage`, participate in club transfers, or affect domestic promotion/relegation.
- **Breaking Existing Saves**: Existing IndexedDB saves without `nationalTeams` must migrate/bootstrap cleanly on load without data loss.
- **Club/International Schedule Collisions**: FIFA Days must not double-book called-up players into club and international matches in the same week.

## 3. Constraints

- **Existing Season Frame**: `SEASON_WEEKS = 34` (Aug–May, per `src/domain/constants.ts`) and `OFFSEASON_WEEKS = 8` (June–July) remain intact so existing Zod schemas, season progression, and tests are preserved.
- **Deterministic Simulation**: All call-ups, coach hiring, draws, friendly pairings, and match outcomes must use `createRng` with deterministic seeds.
- **Performance**: Multi-week batch simulation must remain fast; player-by-nationality lookups should be bucketed once per window rather than scanned per team.
- **Graceful Scaling**: Because only nations with ≥ 21 eligible players activate, smaller confederations or sub-regions may have fewer active teams than real-world Wiki counts in some saves/seeds. Every tournament scheduler must gracefully scale down its format without failing.

## 4. Approaches Considered

### Approach A: First-Class `NationalTeam` Entity + Shared Match Engine & Fixture Pipeline *(Selected)*
- **Design**: Store national teams in a dedicated `state.nationalTeams` record (`NationalTeamId`), completely separate from `state.clubs`. Reuse `simulateMatch`, `Fixture`, `Match`, `Standing`, knockout/extra-time/shootout logic, and existing `MatchPage`/`CompetitionPage`/`FixturesPage` through a lightweight team-resolution adapter (`resolveTeamInfo`) and optional `internationalContext` in `calculateTeamStrength`. Reserve 4 FIFA Days weeks in `buildDomesticSlots` (moving those 4 club rounds to midweek slots already supported by `domestic.ts`).
- **Trade-offs**: Requires updating club-lookup call sites in engine/UI to resolve both `ClubId` and `NationalTeamId`, but eliminates code duplication across match simulation, VAR, penalties, standings, and UI.

### Approach B: Isolated Parallel International Engine & Schema
- **Design**: Create separate `InternationalFixture`, `InternationalMatch`, `InternationalStanding`, a separate match runner, and separate UI views.
- **Trade-offs**: Zero risk to existing club code, but duplicates match simulation, knockout progression, standings, and UI components, doubling long-term maintenance.

*(Dropped: Representing national teams as special `Club` rows inside `state.clubs` was rejected because it would contaminate transfer AI, club budgets, promotion/relegation, and World Editor invariants.)*

**Decision**: Approach A was selected by the user.

## 5. Detailed Design

### 5.1 Domain Model (`src/domain/types.ts` & `src/domain/schema.ts`)

- **IDs & Enums**:
  - `NationalTeamId = string` (`nt:senior:<countryId>` and `nt:u20:<countryId>`, e.g., `nt:senior:country:vie`, `nt:u20:country:bra`).
  - `TeamId = ClubId | NationalTeamId`.
  - `NationalTeamTier = 'senior' | 'u20'`.
  - `NationalTeamStrengthTier = 'strong' | 'average' | 'weak'`.
  - Extend `CompetitionType` with `'international_tournament' | 'international_qualifier' | 'international_regional' | 'international_friendly' | 'international_u20'`.
  - Extend `CompetitionFormat` with `'world_cup_32' | 'group_knockout' | 'u20_groups_of_6' | 'wc_qualifier' | 'international_friendly'`.
  - Extend `FixtureStage` with `'third_place'` (for 3rd-place playoffs in World Cup, Copa América, U20 WC, etc.).

- **`NationalTeam` Interface**:
  - `id: NationalTeamId`
  - `countryId: CountryId`
  - `tier: NationalTeamTier`
  - `active: boolean` (true iff eligible player pool ≥ 21)
  - `fifaPoints: number` (senior live Elo/FIFA points; U20 mirrors or tracks its own U20 rating)
  - `fifaRank: number` (1..211, live)
  - `previousFifaRank: number` (for rank movement indicator)
  - `strengthTier: NationalTeamStrengthTier` (`strong`: rank 1–30, `average`: 31–100, `weak`: 101–211)
  - `headCoachId: StaffId | null`
  - `assistantCoachId: StaffId | null`
  - `squadPlayerIds: PlayerId[]` (latest called-up 21–26 man roster)
  - `form: FormResult[]` (last 5 matches)
  - `honors: NationalTeamHonor[]` (`{ seasonId, year, competitionId, competitionName, placement: 'winner' | 'runner_up' | 'third_place' }`)

- **Extensions to Existing Types**:
  - `Player`: optional `internationalCaps?: number`, `internationalGoals?: number`, `internationalAssists?: number`, `u20Caps?: number`, `u20Goals?: number`, `capTiedCountryId?: CountryId | null`, `internationalSuspensionMatches?: number`.
  - `Staff`: optional `nationalTeamId?: NationalTeamId | null`, `nationalTeamHistory?: Array<{ seasonId: SeasonId; nationalTeamId: NationalTeamId; role: 'head_coach' | 'assistant' }>`. Invariant: a staff member has either `clubId` or `nationalTeamId`, never both simultaneously.
  - `Fixture`: optional `isInternational?: boolean`, `isNeutralVenue?: boolean`. `homeClubId` / `awayClubId` store `NationalTeamId` for international fixtures.
  - `GameState`: optional `nationalTeams?: Record<NationalTeamId, NationalTeam>` and `internationalCycle?: InternationalCycleState` (persists multi-season World Cup Qualifier tables/progress and last-run tournament years across season rollovers). On loading an older save without `nationalTeams`, bootstrap them deterministically from `state.seed`, `state.countries`, `state.players`, and `state.staff`.

### 5.2 Activation, Eligibility & Squad Call-Up (21–26 Players)

- **Eligibility**:
  - **Senior (`nt:senior:<countryId>`)**: Non-retired players where:
    - `player.capTiedCountryId === countryId`, OR
    - `player.capTiedCountryId` is unset AND (`player.nationalityId === countryId || player.secondNationalityId === countryId`).
    - If a player is eligible for two uncapped nations, the higher FIFA-ranked nation gets first call-up priority during a window; once the player appears in any **competitive** senior match (WC, Qualifiers, Continental, Regional — not Friendlies, not U20), `capTiedCountryId` is permanently set.
  - **U20 (`nt:u20:<countryId>`)**: Non-retired players (both `senior` and `u19` club squads) with `getAge(player.birthDate, windowDate) <= 20` and `nationalityId === countryId || secondNationalityId === countryId`.
  - **Activation Threshold**: `MIN_NT_SQUAD = 21`. If a nation has fewer than 21 eligible players for a tier, `active = false` and it does not enter competitions or friendlies. Re-evaluated at world creation, before FIFA Days, and at season rollover.

- **Call-Up Selection (21–26 Players)**:
  - Target size: **26** for World Cup & Continental Finals; **23** for Qualifiers, Regional Cups, Friendlies, and U20 World Cup (clamped to available healthy pool, minimum 21; if injured players drop healthy count below 21, include least-injured/recovering or skip team if still < 18).
  - Excludes `player.injury !== null`.
  - Ranking score per eligible player:
    `callUpScore = getOverallRating(player) * 0.55 + (player.form * 10) * 0.25 + player.fitness * 0.20 - (player.fitness < 55 ? (55 - player.fitness) * 0.6 : 0)`
  - Positional quotas (for 23–26 squad):
    - GK: 3 (min 2)
    - DEF (`CB`/`LB`/`RB`): 8 (min 6)
    - MID (`DM`/`CM`/`AM`): 8 (min 6)
    - FWD (`LW`/`RW`/`ST`): 5–7 (min 4)
    - Remaining slots filled by highest `callUpScore` across outfield positions.

### 5.3 Coaches & Staff (Domestic & Foreign, Club-Poached or Generated)

- Each active NT (Senior & U20) requires 1 `head_coach` and 1 `assistant`.
- **Domestic vs. Foreign Mix**:
  - Top 25 FIFA Rank: ~75% domestic / 25% foreign.
  - Rank 26–90: ~50% domestic / 50% foreign.
  - Rank 91+: ~40% domestic / 60% foreign (foreign coaches drawn from stronger footballing nations or same/major confederations).
- **Recruitment Sources** (when a NT activates, a coach retires, or contract expires after 2–4 seasons):
  1. **Existing Pool (~50% chance)**: Search `state.staff` for free agents first, then eligible club coaches matching the target nationality and reputation band. If a club coach is poached, their `clubId` is cleared, `nationalTeamId` is assigned, `nationalTeamHistory` is updated, and the club immediately receives a replacement via `ensureClubStaff`.
  2. **Generated Fictional Staff (~50% chance or fallback)**: Generate a new `Staff` record using `namePools` and `countries`, with `clubId: null`, `nationalTeamId: team.id`, attributes scaled to the nation's FIFA tier + randomness, and `contractUntilSeason = seasonYear + rng.int(2, 4)`.
- U20 teams prefer coaches with higher `youth` attribute.

### 5.4 Dynamic FIFA Ranking & Match Engine Integration

- **Initial Points Seeding**: Map initial `country.fifaRank` (1..211) monotonically onto FIFA points (`rank 1 ≈ 1860`, decaying smoothly to `rank 211 ≈ 800`).
- **Live FIFA Ranking Update (After Every Senior International Match)**:
  - FIFA SUM/Elo formula:
    - `W_e = 1 / (1 + 10^(-(P_team - P_opp) / 600))`
    - Actual result `W`: `1.0` win, `0.5` draw, `0.0` loss; shootout win `0.75`, shootout loss `0.5`.
    - Importance weight `I`:
      - International Friendly: `10`
      - WC Qualifier / Regional Cup: `25`
      - Continental Finals Group Stage: `35`, Knockout: `40`
      - World Cup Group Stage: `50`, Knockout: `60`
    - Knockout protection (FIFA rule): In World Cup & Continental Finals knockout stages, a negative delta (`P_new < P_old`) is clamped to `0` so reaching knockouts is never penalized.
  - Re-rank all 211 countries by `fifaPoints` descending, update `team.previousFifaRank`, `team.fifaRank`, `country.fifaRank`, and recompute `team.strengthTier`:
    - `strong`: `fifaRank <= 30`
    - `average`: `31 <= fifaRank <= 100`
    - `weak`: `fifaRank >= 101`
- **Match Engine Integration (`src/sim/match/strength.ts` & `engine.ts`)**:
  - `MatchTeamInput` accepts a lightweight `TeamDescriptor` (satisfied by `Club` or projected from `NationalTeam` + `Country`) plus optional `internationalContext: { strengthTier: NationalTeamStrengthTier; isNeutralVenue: boolean }`.
  - Inside `calculateTeamStrength`:
    - When `isNeutralVenue` is true, `homeMultiplier = 1.0` (instead of `1.035`).
    - Apply FIFA tier modifier reflecting tactical cohesion & big-match pedigree: `strong: +2.5`, `average: 0`, `weak: -2.5` to attack/midfield/defense.
    - Existing `effectivePlayerRating` already incorporates player `fitness` (`0.78 + 0.22 * fitness/100`) and `form`; tournament matches drain stamina via `getPlayerStaminaDrain` and recover partially between matchdays, so fitness and 21–26 man squad rotation directly impact match outcomes.
  - **Side-Effect Isolation *(Builder/Design Call)***:
    - International matches (`fixture.isInternational === true`) do **not** mutate `player.seasonStats` or `player.clubHistory`; they only update `internationalCaps`, `internationalGoals`, `internationalAssists` (or `u20Caps`, `u20Goals` for U20).
    - Red-card suspensions from international matches are tracked in `player.internationalSuspensionMatches` (separate from club `player.suspensionMatches`).
    - Match injuries (`player.injury`) and stamina/fitness changes carry across club and international duty realistically.
    - When a U20-eligible player is called up to both Senior and U20 summer tournaments in the same offseason, **Senior takes exclusive priority** and U20 selects the next eligible player.
  - `applyMatchResult` updates international `Standings` (for group/qualifier stages), increments international player stats, applies cap-tying on competitive senior matches, updates `NationalTeam.form`, and triggers the live FIFA Ranking update for senior matches.

### 5.5 Calendar & Multi-Year Competition Architecture

- **FIFA Days in Regular Season (`SEASON_WEEKS = 34`) *(Design Call)***:
  - Reserve **4 international break weeks** that do not collide with continental club matchdays (`[3,5,7,9,11,13,15,17]`, `[21..24]`, `[27..30]`, `33`) or youth group weeks: **`INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]`** (approx. Sep, Oct, Nov, Mar).
  - `buildDomesticSlots` in `src/sim/schedule/domestic.ts` skips these 4 weekend slots and shifts those 4 domestic rounds into available midweek slots on the remaining 30 weeks (30 non-break weeks × 2 slots = 60 slots, comfortably fitting up to 46-round Championship leagues).
  - Each FIFA break week schedules **2 international matchdays** (Thu & Sun) for:
    1. **World Cup Qualifiers** (active confederations).
    2. **International Friendlies** for all active senior NTs without a competitive match that matchday — pairing both intra-confederation (~55%) and inter-confederation (~45%) opponents, weighted toward nearby FIFA ranks with occasional big-vs-small tests.

- **Summer Offseason Finals (Weeks 1–8 of Offseason, June–July)**:
  - During `advanceOffseasonWeek`, international tournament fixtures scheduled for `offseasonWeek` (1..8) are simulated, standings updated, and knockout brackets progressed automatically.
  - **Multi-Year Cycle Schedule** (anchored on `season.year + 1`, the summer calendar year — e.g., season `2025/26` has summer `2026`):
    - **FIFA World Cup (32 teams)** — `summerYear % 4 === 2` (2026, 2030, 2034…):
      - **Host *(Design Call)***: Chosen deterministically from active nations rotating across confederations; host auto-qualifies and skips qualifiers (plays friendlies during FIFA breaks).
      - **World Cup Qualifiers *(Design Call)***: Unified confederation group-stage format scaled to fit the matchday budget (6 group matchdays in the inaugural 2025/26 season across weeks 4/8/14, then 12–14 matchdays across 2 seasons for 2030+). Active teams in each confederation are seeded by FIFA rank into groups of 4–6 playing home-and-away; top teams per group qualify directly according to confederation slots (Host 1 + UEFA 13 + CAF 5 + AFC 4.5 + CONMEBOL 4.5 + CONCACAF 3.5 + OFC 0.5), and the 4 half-slot playoff teams meet in 2 single-leg intercontinental playoffs during the **Week 25 (March)** FIFA break. Surplus slots from confederations with fewer active NTs reallocate to the next-highest FIFA-ranked active nations.
      - Format: 8 groups of 4 (offseason weeks 1–3, 1 match/week) → R16 (week 4) → QF (week 5) → SF (week 6) → 3rd Place & Final (week 7).
    - **Continental Cups** *(Qualification: top active nations per confederation by live FIFA Ranking — Design Call, keeping non-WCQ FIFA breaks focused on International Friendlies)*:
      - **UEFA Euro** (24 teams: 6 groups of 4 → top 2 + 4 best 3rd → R16 → QF → SF → Final) — `summerYear % 4 === 0` (2028, 2032…).
      - **CONMEBOL Copa América** (16 teams: 4 groups of 4 → QF → SF → 3rd/Final; invites top active CONCACAF guest teams to reach 16) — `summerYear % 4 === 0` (2028, 2032…).
      - **AFC Asian Cup** (24 teams: 6 groups of 4 → top 2 + 4 best 3rd → R16 → QF → SF → Final) — `summerYear % 4 === 3` (2027, 2031…).
      - **CAF AFCON** (24 teams: 6 groups of 4 → top 2 + 4 best 3rd → R16 → QF → SF → Final) — `summerYear % 2 === 1` (2027, 2029, 2031…).
      - **CONCACAF Gold Cup** (16 teams: 4 groups of 4 → QF → SF → Final) — `summerYear % 2 === 1` (2027, 2029, 2031…).
      - **OFC Nations Cup** (8 teams: 2 groups of 4 → SF → 3rd/Final) — `summerYear % 4 === 0` (2028, 2032…).
    - **Regional Cups** *(Wiki formats, 2-year cycle in even years `2026, 2028, 2030…` so they never clash with AFC Asian Cup in `2027, 2031`; any nation qualified for that summer's World Cup skips its regional cup that edition so players are never double-booked — Design Call)*:
      - **AFF Championship** (ASEAN, 10 teams: 2 groups of 5 → top 2 → 2-leg SF → 2-leg Final).
      - **WAFF Championship** (West Asia, up to 12 teams: groups of 3–4 → SF → Final).
      - **SAFF Championship** (South Asia, 8 teams: 2 groups of 4 → SF → Final).
      - **EAFF E-1 Championship** (East Asia, 4 teams: single round-robin).
      - **CAFA Nations Cup** (Central Asia, 6 teams: 2 groups of 3 → 3rd/Final).
    - **FIFA U-20 World Cup** *(Qualification: top active U20 nations across all 6 confederations by FIFA slot quota & ranking — Design Call)* — `summerYear % 2 === 1` (2027, 2029, 2031…):
      - **24 teams in 4 groups of 6 teams** (Wiki-style extended 6-team group format as specified by the user).
      - Group stage: 5 matchdays in offseason weeks 1–5 (each team plays all 5 group rivals once).
      - Knockout: Top 2 per group (8 teams) → QF (week 6) → SF (week 7) → 3rd Place & Final (week 8).
      - Graceful scaling: if fewer than 24 active U20 NTs exist, scale to 12 teams (2 groups of 6 → top 2 → SF → Final) or 6 teams (1 group of 6 → top 2 → Final).
    - **Graceful Scaling Rule (All Tournaments)**: Every tournament checks the count of active eligible NTs at draw time and steps down cleanly (`32 → 24 → 16 → 8 → 4`, or skips edition if `< 4`) so no seed or custom world ever crashes.

### 5.6 UI & Navigation

- **National Team Logo via FlagCDN**: Every National Team (Senior & U20) uses its country flag from `flagcdn.com` via `getFlagUrl(country.flagCode, width)` (`https://flagcdn.com/w{width}/{flagCode}.png`) rendered through a dedicated `<NationalTeamLogo>` / `<Flag>` component across all tables, headers, fixtures, match scoreboards, brackets, and rankings (with graceful fallback badge if offline).
- **Sidebar (`src/app/layout/Sidebar.tsx`)**: Add **National Teams** (`/national-teams`) with a globe/flag icon right beside Clubs/Competitions.
- **National Teams Directory (`/national-teams`)**:
  - Live **FIFA Rankings** table (Rank, Δ movement, Flag + Country, Confederation, FIFA Points, Strength Tier badge `Strong`/`Average`/`Weak`, Head Coach, Active/Inactive status).
  - Filters: Senior / U20 toggle, Confederation filter, Tier filter, Active-only toggle (default on), search box.
- **National Team Detail Page (`/national-teams/:nationalTeamId`)**:
  - Header: Flag, Country name, Senior/U20 switcher, FIFA Rank + Points + Tier badge, Head Coach & Assistant links (`/staff/:id`), recent form badges.
  - Tabs: **Squad** (current 21–26 call-ups with club, OVR, Form, Fitness, Int'l Caps/Goals), **Fixtures & Results**, **Honors**.
- **Existing Pages Updated**:
  - `CompetitionsPage` & `CompetitionPage`: Add International / U20 filter categories; display group tables and knockout stages for international competitions.
  - `FixturesPage` & `MatchPage`: Use shared `resolveTeamInfo(state, teamId)` helper so international fixtures and match reports render flags, country names, neutral-venue badge, and link to `/national-teams/:id`.
  - `PlayerPage`: Display International Caps, Goals, Assists, U20 Caps/Goals, and Cap-tied status.
  - `StaffMemberPage`: Display current National Team (if managing one) and National Team career history.

## 6. Left to the Builder

- Exact sub-confederation country ID membership arrays for AFF, WAFF, SAFF, EAFF, and CAFA (standard FIFA/AFC lists mapped to `countries.json` IDs).
- Exact visual styling details for FIFA tier badges and rank-delta arrows matching existing `src/components/domain` and `src/components/ui` tokens.
- Exact tie-breaker order in group tables (reuse existing `sortStandings`: points → GD → GF → name).
- Unit test and golden simulation test organization.
