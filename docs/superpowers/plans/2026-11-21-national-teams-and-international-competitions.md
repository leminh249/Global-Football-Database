# National Teams & International Competitions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a complete Senior & U20 National Teams system across all 211 FIFA nations with dynamic FIFA Rankings, form/fitness-driven 21–26 player call-ups, domestic/foreign fictional coaches & staff, multi-year Wiki-based international competitions (World Cup 32, Qualifiers, Continental Cups, AFF/WAFF/SAFF/EAFF/CAFA Regional Cups, U20 World Cup with 6-team groups, International Friendlies), and FlagCDN-powered national team UI.

**Architecture:** First-class `NationalTeam` records live in `GameState.nationalTeams` (completely isolated from `state.clubs`) and plug into the existing `simulateMatch`, `Fixture`, `Match`, and `Standing` pipeline via a lightweight `resolveTeamInfo` adapter and `internationalContext` modifier in `calculateTeamStrength`. Four FIFA Days weeks (`[4, 8, 14, 25]`) sit inside the existing 34-week regular season (shifting club rounds to midweek slots), while major finals and U20 World Cups run across the 8-week summer offseason on authentic 2-year and 4-year cycles.

**Tech Stack:** TypeScript 6, React 19, Zustand, Zod 4, Tailwind CSS 4, Vite 8, Vitest 5, Testing Library, FlagCDN (`https://flagcdn.com/w{width}/{flagCode}.png`).

**Spec:** [2026-11-21-national-teams-and-international-competitions-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-11-21-national-teams-and-international-competitions-design.md)

## Global Constraints

- `SEASON_WEEKS = 34` and `OFFSEASON_WEEKS = 8` in `src/domain/constants.ts` remain unchanged.
- National teams must NEVER be inserted into `state.clubs`, appear on `ClubsPage`, or participate in club transfers/promotion/relegation.
- A country activates a Senior or U20 National Team iff it has ≥ 21 eligible non-retired players (`MIN_NT_SQUAD = 21`); otherwise `active = false` and it does not enter competitions or friendlies.
- Squad call-up size is 21–26 players (26 for World Cup & Continental Finals; 23 for Qualifiers, Regional Cups, Friendlies, U20 World Cup), weighted by OVR, `form`, and `fitness`, excluding injured players.
- All simulation randomness uses deterministic `createRng` seeds.
- International matches do NOT mutate club `player.seasonStats` or `player.clubHistory`, and track red-card suspensions in `player.internationalSuspensionMatches` separately from club `player.suspensionMatches`.
- Every National Team renders its country flag from `flagcdn.com` via `getFlagUrl(country.flagCode, width)` as its team logo across all views.
- Existing IndexedDB saves without `nationalTeams` must migrate/bootstrap cleanly on load.

## Review Focus

1. **Dual-nationality & Senior-vs-U20 double booking**: A 19-year-old with two nationalities eligible for both Senior and U20 summer tournaments must never be called into two teams in the same window; Senior takes priority, and higher FIFA-ranked nation picks first for uncapped dual-nationals (pinned in Task 3 tests).
2. **Sparse confederations / sub-regions (< target team count)**: Seeds or custom worlds where OFC, SAFF, or U20 have fewer than the Wiki target active teams must scale down cleanly (`32 → 24 → 16 → 8 → 4`, or `24 → 12 → 6` for U20 6-team groups) or skip when `< 4`, never throwing (pinned in Task 8 tests).
3. **46-round domestic leagues with 4 FIFA break weeks**: A 24-team Championship league (46 rounds) inside 34 weeks minus 4 FIFA break weeks leaves 30 non-break weeks (60 weekend+midweek slots); `buildDomesticSlots` must schedule all 46 rounds with zero fixtures on `[4, 8, 14, 25]` (pinned in Task 6 tests).
4. **Club coach poaching invariant**: When a National Team hires an active club coach, the coach must not hold both `clubId` and `nationalTeamId`, and the vacated club must immediately receive a replacement head coach (pinned in Task 4 tests).
5. **Legacy save migration**: Loading a pre-international `GameState` (where `nationalTeams` and `internationalCycle` are `undefined`) must pass `parseGameState` and bootstrap national teams without corrupting existing clubs/players/seasons (pinned in Task 1 & Task 9 tests).

---

### Task 1: Domain Types, Constants, Schema & Team Resolver

**Files:**
- Modify: `src/domain/constants.ts:1-32`
- Modify: `src/domain/types.ts:1-398`
- Modify: `src/domain/schema.ts:1-120` (and `gameStateSchema` / `playerSchema` / `staffSchema` / `fixtureSchema`)
- Create: `src/domain/teams.ts`
- Test: `src/domain/teams.test.ts`

**Interfaces:**
- Consumes: `Country`, `Club`, `GameState`, `CountryId`, `ClubId` from `src/domain/types.ts`, `getFlagUrl` from `src/lib/assets.ts`.
- Produces:
  - Constants in `src/domain/constants.ts`: `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25] as const`, `MIN_NT_SQUAD = 21`, `STANDARD_NT_SQUAD = 23`, `MAJOR_NT_SQUAD = 26`.
  - Types in `src/domain/types.ts`: `NationalTeamId`, `TeamId`, `NationalTeamTier`, `NationalTeamStrengthTier`, `NationalTeamHonor`, `NationalTeam`, `StaffNationalTeamHistory`, `InternationalCycleState`, plus extended `CompetitionType`, `CompetitionFormat`, `FixtureStage`, `Player`, `Staff`, `Fixture`, `GameState`.
  - Helpers in `src/domain/teams.ts`:
    - `nationalTeamIdFor(countryId: CountryId, tier: NationalTeamTier): NationalTeamId`
    - `isNationalTeamId(id: string): boolean`
    - `getStrengthTierFromRank(fifaRank: number): NationalTeamStrengthTier`
    - `resolveTeamInfo(state: Pick<GameState, 'clubs' | 'nationalTeams' | 'countries'>, teamId: TeamId): ResolvedTeamInfo | null`

- [ ] **Step 1: Write failing tests in `src/domain/teams.test.ts`**
  - Test `nationalTeamIdFor('country:vie', 'senior') === 'nt:senior:country:vie'` and `'u20'`.
  - Test `isNationalTeamId` returns `true` for `nt:` prefix and `false` for `club:` prefix.
  - Test `getStrengthTierFromRank`: rank `1`, `30` → `'strong'`; `31`, `100` → `'average'`; `101`, `211` → `'weak'`.
  - Test `resolveTeamInfo` resolves both a `Club` (returning `kind: 'club'`, `href: '/clubs/...'`) and a `NationalTeam` (returning `kind: 'national'`, `href: '/national-teams/...'`, `flagCode`, `flagUrl` containing `flagcdn.com`).
  - Test `parseGameState` accepts a legacy state without `nationalTeams` and a new state with `nationalTeams`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/domain/teams.test.ts`
  - Expected: FAIL (module `src/domain/teams.ts` not found).

- [ ] **Step 3: Implement domain types, constants, Zod schemas, and `src/domain/teams.ts`**
  - Add constants in `src/domain/constants.ts`.
  - Add new types and optional fields in `src/domain/types.ts` (keep all new fields on `Player`, `Staff`, `Fixture`, `GameState` optional for backward compatibility).
  - Extend Zod enums & object schemas in `src/domain/schema.ts` (ensure fixture `homeClubId`/`awayClubId` validation allows `NationalTeamId` when `isInternational` is true or ID starts with `nt:`).
  - Implement `src/domain/teams.ts` using `getFlagUrl` for `flagUrl`.

- [ ] **Step 4: Run tests and typecheck**
  - Run: `npx vitest run src/domain/teams.test.ts src/domain/schema.test.ts && npm run typecheck`
  - Expected: PASS with 0 TypeScript errors.

- [ ] **Step 5: Commit**
  - `git add src/domain/constants.ts src/domain/types.ts src/domain/schema.ts src/domain/teams.ts src/domain/teams.test.ts`
  - `git commit -m "feat(domain): add national team types, schemas, and team resolver"`

---

### Task 2: Dynamic FIFA Ranking Engine

**Files:**
- Create: `src/sim/international/rankings.ts`
- Test: `src/sim/international/rankings.test.ts`

**Interfaces:**
- Consumes: `Country`, `CompetitionType`, `FixtureStage`, `NationalTeam`, `GameState`, `getStrengthTierFromRank`.
- Produces:
  - `seedFifaPoints(fifaRank: number | null | undefined): number`
  - `getMatchImportanceWeight(competitionType: CompetitionType, stage: FixtureStage | null): number`
  - `calculateFifaPointDelta(teamPoints: number, opponentPoints: number, outcome: 'win' | 'draw' | 'loss' | 'pen_win' | 'pen_loss', importance: number, isKnockoutProtected: boolean): number`
  - `recalculateAllFifaRanks(state: GameState): void`
  - `updateFifaRankingsForMatch(state: GameState, homeId: NationalTeamId, awayId: NationalTeamId, homeScore: number, awayScore: number, homePen: number | null, awayPen: number | null, competitionType: CompetitionType, stage: FixtureStage | null): void`

- [ ] **Step 1: Write failing tests in `src/sim/international/rankings.test.ts`**
  - Test `seedFifaPoints(1) > seedFifaPoints(50) > seedFifaPoints(211)` and monotonic decay (rank 1 ≈ 1860, rank 211 ≈ 800).
  - Test `getMatchImportanceWeight`: friendly = 10, qualifier/regional = 25, continental group = 35, continental knockout = 40, World Cup group = 50, World Cup knockout = 60.
  - Test underdog beating favorite gains more points than favorite beating underdog.
  - Test knockout protection clamps negative delta to `0` in World Cup/Continental knockout stages.
  - Test `updateFifaRankingsForMatch` updates both teams' `fifaPoints`, re-sorts `fifaRank` across all senior teams, sets `previousFifaRank`, syncs `state.countries[countryId].fifaRank`, and updates `strengthTier` when crossing rank 30 or 100.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/rankings.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/sim/international/rankings.ts`**
  - Use FIFA SUM formula: `We = 1 / (1 + Math.pow(10, -(teamPoints - oppPoints) / 600))`, `delta = importance * (W - We)`.
  - Round points to 2 decimals; re-rank all senior `NationalTeam` entries by `fifaPoints` descending (tie-break by `countryId`), updating `previousFifaRank`, `fifaRank`, `strengthTier`, and `state.countries[team.countryId].fifaRank`.

- [ ] **Step 4: Run tests**
  - Run: `npx vitest run src/sim/international/rankings.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/rankings.ts src/sim/international/rankings.test.ts`
  - `git commit -m "feat(sim): add dynamic FIFA ranking engine"`

---

### Task 3: National Team Activation, Eligibility & Form/Fitness Call-Up (21–26 Players)

**Files:**
- Create: `src/sim/international/squads.ts`
- Test: `src/sim/international/squads.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Player`, `CountryId`, `NationalTeam`, `NationalTeamId`, `NationalTeamTier`, `MIN_NT_SQUAD`, `STANDARD_NT_SQUAD`, `MAJOR_NT_SQUAD`, `nationalTeamIdFor`, `getStrengthTierFromRank`, `seedFifaPoints`, `getOverallRating`, `getAge`.
- Produces:
  - `computeCallUpScore(player: Player): number`
  - `buildEligiblePlayerBuckets(players: Record<PlayerId, Player>, tier: NationalTeamTier, onDate: string): Map<CountryId, Player[]>`
  - `selectNationalSquad(eligible: Player[], targetSize: number, excludeIds?: ReadonlySet<PlayerId>): PlayerId[]`
  - `bootstrapNationalTeams(state: GameState, onDate: string): void`
  - `refreshNationalTeamSquads(state: GameState, onDate: string, targetSizeByTeam?: Record<NationalTeamId, number>): void`

- [ ] **Step 1: Write failing tests in `src/sim/international/squads.test.ts`**
  - Test nation with 20 players has `active: false` and `squadPlayerIds: []`; nation with 25 players has `active: true` and `squadPlayerIds.length === 23` (or `26` when major tournament target = 26).
  - Test call-up prioritizes higher `form` and `fitness` among similar-OVR players and excludes injured players (`injury !== null`).
  - Test positional balance: called-up 23-man squad includes at least 2–3 GKs and balanced DEF/MID/FWD.
  - Test dual-nationality priority (Review Focus #1): uncapped dual-national is called up by higher FIFA-ranked nation first and not double-booked into second nation; cap-tied player (`capTiedCountryId`) is only eligible for that nation.
  - Test Senior-vs-U20 exclusivity (Review Focus #1): a 19-year-old called into Senior squad is excluded from U20 squad in the same window.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/squads.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/sim/international/squads.ts`**
  - Implement `computeCallUpScore = OVR * 0.55 + form * 10 * 0.25 + fitness * 0.20 - (fitness < 55 ? (55 - fitness) * 0.6 : 0)`.
  - Process Senior teams sorted by `fifaRank` ascending first (tracking `claimedSeniorIds`), then U20 teams sorted by `fifaRank` ascending (excluding `claimedSeniorIds` and `claimedU20Ids`).
  - Enforce positional quotas (3 GK, 8 DEF, 8 MID, 5–7 FWD scaled to target size) with fallback spillover from highest `computeCallUpScore`.

- [ ] **Step 4: Run tests**
  - Run: `npx vitest run src/sim/international/squads.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/squads.ts src/sim/international/squads.test.ts`
  - `git commit -m "feat(sim): add national team activation and form/fitness squad call-ups"`

---

### Task 4: National Team Coaches & Staff (Domestic/Foreign, Club-Poached or Generated)

**Files:**
- Create: `src/sim/international/staff.ts`
- Test: `src/sim/international/staff.test.ts`

**Interfaces:**
- Consumes: `GameState`, `NationalTeam`, `Staff`, `Country`, `NamePool`, `Rng`, `ensureClubStaff` from `src/sim/season/lifecycle.ts`, `generatePersonName` from `src/sim/generation/names.ts`.
- Produces:
  - `foreignNationalCoachChance(fifaRank: number): number`
  - `ensureNationalTeamStaff(state: GameState, rng: Rng, seasonYear: number): void`
  - `processNationalStaffContracts(state: GameState, rng: Rng, seasonYear: number): void`

- [ ] **Step 1: Write failing tests in `src/sim/international/staff.test.ts`**
  - Test every active Senior and U20 national team receives 1 `head_coach` and 1 `assistant` with `nationalTeamId === team.id` and `clubId === null`.
  - Test inactive national teams (`active === false`) do not get coaches assigned.
  - Test mix of domestic and foreign coaches across 50+ active teams (both domestic and foreign nationalities appear).
  - Test club-coach poaching invariant (Review Focus #4): when an existing club coach is hired by a national team, their `clubId` becomes `null`, `nationalTeamId` is set, and the former club immediately gets a replacement head coach.
  - Test `processNationalStaffContracts` replaces retired or expired national team coaches cleanly.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/staff.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/sim/international/staff.ts`**
  - `foreignNationalCoachChance`: rank ≤ 25 → `0.25`, rank 26–90 → `0.50`, rank 91+ → `0.60`.
  - For each vacant role (`head_coach`, `assistant`): 50% attempt to hire from `state.staff` (preferring free agents, then club coaches matching nationality & quality band — if poached from a club, clear `clubId` and invoke `ensureClubStaff`), otherwise generate fictional staff via `namePools` scaled to FIFA tier (with higher `youth` for U20).

- [ ] **Step 4: Run tests**
  - Run: `npx vitest run src/sim/international/staff.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/staff.ts src/sim/international/staff.test.ts`
  - `git commit -m "feat(sim): add national team domestic and foreign coach/staff system"`

---

### Task 5: Match Engine & Result Application Integration

**Files:**
- Modify: `src/sim/match/strength.ts:1-63`
- Modify: `src/sim/match/engine.ts:30-160` (and stats/suspension/injury update section)
- Modify: `src/sim/season/apply.ts:1-50`
- Test: `src/sim/match/internationalMatch.test.ts`

**Interfaces:**
- Consumes: `NationalTeamStrengthTier`, `NationalTeam`, `updateFifaRankingsForMatch`, `isNationalTeamId`.
- Produces:
  - Extended `TeamStrengthInput` with optional `internationalContext?: { strengthTier: NationalTeamStrengthTier; isNeutralVenue: boolean }`.
  - Extended `MatchTeamInput` accepting `club: Pick<Club, 'id' | 'countryId' | 'reputation'>` + optional `internationalContext`.
  - Extended `MatchSimulationInput` with optional `isInternational?: boolean`, `isU20?: boolean`.
  - Extended `applyMatchResult` handling international standings, `internationalCaps`/`Goals`/`Assists`, `u20Caps`/`Goals`, `capTiedCountryId`, `NationalTeam.form`, and `updateFifaRankingsForMatch`.

- [ ] **Step 1: Write failing tests in `src/sim/match/internationalMatch.test.ts`**
  - Test `calculateTeamStrength` with `strengthTier: 'strong'` produces higher overall than `'average'` (+2.5) and `'weak'` (-2.5), and `isNeutralVenue: true` removes the `1.035` home bonus.
  - Test `calculateTeamStrength` reflects player `fitness` differences (a 95-fitness XI beats an identical 55-fitness XI).
  - Test `simulateMatch` + `applyMatchResult` on a competitive senior international fixture:
    - Does NOT change `player.seasonStats.appearances` or `goals`.
    - Increments `player.internationalCaps` for starters/subs who played and `internationalGoals` for scorers.
    - Sets `player.capTiedCountryId` on competitive senior match, but NOT on a friendly or U20 match.
    - Updates `NationalTeam.fifaPoints`, `fifaRank`, and `form`.
    - Tracks international red card in `player.internationalSuspensionMatches`, leaving club `player.suspensionMatches` untouched.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/match/internationalMatch.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement updates in `strength.ts`, `engine.ts`, and `apply.ts`**
  - In `strength.ts`: apply `tierBonus` (`strong: 2.5, average: 0, weak: -2.5`) and disable `homeMultiplier` when `isNeutralVenue` is true.
  - In `engine.ts`: relax `MatchTeamInput.club` type to `Pick<Club, 'id' | 'countryId' | 'reputation'>` (or `Club`), forward `internationalContext` to `calculateTeamStrength`, and when `input.isInternational` is true: skip mutating `player.seasonStats` and put red-card suspensions into `internationalSuspensionMatches` instead of `suspensionMatches`.
  - In `apply.ts`: when `fixture.isInternational` is true, update international `caps`/`goals`/`assists` (or `u20Caps`/`u20Goals`), set `capTiedCountryId` for competitive senior matches, update `NationalTeam.form`, and call `updateFifaRankingsForMatch` for senior matches.

- [ ] **Step 4: Run tests (including existing match engine tests)**
  - Run: `npx vitest run src/sim/match/ src/sim/season/apply.test.ts`
  - Expected: PASS (all new and existing match tests green).

- [ ] **Step 5: Commit**
  - `git add src/sim/match/strength.ts src/sim/match/engine.ts src/sim/season/apply.ts src/sim/match/internationalMatch.test.ts`
  - `git commit -m "feat(engine): integrate FIFA tier, neutral venue, and international stat isolation"`

---

### Task 6: International Competitions Registry, Sub-Regions & FIFA Days Calendar

**Files:**
- Create: `src/sim/international/competitions.ts`
- Modify: `src/sim/schedule/calendar.ts:1-45`
- Modify: `src/sim/schedule/domestic.ts:1-95`
- Test: `src/sim/international/competitions.test.ts`

**Interfaces:**
- Consumes: `Competition`, `Confederation`, `CountryId`, `INTERNATIONAL_BREAK_WEEKS`, `SEASON_WEEKS`.
- Produces:
  - `INTERNATIONAL_COMPETITIONS`: registry of all international `Competition` definitions (FIFA World Cup, 6 Confederation WC Qualifiers, Intercontinental Playoff, UEFA Euro, AFC Asian Cup, Copa América, AFCON, Gold Cup, OFC Nations Cup, AFF Championship, WAFF Championship, SAFF Championship, EAFF E-1 Championship, CAFA Nations Cup, FIFA U-20 World Cup, International Friendlies).
  - `REGIONAL_MEMBERSHIP`: `Record<'aff' | 'waff' | 'saff' | 'eaff' | 'cafa', readonly CountryId[]>`.
  - `getSummerTournamentsForYear(summerYear: number): SummerTournamentSpec[]`
  - `getInternationalBreakDate(seasonYear: number, week: number, matchday: 1 | 2): string`
  - `getOffseasonDate(seasonYear: number, offseasonWeek: number, matchday?: 1 | 2): string`
  - Updated `buildDomesticSlots` avoiding `INTERNATIONAL_BREAK_WEEKS`.

- [ ] **Step 1: Write failing tests in `src/sim/international/competitions.test.ts`**
  - Test `getSummerTournamentsForYear`:
    - `2026`: World Cup + AFF, WAFF, SAFF, EAFF, CAFA.
    - `2027`: AFC Asian Cup, AFCON, Gold Cup, U-20 World Cup.
    - `2028`: UEFA Euro, Copa América, OFC Nations Cup, AFF, WAFF, SAFF, EAFF, CAFA.
    - `2029`: AFCON, Gold Cup, U-20 World Cup.
    - `2030`: World Cup + regional cups.
  - Test `buildDomesticSlots` for a 46-round league (Review Focus #3) schedules all 46 rounds with zero fixtures on `[4, 8, 14, 25]`.
  - Test all country IDs in `REGIONAL_MEMBERSHIP` exist in `countries.json`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/competitions.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `competitions.ts`, `calendar.ts`, and `domestic.ts` updates**
  - Define all international competition specs and AFC sub-region country lists in `src/sim/international/competitions.ts`.
  - Add `getInternationalBreakDate` and `getOffseasonDate` to `src/sim/schedule/calendar.ts`.
  - Update `buildDomesticSlots` in `src/sim/schedule/domestic.ts` to exclude `INTERNATIONAL_BREAK_WEEKS` from weekend and midweek slots (using remaining 30 weeks × 2 slots = 60 slots).

- [ ] **Step 4: Run tests (including existing domestic/calendar tests)**
  - Run: `npx vitest run src/sim/international/competitions.test.ts src/sim/schedule/domestic.test.ts src/sim/schedule/calendar.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/competitions.ts src/sim/schedule/calendar.ts src/sim/schedule/domestic.ts src/sim/international/competitions.test.ts`
  - `git commit -m "feat(schedule): add international competition registry and reserve FIFA Days weeks"`

---

### Task 7: World Cup Qualifiers & International Friendlies Scheduler

**Files:**
- Create: `src/sim/international/qualifiers.ts`
- Create: `src/sim/international/friendlies.ts`
- Test: `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Fixture`, `NationalTeam`, `Confederation`, `INTERNATIONAL_BREAK_WEEKS`, `INTERNATIONAL_COMPETITIONS`, `getInternationalBreakDate`, `generateRoundRobin`, `Rng`.
- Produces:
  - `selectWorldCupHost(state: GameState, targetWorldCupYear: number, rng: Rng): NationalTeamId | null`
  - `initializeWorldCupQualifiersForSeason(state: GameState, season: Season, rng: Rng): void`
  - `advanceWorldCupPlayoffs(state: GameState, season: Season, week: number, rng: Rng): void`
  - `resolveWorldCupQualifiedTeams(state: GameState, season: Season): NationalTeamId[]`
  - `scheduleFriendliesForBreakWeek(state: GameState, season: Season, week: number, rng: Rng): Fixture[]`

- [ ] **Step 1: Write failing tests in `src/sim/international/qualifiers.test.ts`**
  - Test `initializeWorldCupQualifiersForSeason` creates group-stage fixtures across FIFA Days weeks (`4, 8, 14`, plus `25` in non-WC years) for active nations in each confederation, excluding the auto-qualified World Cup host.
  - Test `resolveWorldCupQualifiedTeams` returns 32 unique active `NationalTeamId`s (including host + confederation direct qualifiers + intercontinental playoff winners), or scales down cleanly if fewer than 32 active senior teams exist.
  - Test `scheduleFriendliesForBreakWeek` pairs idle active senior teams (including the WC host and teams in non-WCQ seasons) with both intra-confederation and inter-confederation opponents, never double-booking any team on the same matchday.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/qualifiers.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `qualifiers.ts` and `friendlies.ts`**
  - `qualifiers.ts`: seed active confederation teams by `fifaRank` into balanced groups of 4–6; map round-robin matchdays onto FIFA Days slots (`2` matchdays per break week); store ongoing 2-season cycle state in `state.internationalCycle`; schedule intercontinental playoffs in Week 25 of WC years; reallocate any unused confederation slots to highest-ranked remaining active teams.
  - `friendlies.ts`: collect active senior teams without a fixture on `(week, matchday)`, pair ~55% within confederation and ~45% across confederations biased toward similar FIFA ranks.

- [ ] **Step 4: Run tests**
  - Run: `npx vitest run src/sim/international/qualifiers.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/qualifiers.ts src/sim/international/friendlies.ts src/sim/international/qualifiers.test.ts`
  - `git commit -m "feat(sim): add World Cup Qualifiers and intra/inter-continental friendlies"`

---

### Task 8: Summer Tournaments Engine (World Cup 32, Continental, Regional & U20 World Cup 6-Team Groups)

**Files:**
- Create: `src/sim/international/tournaments.ts`
- Test: `src/sim/international/tournaments.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Fixture`, `NationalTeam`, `INTERNATIONAL_COMPETITIONS`, `REGIONAL_MEMBERSHIP`, `getSummerTournamentsForYear`, `resolveWorldCupQualifiedTeams`, `getOffseasonDate`, `sortStandings`, `Rng`.
- Produces:
  - `initializeSummerTournaments(state: GameState, season: Season, rng: Rng): void`
  - `advanceSummerTournamentStages(state: GameState, season: Season, completedOffseasonWeek: number, rng: Rng): void`
  - `recordTournamentHonors(state: GameState, season: Season, competitionId: CompetitionId): void`

- [ ] **Step 1: Write failing tests in `src/sim/international/tournaments.test.ts`**
  - Test World Cup (`summerYear = 2026`): 32 teams drawn into 8 groups of 4 (groups A–H), 3 group matchdays in offseason weeks 1–3, then advancing weeks 4→5→6→7 generates R16, QF, SF, 3rd Place, and Final, and records winner/runner-up/3rd honors on `NationalTeam.honors`.
  - Test U-20 World Cup (`summerYear = 2027`): 24 U20 teams drawn into **4 groups of 6 teams** (groups A–D), 5 group matchdays in offseason weeks 1–5, top 2 per group advance to QF (week 6), SF (week 7), 3rd Place & Final (week 8).
  - Test 24-team Continental Cup (Euro/Asian Cup/AFCON): 6 groups of 4 → top 2 + 4 best 3rd-place teams → R16 → QF → SF → Final.
  - Test AFF Championship: 10 ASEAN teams in 2 groups of 5 → top 2 → 2-leg SF → 2-leg Final; World Cup participants excluded from regional cups in WC years.
  - Test graceful scaling (Review Focus #2): U-20 World Cup with only 14 active U20 teams scales to 12 teams (2 groups of 6); tournament with 3 active teams skips cleanly without throwing.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/tournaments.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/sim/international/tournaments.ts`**
  - Unified group-stage + knockout state machine driven by `offseasonWeek` (stored in `fixture.week = SEASON_WEEKS + offseasonWeek`, i.e., `35..42`, or explicit `offseasonWeek` matching `weekSchema` / `1..42` — update `weekSchema` max to `42` in `schema.ts` so offseason tournament fixtures validate cleanly!).
  - Implement best-third-place ranking helper for 24-team tournaments, 2-leg knockout support for AFF Championship, single-round-robin champion resolution for EAFF E-1, and 6-team group stage for U-20 World Cup.

- [ ] **Step 4: Run tests**
  - Run: `npx vitest run src/sim/international/tournaments.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/international/tournaments.ts src/sim/international/tournaments.test.ts src/domain/schema.ts`
  - `git commit -m "feat(sim): add World Cup, Continental, Regional, and U20 6-team group tournaments"`

---

### Task 9: World Generation, Season Advance, Offseason & Legacy Save Migration

**Files:**
- Modify: `src/sim/generation/world.ts:1-219`
- Modify: `src/sim/season/advance.ts:1-223`
- Modify: `src/sim/season/offseason.ts:1-333`
- Modify: `src/store/useGameStore.ts` (or persistence loader where `parseGameState` is called)
- Test: `src/sim/international/integration.test.ts`

**Interfaces:**
- Consumes: `bootstrapNationalTeams`, `refreshNationalTeamSquads`, `ensureNationalTeamStaff`, `processNationalStaffContracts`, `initializeWorldCupQualifiersForSeason`, `advanceWorldCupPlayoffs`, `scheduleFriendliesForBreakWeek`, `initializeSummerTournaments`, `advanceSummerTournamentStages`, `INTERNATIONAL_COMPETITIONS`, `INTERNATIONAL_BREAK_WEEKS`.
- Produces: End-to-end simulation where creating a world, advancing 34 regular weeks + 8 offseason weeks across 2+ full seasons automatically runs FIFA Days (WC Qualifiers + Friendlies), updates live FIFA Rankings, runs the 2026 World Cup + Regional Cups, and runs the 2027 Asian Cup + AFCON + Gold Cup + U20 World Cup.

- [ ] **Step 1: Write failing integration tests in `src/sim/international/integration.test.ts`**
  - Test `createNewGame('intl-seed')` populates `state.nationalTeams`, activates only countries with ≥ 21 eligible players, assigns coaches/staff to all active NTs, and registers international competitions.
  - Test advancing a full season (34 regular weeks + 8 offseason weeks) simulates FIFA Days qualifiers/friendlies, updates FIFA Rankings dynamically, completes the 2026 World Cup & regional cups, and leaves `player.seasonStats` unpolluted by international matches.
  - Test advancing a second season (`2026/27`) completes the 2027 U-20 World Cup (with 6-team groups) and Asian Cup / AFCON / Gold Cup.
  - Test legacy save migration (Review Focus #5): a state with `nationalTeams: undefined` gets bootstrapped cleanly via `ensureInternationalState(state)`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/sim/international/integration.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Wire international lifecycle into `world.ts`, `advance.ts`, `offseason.ts`, and store loader**
  - `world.ts`: register `INTERNATIONAL_COMPETITIONS` into `state.competitions`, run `bootstrapNationalTeams`, `ensureNationalTeamStaff`, and `initializeWorldCupQualifiersForSeason`.
  - `advance.ts`: in `simulateFixture`, support `NationalTeamId` by projecting `NationalTeam` + `Country` + `squadPlayerIds` + `[headCoach, assistant]` + `internationalContext` into `simulateMatch`; on `INTERNATIONAL_BREAK_WEEKS`, refresh squads and schedule friendlies before simulating that week's international fixtures; after Week 25, resolve WC playoffs.
  - `offseason.ts`: at `offseasonWeek === 0` (after `finalizeSeasonHistory`), refresh Senior & U20 squads and call `initializeSummerTournaments`; each offseason week `1..8`, simulate international fixtures for `week = SEASON_WEEKS + week` and call `advanceSummerTournamentStages`; at rollover week 8, run `processNationalStaffContracts`, refresh squads, and initialize next season's WC qualifiers.
  - Store loader: call `ensureInternationalState(state)` when loading a saved game missing `nationalTeams`.

- [ ] **Step 4: Run integration & existing simulation tests**
  - Run: `npx vitest run src/sim/international/integration.test.ts src/test/simulationGolden.test.ts src/sim/season/`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/sim/generation/world.ts src/sim/season/advance.ts src/sim/season/offseason.ts src/store/ src/sim/international/integration.test.ts`
  - `git commit -m "feat(sim): wire national teams into world generation, season advance, and offseason"`

---

### Task 10: FlagCDN National Team Logo, National Teams Directory & Detail Pages

**Files:**
- Create: `src/components/domain/NationalTeamLogo.tsx`
- Create: `src/components/domain/StrengthTierBadge.tsx`
- Modify: `src/components/domain/index.ts`
- Create: `src/features/nationalTeams/NationalTeamsPage.tsx`
- Create: `src/features/nationalTeams/NationalTeamPage.tsx`
- Modify: `src/app/router.tsx`
- Modify: `src/app/layout/Sidebar.tsx`
- Test: `src/features/nationalTeams/NationalTeamsPage.test.tsx`

**Interfaces:**
- Consumes: `useGameStore`, `NationalTeam`, `Country`, `Flag`, `getFlagUrl` (`flagcdn.com`), `resolveTeamInfo`, `DataTable`, `Badge`, `Card`, `PageHeader`.
- Produces:
  - `<NationalTeamLogo country={country} tier={tier} size={...} />` rendering crisp FlagCDN (`https://flagcdn.com/w{width}/{flagCode}.png`) emblem + optional `U20` pill.
  - `<StrengthTierBadge tier={team.strengthTier} />` (`Strong` / `Average` / `Weak`).
  - Route `/national-teams`: live **FIFA Rankings** directory with Senior/U20 toggle, Confederation filter, Strength Tier filter, Active-only toggle, search, Rank + Δ arrow + FlagCDN logo + Country + Points + Tier + Head Coach.
  - Route `/national-teams/:nationalTeamId`: FlagCDN crest header, Senior/U20 switcher, FIFA Rank/Points/Tier, Head Coach & Assistant links, tabs for **Squad (21–26 call-ups with Club, OVR, Form, Fitness, Int'l Caps/Goals)**, **Fixtures & Results**, and **Honors**.

- [ ] **Step 1: Write failing UI tests in `src/features/nationalTeams/NationalTeamsPage.test.tsx`**
  - Test `NationalTeamLogo` renders `<img src="https://flagcdn.com/w80/..." />` for a country with `flagCode`.
  - Test `NationalTeamsPage` renders active national teams sorted by live `fifaRank`, filters by confederation and Senior/U20, and hides inactive nations when "Active only" is checked.
  - Test `NationalTeamPage` renders the called-up 21–26 squad with form/fitness columns, head coach link, and honors list.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/nationalTeams/NationalTeamsPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement components, pages, router & sidebar entries**
  - Build `NationalTeamLogo.tsx` and `StrengthTierBadge.tsx` and export from `src/components/domain/index.ts`.
  - Build `NationalTeamsPage.tsx` and `NationalTeamPage.tsx` matching the existing design system (`--surface`, `--surface-2`, `--border`, `--accent`, `DataTable`).
  - Register `/national-teams` and `/national-teams/:nationalTeamId` in `src/app/router.tsx` and add `National Teams` with `Globe` icon to `src/app/layout/Sidebar.tsx`.

- [ ] **Step 4: Run UI tests**
  - Run: `npx vitest run src/features/nationalTeams/NationalTeamsPage.test.tsx src/app/layout/AppLayout.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/components/domain/ src/features/nationalTeams/ src/app/router.tsx src/app/layout/Sidebar.tsx`
  - `git commit -m "feat(ui): add FlagCDN national team logos, FIFA rankings, and national team pages"`

---

### Task 11: Integrate International Views into Existing Pages & Final Verification

**Files:**
- Modify: `src/features/competitions/CompetitionsPage.tsx`
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Modify: `src/features/matches/FixturesPage.tsx`
- Modify: `src/features/matches/MatchPage.tsx`
- Modify: `src/features/players/PlayerPage.tsx`
- Modify: `src/features/staff/StaffMemberPage.tsx`
- Test: `src/features/matches/InternationalViews.test.tsx`

**Interfaces:**
- Consumes: `resolveTeamInfo`, `NationalTeamLogo`, `StrengthTierBadge`, `isNationalTeamId`.
- Produces: Seamless rendering of international competitions, fixtures, match reports (with FlagCDN logos & neutral venue tag), player international caps/goals/cap-tied badge, and staff national team role/history.

- [ ] **Step 1: Write failing tests in `src/features/matches/InternationalViews.test.tsx`**
  - Test `MatchPage` renders an international match cleanly using `NationalTeamLogo` (FlagCDN) and links to `/national-teams/:id` without crashing on missing `state.clubs[id]`.
  - Test `PlayerPage` displays International Caps, Goals, Assists, and Cap-tied nation.
  - Test `StaffMemberPage` displays current National Team link when `staff.nationalTeamId` is set.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/matches/InternationalViews.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Update the 6 existing feature pages**
  - Replace direct `state.clubs[id]` lookups in `FixturesPage`, `MatchPage`, and `CompetitionPage` with `resolveTeamInfo(state, id)` + `<NationalTeamLogo>` for national teams and `<ClubLogo>` for clubs.
  - Add International / U20 International filter tabs to `CompetitionsPage`.
  - Add International career stats card to `PlayerPage` and National Team job/history section to `StaffMemberPage`.

- [ ] **Step 4: Run full verification suite**
  - Run: `npm run typecheck && npm run test && npm run build`
  - Expected: All tests PASS, 0 TypeScript errors, clean Vite production build.

- [ ] **Step 5: Commit**
  - `git add src/features/competitions/ src/features/matches/ src/features/players/ src/features/staff/`
  - `git commit -m "feat(ui): integrate international competitions, matches, and player/staff stats"`
