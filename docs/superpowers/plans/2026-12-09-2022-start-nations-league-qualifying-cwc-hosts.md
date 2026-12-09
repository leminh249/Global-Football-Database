# 2022/23 World Start, Nations League Continental Qualification, Inaugural U-20 Qualifiers, Random 1–4 Club World Cup Hosts & Periodic Season Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Start new worlds at season `2022/23`, use Nations League as the permanent qualification pathway for all 6 senior continental championships (decoupling WCQ to pure World Cup qualifying), add inaugural `2022/23` U-20 qualifiers feeding FIFA U-20 World Cup 2023, elect 1–4 strong random host nations + strong domestic host clubs with multi-stadium venues for FIFA Club World Cup, and filter biennial/quadrennial competition season selectors to only seasons that actually have an edition.

**Architecture:** All changes stay within existing simulation and UI boundaries (no new competition IDs, no mandatory schema fields). `InternationalCycleState` gains an optional `continentalQualifiersByEdition` map keyed by `${conf}:${nlSeasonYear}` so Nations League cleanly feeds upcoming continental cups without leaking stale previous-edition data; `isCompressedWcqCycle(state, targetYear)` replaces hardcoded `targetYear <= 2026` so new `2022/23` worlds run full 3-season WCQ for 2026 while legacy `2025/26` saves remain backward compatible; `clubWorldCup.ts` reuses `hosting.ts` and `venues.ts`; and a dedicated `getCompetitionSeasons` helper filters `CompetitionPage`'s `<SeasonSelector>`.

**Tech Stack:** TypeScript, React, Vitest, Zod, Vite.

**Spec:** `docs/superpowers/specs/2026-12-09-2022-start-nations-league-qualifying-cwc-hosts-design.md`

## Global Constraints

- Initial season for new worlds: `INITIAL_SEASON_YEAR = 2022` (`season:2022-23`, `summerYear = 2023`).
- Regular season: `SEASON_WEEKS = 34`; FIFA break weeks: `[4, 8, 14, 25]` (2 matchdays each); `OFFSEASON_WEEKS = 8`.
- Senior World Cup remains 32 teams (2022 Wikipedia WCQ format across all 6 confederations); FIFA U-20 World Cup remains 48 teams (`UEFA 11, CAF 10, AFC 9, CONCACAF 8, CONMEBOL 7, OFC 3`); FIFA Club World Cup remains 32 clubs every 4 years from `2025`.
- Determinism: zero `Math.random()`; all randomness uses `createRng(...)` with deterministic seeds.
- Backward compatibility: every new field on `InternationalCycleState` is optional in `types.ts` and `schema.ts`; legacy `2025/26` saves must still parse and simulate without breaking.
- Target git branch: `master`.

## Review Focus

1. **Legacy `2025/26` saves loading under new `2022/23` defaults:** A pre-update save whose `seasons[0].year === 2025` must still evaluate `isCompressedWcqCycle(state, 2026) === true` and fall back to legacy `continentalQualifiers[conf]` when `continentalQualifiersByEdition` is absent. *(Pinned in Tasks 1 & 2 tests.)*
2. **Stale continental qualifiers before an active Nations League finishes:** During `2024/25` Weeks 1–19 (before 2024/25 Nations League completes at Week 20), `getTournamentTeamIds` for Summer 2025 AFCON / Gold Cup must NOT display 2022/23 qualifiers; it must show only hosts until `2024/25` locks `CAF:2024` / `CONCACAF:2024`. *(Pinned in Task 2 test.)*
3. **Continental Cup host nation outside Nations League top 24/16/8:** When a host nation is elected before Nations League finishes and finishes outside the top quota (e.g., League C/D), the host must still appear in the finals and displace the lowest-ranked non-host qualifier so final team count stays exact (`24 / 16 / 10 / 8`). *(Pinned in Task 2 test.)*
4. **Club World Cup 1–4 co-hosts + per-country 2-club cap + synthetic test worlds:** Selecting 2–4 co-hosts (including cross-confederation or same-confederation pairs, or a host country whose clubs also won C1) must always produce exactly 32 unique clubs, pass the group draw with zero constraint violations, reject weak countries in full worlds, and still succeed gracefully in club-only synthetic worlds without `nationalTeams`. *(Pinned in Task 4 tests.)*
5. **Periodic competition opened before its first edition (e.g., World Cup or Club World Cup in `2022/23`) or during an off-year after an edition (`2026/27`):** Before any edition exists, `CompetitionPage` must omit `<SeasonSelector>` and still render without crashing; in an off-year after an edition exists, it must exclude off-years from `<SeasonSelector>` and auto-select the latest edition season. *(Pinned in Task 5 tests.)*

---

### Task 1: Schema, Types & `2022/23` World Start + Dynamic Compressed-WCQ Detection

**Files:**
- Modify: `src/domain/types.ts:368-403`
- Modify: `src/domain/schema.ts:598-636`
- Modify: `src/sim/generation/world.ts:31-33`
- Modify: `src/sim/generation/referees.ts:13`
- Modify: `src/sim/worldTemplate.ts:22`
- Modify: `src/sim/match/lineup.ts:225-233`
- Modify: `src/sim/schedule/coefficients.ts:455`
- Modify: `src/sim/international/qualifiers.ts:208-232,250-304,900-915,1525-1535,2300-2435,2695-2715`
- Modify: `src/sim/international/index.ts` (export `isCompressedWcqCycle`)
- Modify: `src/features/data/DataPage.tsx:522-524`
- Modify: `src/features/competitions/ConfederationRankingsTable.tsx:99-101`
- Test: `src/sim/generation/world.test.ts`, `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Produces:
  - `InternationalCycleState.continentalQualifiersByEdition?: Record<string, NationalTeamId[]>`
  - `isCompressedWcqCycle(state: GameState, targetWorldCupYear: number): boolean` exported from `src/sim/international/qualifiers.ts` and re-exported from `src/sim/international/index.ts`.

- [ ] **Step 1: Write failing tests for `2022/23` initial season and dynamic `isCompressedWcqCycle`**

In `src/sim/generation/world.test.ts`, add/update assertion:
- `createNewGame('seed-2022')` creates `currentSeasonId === 'season:2022-23'`, `seasons[0].year === 2022`, initializes Nations League fixtures in `2022/23`, and does NOT start WCQ fixtures in `2022/23`.
In `src/sim/international/qualifiers.test.ts`, add tests:
- `isCompressedWcqCycle(stateStarting2022, 2026)` returns `false` (full 3-season 2026 WCQ cycle).
- `isCompressedWcqCycle(legacyStateStarting2025, 2026)` returns `true` (backward-compatible compressed 2025/26 cycle).
- `gameStateSchema.safeParse` accepts `continentalQualifiersByEdition` and `targetWorldCupYear: 2022..2300`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/sim/generation/world.test.ts src/sim/international/qualifiers.test.ts`
Expected: FAIL (`season:2025-26 !== season:2022-23`, `isCompressedWcqCycle` not defined).

- [ ] **Step 3: Implement schema/type additions, `2022/23` anchors, and `isCompressedWcqCycle`**

- In `src/domain/types.ts`: add optional `continentalQualifiersByEdition?: Record<string, NationalTeamId[]>;` to `InternationalCycleState`.
- In `src/domain/schema.ts`: lower `targetWorldCupYear` `.min(2026)` → `.min(2022)` in `wcqCycleSnapshotSchema` and `internationalCycleSchema`; add `continentalQualifiersByEdition: z.record(z.string(), z.array(idSchema)).optional()` to `internationalCycleSchema`.
- In `src/sim/generation/world.ts`: set `INITIAL_SEASON_YEAR = 2022`.
- In `src/sim/generation/referees.ts`: set `REFEREE_ANCHOR_YEAR = 2022`.
- In `src/sim/worldTemplate.ts`: set `INITIAL_FOUNDED_YEAR = 2022`.
- In `src/sim/match/lineup.ts`: compute captain age anchor from the active season/reference year (pass optional `seasonYear = 2022` or read from fixture/season date, falling back to `2022` instead of hardcoded `2025`).
- In `src/sim/schedule/coefficients.ts` and `src/features/competitions/ConfederationRankingsTable.tsx`: change fallback year `2025` → `2022`.
- In `src/features/data/DataPage.tsx`: render `formatSeasonLabel(career?.seasons[0]?.year ?? 2022)` (or `2022/23` when no career loaded).
- In `src/sim/international/qualifiers.ts`:
  - Export `isCompressedWcqCycle(state: GameState, targetWorldCupYear: number): boolean` returning `(state.seasons[0]?.year ?? 2022) > targetWorldCupYear - 3`.
  - Preserve `continentalQualifiersByEdition` across cycle resets in `ensureCycleState`.
  - Replace every `targetYear <= 2026` / `activeTarget <= 2026` / `priorTarget <= 2026` / `seasonTargetYear <= 2026` / `cycle.targetWorldCupYear <= 2026` with `isCompressedWcqCycle(state, ...)`; pass `isCompressed` into `buildWcqCycleSnapshot(cycle, isCompressed)` (defaulting to `cycle.targetWorldCupYear <= 2026` only if omitted).
- Export `isCompressedWcqCycle` from `src/sim/international/index.ts`.
- Update existing `world.test.ts` expectations that explicitly asserted `'season:2025-26'` / `2025` on a freshly created world.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npx vitest run src/sim/generation/world.test.ts src/sim/international/qualifiers.test.ts src/sim/worldTemplate.test.ts src/sim/generation/referees.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 1**

```powershell
git add src/domain/types.ts src/domain/schema.ts src/sim/generation/world.ts src/sim/generation/world.test.ts src/sim/generation/referees.ts src/sim/worldTemplate.ts src/sim/match/lineup.ts src/sim/schedule/coefficients.ts src/sim/international/qualifiers.ts src/sim/international/qualifiers.test.ts src/sim/international/index.ts src/features/data/DataPage.tsx src/features/competitions/ConfederationRankingsTable.tsx
git commit -m "feat(sim): start new worlds in 2022/23 with dynamic compressed WCQ detection"
```

---

### Task 2: Nations League as Permanent Continental Cup Qualifier (Decoupled from WCQ)

**Files:**
- Modify: `src/sim/international/nationsLeague.ts`
- Modify: `src/sim/international/qualifiers.ts:1625-1645,2436-2725`
- Modify: `src/sim/international/tournaments.ts:334-415,905-930`
- Modify: `src/sim/international/participants.ts:14-67`
- Modify: `src/sim/international/index.ts`
- Test: `src/sim/international/nationsLeague.test.ts`, `src/sim/international/participants.test.ts`, `src/sim/international/tournaments.test.ts`, `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: `InternationalCycleState.continentalQualifiersByEdition` (Task 1), `CONTINENTAL_CUP_QUOTA`, `rankTeamsByGroupTier`, `sortCrossGroupStandings`.
- Produces:
  - `getFeedingNationsLeagueYear(summerYear: number): number` in `nationsLeague.ts` (`summerYear % 2 === 1 ? summerYear - 1 : summerYear - 2`).
  - `computeNationsLeagueContinentalQualifiers(tierGroups: Map<NationsLeagueTier, Array<{ group: string; rows: Standing[] }>>, nextTiers: Record<NationalTeamId, NationsLeagueTier>, compFixtures: readonly Fixture[]): NationalTeamId[]` in `nationsLeague.ts`.
  - `getContinentalQualifiersForSummer(state: GameState, conf: Confederation, summerYear: number): NationalTeamId[]` in `nationsLeague.ts`.
  - `getNationsLeagueContinentalQualifiedSet(state: GameState, season: Season, conf: Confederation): ReadonlySet<NationalTeamId>` in `nationsLeague.ts` (for UI badges on Nations League tables).
  - Re-export all four from `src/sim/international/index.ts`.

- [ ] **Step 1: Write failing tests for Nations League continental qualification, stale-qualifier prevention, host displacement, and WCQ decoupling**

In `src/sim/international/nationsLeague.test.ts`:
- `getFeedingNationsLeagueYear(2023) === 2022`, `getFeedingNationsLeagueYear(2024) === 2022`, `getFeedingNationsLeagueYear(2025) === 2024`, `getFeedingNationsLeagueYear(2028) === 2026`.
- When `2022/23` Nations League group stage completes for CONCACAF (35 teams: A=16, B=12, C=7), `state.internationalCycle.continentalQualifiersByEdition['CONCACAF:2022']` ranks the 13 retained League A teams + 3 promoted League B group winners in positions 1–16 ahead of the 3 relegated League A teams.
- When `2022/23` Nations League group stage completes for UEFA (55 teams: A=16, B=16, C=16, D=7), `UEFA:2022` places League A retained (12) → League B winners (4) → League A relegated (4) → League B runners-up (4) in the top 24.
In `src/sim/international/participants.test.ts`:
- In `2024/25` Week 1 (before 2024/25 Nations League finishes), even if `continentalQualifiersByEdition['CAF:2022']` and legacy `continentalQualifiers.CAF` exist, `getTournamentTeamIds(state, season2024, 'competition:caf-afcon')` returns ONLY hosts (no stale 2022/23 qualifiers!). Once `CAF:2024` is locked, it returns hosts + top non-host qualifiers up to 24.
- In a legacy save without `continentalQualifiersByEdition` and without an in-progress Nations League for `feedingYear`, `getContinentalQualifiersForSummer` falls back to `cycle.continentalQualifiers[conf]`.
- When an elected continental cup host finishes outside the Nations League top 24 (e.g., League C/D), the host still qualifies automatically and final tournament count remains strictly 24.
In `src/sim/international/qualifiers.test.ts`:
- Completing WCQ Round 1 no longer overwrites `cycle.continentalQualifiers[conf]`, and `getQualifierDetailedStatuses` returns `continentalQualified: false, continentalLabel: null`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/sim/international/nationsLeague.test.ts src/sim/international/participants.test.ts src/sim/international/qualifiers.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement Nations League continental qualification and decouple WCQ**

- In `src/sim/international/nationsLeague.ts`:
  - Implement `getFeedingNationsLeagueYear(summerYear)`.
  - Implement `computeNationsLeagueContinentalQualifiers(tierGroups, nextTiers, compFixtures)`:
    - For each tier in `TIER_ORDER`: split teams into retained (stays in `tier` under `nextTiers`, ordered by `rankTeamsByGroupTier`), promoted from `tier + 1` (moved up to `tier` under `nextTiers`, ordered by `sortCrossGroupStandings`), and direct-relegated from `tier` (moved down to `tier + 1`, ordered by `sortCrossGroupStandings`).
    - Concatenate top-down: `[A retained, B→A promoted, A relegated, B retained (not promoted), C→B promoted, B relegated, C retained, D→C promoted, C relegated, D remaining]`, deduplicated preserving first occurrence.
  - Inside `advanceNationsLeagueStages` right after `computePromotionRelegationAndPlayoffs`: compute and write `cycle.continentalQualifiersByEdition[\`${conf}:${season.year}\`]` and `cycle.continentalQualifiers[conf]`.
  - Implement `getContinentalQualifiersForSummer(state, conf, summerYear)`:
    - Compute `feedingYear = getFeedingNationsLeagueYear(summerYear)`.
    - If `cycle.continentalQualifiersByEdition?.[\`${conf}:${feedingYear}\`]` has entries, return it.
    - Check if the feeding Nations League season exists in `state.seasons` and has an uncompleted `group_stage` (or hasn't locked `${conf}:${feedingYear}` yet while `season.year === feedingYear`); if so, return `[]` so stale prior-edition qualifiers never leak.
    - Otherwise fall back to legacy `cycle.continentalQualifiers?.[conf] ?? []`.
  - Implement `getNationsLeagueContinentalQualifiedSet(state, season, conf)`: returns the set of qualified teams (using target quota `CONTINENTAL_CUP_QUOTA[conf].targetTeams` + any elected hosts of the upcoming continental cup fed by `season.year`).
- In `src/sim/international/tournaments.ts`:
  - In `selectParticipantsWithoutHosts` (`spec.kind === 'continental'`): read qualified teams via `getContinentalQualifiersForSummer(state, spec.confederation, season.year + 1)` (preserving FIFA-rank fallback only if empty when tournament kicks off).
  - In `getTournamentHostIds` (`spec.kind === 'continental'`): elect hosts from ALL active senior teams of `spec.confederation` (not gated on `selectParticipantsWithoutHosts`) so hosts are picked reliably before Nations League finishes.
- In `src/sim/international/participants.ts`:
  - For `spec.kind === 'continental'`: read `getContinentalQualifiersForSummer(state, spec.confederation, season.year + 1)` instead of `getConfirmedQualifierTeams(..., true, hosts)` so preview strictly reflects Nations League qualification (and shows only hosts before the feeding Nations League finishes).
- In `src/sim/international/qualifiers.ts`:
  - Remove writing `cycle.continentalQualifiers[conf]` inside `advanceWorldCupQualifiers`.
  - Update `getQualifierDetailedStatuses` so `continentalQualified` is `false` and `continentalLabel` is `null` (pure WCQ).
- Re-export new helpers in `src/sim/international/index.ts`.

- [ ] **Step 4: Run tests and fix any existing unit test assertions that assumed WCQ populated continental qualifiers**

Run: `npx vitest run src/sim/international/nationsLeague.test.ts src/sim/international/participants.test.ts src/sim/international/tournaments.test.ts src/sim/international/qualifiers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```powershell
git add src/sim/international/nationsLeague.ts src/sim/international/nationsLeague.test.ts src/sim/international/qualifiers.ts src/sim/international/qualifiers.test.ts src/sim/international/tournaments.ts src/sim/international/tournaments.test.ts src/sim/international/participants.ts src/sim/international/participants.test.ts src/sim/international/index.ts
git commit -m "feat(international): use Nations League as continental cup qualifier and decouple WCQ"
```

---

### Task 3: Inaugural `2022/23` U-20 Qualifiers (Direct to 48-Team FIFA U-20 World Cup 2023)

**Files:**
- Modify: `src/sim/international/u20Qualifiers.ts`
- Modify: `src/sim/international/index.ts:39-67,204-212`
- Modify: `src/sim/international/participants.ts:44-62`
- Test: `src/sim/international/u20Qualifiers.test.ts`

**Interfaces:**
- Consumes: `U20_WORLD_CUP_SLOTS`, `getTournamentHostIds` (`competition:fifa-u20-world-cup`).
- Produces:
  - `isInauguralU20WcQualifierSeason(state: GameState, season: Season): boolean` exported from `src/sim/international/u20Qualifiers.ts` and `src/sim/international/index.ts`.

- [ ] **Step 1: Write failing tests for inaugural `2022/23` U-20 World Cup qualification**

In `src/sim/international/u20Qualifiers.test.ts`, add tests:
- In a world starting at `2022/23` (`season.year = 2022`, `summerYear = 2023`), `isInauguralU20WcQualifierSeason(state, season)` is `true`; in `2024/25` (`season.year = 2024`) of the same world, it is `false`.
- `initializeU20QualifiersForSeason` in `2022/23` schedules group fixtures for all 6 `u20q-*` competitions (including OFC groups for 3 WC slots), excludes elected `competition:fifa-u20-world-cup` host(s) from their confederation's qualifier groups, and finishes within Weeks 4–14 (before Week 25).
- Completing all `2022/23` `u20q-*` fixtures and calling `advanceU20Qualifiers` locks `state.internationalCycle.u20Qualifiers[\`${conf}:2023\`]` with exact `U20_WORLD_CUP_SLOTS[conf]` counts (`UEFA 11, CAF 10, AFC 9, CONCACAF 8, CONMEBOL 7, OFC 3`, summing to 48) including hosts, and `resolveU20WorldCupParticipants(state, 2023, rng)` selects those exact qualified teams.
- In `2023/24` (`summerYear = 2024`), standard continental U-20 qualification (`u20ContinentalQualifiers[\`${conf}:2024\`]`) runs unchanged.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/sim/international/u20Qualifiers.test.ts`
Expected: FAIL (`isInauguralU20WcQualifierSeason` not defined; `2022/23` skips initialization).

- [ ] **Step 3: Implement inaugural `2022/23` U-20 qualification in `u20Qualifiers.ts` and host-ordering in `index.ts`**

- In `src/sim/international/u20Qualifiers.ts`:
  - Export `isInauguralU20WcQualifierSeason(state: GameState, season: Season): boolean`: returns `(season.year + 1) % 2 === 1 && season.year === (state.seasons[0]?.year ?? season.year)`.
  - Update `getU20QualifierTargetSlots(state, season, conf)`:
    - In inaugural mode: `Math.max(0, U20_WORLD_CUP_SLOTS[conf] - confWcHosts.length)` where `confWcHosts` are hosts from `season.tournamentHosts?.['competition:fifa-u20-world-cup']` belonging to `conf`.
    - In even-summer mode: existing logic (`targetTeams - finalsHosts.length`).
  - Update `initializeU20QualifiersForSeason`:
    - Allow execution when `summerYear % 2 === 0 || isInauguralU20WcQualifierSeason(state, season)`.
    - In inaugural mode: check idempotency against `cycle.u20Qualifiers?.[\`${conf}:${summerYear}\`]`; exclude U-20 WC hosts of `conf`; run seeded pot single round-robin groups for ALL 6 confederations (OFC uses `Math.min(2, Math.max(1, Math.floor(nonHosts.length / 4)))` groups; CONMEBOL uses `Math.min(2, Math.max(1, Math.floor(nonHosts.length / 3)))`; others `Math.min(10, Math.max(2, Math.ceil(nonHosts.length / 5)))`).
  - Update `advanceU20Qualifiers`:
    - In inaugural mode: rank non-hosts via `rankTeamsByGroupTier`, write `cycle.u20Qualifiers[\`${conf}:${summerYear}\`] = [...confHosts, ...rankedNonHosts.slice(0, slotsNeeded)].slice(0, U20_WORLD_CUP_SLOTS[conf])`, set `season.continentalStages[qCompId] = 'complete'`.
  - Update `getU20QualifierQualifiedTeams(state, season, conf)` to return `u20Qualifiers[\`${conf}:${summerYear}\`]` in inaugural mode and `u20ContinentalQualifiers[\`${conf}:${summerYear}\`]` otherwise.
- In `src/sim/international/index.ts`:
  - Call `ensureSummerTournamentHosts(state, season)` **before** `initializeU20QualifiersForSeason` inside `ensureInternationalState` so U-20 WC 2023 hosts exist before `2022/23` U-20 qualifier groups are drawn.
  - Export `isInauguralU20WcQualifierSeason`.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npx vitest run src/sim/international/u20Qualifiers.test.ts src/sim/international/participants.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 3**

```powershell
git add src/sim/international/u20Qualifiers.ts src/sim/international/u20Qualifiers.test.ts src/sim/international/index.ts src/sim/international/participants.ts
git commit -m "feat(u20): run inaugural 2022/23 U-20 qualifiers directly for 48-team FIFA U-20 World Cup 2023"
```

---

### Task 4: FIFA Club World Cup — Random 1–4 Strong Hosts, Strong Club Representatives & Multi-Stadium Venues

**Files:**
- Modify: `src/sim/international/hosting.ts:164-200`
- Modify: `src/sim/schedule/clubWorldCup.ts`
- Test: `src/sim/schedule/clubWorldCup.test.ts`, `src/sim/international/hosting.test.ts`

**Interfaces:**
- Consumes: `selectQualifiedTournamentHosts`, `HOSTING_REQUIREMENTS`, `getHostingRequirementSpec`, `getVenuePoolOptionsForCompetition` (`hosting.ts`), `selectTournamentVenuePool`, `pickFixtureVenue` (`venues.ts`).
- Produces:
  - `HOSTING_REQUIREMENTS['competition:fifa-club-world-cup']` in `hosting.ts`.
  - `selectClubWorldCupHostCountries(state: GameState, season: Season, rng: Rng): CountryId[]` in `clubWorldCup.ts` (exported for direct unit testing).
  - `getClubWorldCupConfederationSlots(hostConfCounts: ReadonlyMap<Confederation, number>, primaryHostConf?: Confederation): Record<Confederation, number>` in `clubWorldCup.ts`.

- [ ] **Step 1: Write failing tests for random 1–4 strong Club World Cup hosts, strong club selection, 32-club balance, and multi-stadium venues**

In `src/sim/schedule/clubWorldCup.test.ts`, add tests:
- Across multiple seeds on the real club database (`loadClubs()` + `loadCountries()`), `initializeClubWorldCup` for `2024/25` (`year = 2025`):
  - Does NOT hardcode USA across all seeds (multiple distinct host sets appear across 20 seeds).
  - Produces between `1` and `4` hosts (`season.tournamentHosts[CLUB_WORLD_CUP].length` in `1..4`), with some seeds producing solo hosts and some producing 2–4 geographically compatible co-hosts.
  - Every elected host country has strong football infrastructure (meets `HOSTING_REQUIREMENTS['competition:fifa-club-world-cup']` or high club reputation—never weak nations like Anguilla/Aruba/San Marino).
  - Every host club is its host nation's Tier-1 domestic champion (when standings exist) or highest-reputation Tier-1 club (never a weak/lower-tier club).
  - Total participants are always strictly `32` unique clubs across all 1–4 host counts, host clubs are placed in separate groups (`A..D`) in Pot 1, and all group constraints hold (max 1 per country, max 2 UEFA, max 1 non-UEFA confederation).
  - Fixtures span multiple distinct stadiums across the host nation(s) (`new Set(fixtures.map(f => f.venueStadium)).size >= 4`), with marquee stadium for Opening Match / Final.
  - Consecutive editions (`2025` → `2029`) avoid repeating the exact same host nation when alternatives exist.
- Synthetic `world()` tests (no `nationalTeams`) continue to pass with 32 clubs, 8 groups, 48 group games, and 63 total matches.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/sim/schedule/clubWorldCup.test.ts`
Expected: FAIL (hardcoded USA, always 1 host, single stadium).

- [ ] **Step 3: Implement Club World Cup hosting criteria, 1–4 host election, balanced 32-club slots, and multi-stadium venues**

- In `src/sim/international/hosting.ts`:
  - Add `'competition:fifa-club-world-cup'` entry to `HOSTING_REQUIREMENTS`:
    `venuePoolMin: 8, venuePoolMax: 12`, `capacityTiers: [{ minCapacity: 65_000, minCount: 1 }, { minCapacity: 20_000, minCount: 8 }]`, `marqueeMinCapacity: 65_000`, `semiFinalMinCapacity: 50_000`, `minStadiumsPerCoHost: 2`, `baseMatchMinCapacity: 20_000`, `minDevScoreSolo: 44`, `minDevScoreCoHost: 26`, `allowedHostCounts: [1, 2, 3, 4]`, `allowCrossConfederation: true`.
- In `src/sim/schedule/clubWorldCup.ts`:
  - Implement `selectClubWorldCupHostCountries(state, season, rng)`:
    - Identify eligible non-sanctioned countries that have at least one Tier-1 club (in real worlds with clubs having `reputation >= 70`, filter to countries whose top club has `reputation >= 65` so weak nations never enter).
    - Build candidate `NationalTeam` list (using real senior `state.nationalTeams` when present, or lightweight virtual senior `NationalTeam` stubs derived from `countryId` + best club reputation rank when `state.nationalTeams` is absent).
    - Gather `previousHostIds` from the latest earlier season's `tournamentHosts?.[CLUB_WORLD_CUP]` mapped to their `nt:senior:${countryId}`.
    - Call `selectQualifiedTournamentHosts(state, CLUB_WORLD_CUP, candidates, rng, { previousHostIds, maxHosts: 4 })`, mapping chosen IDs back to `CountryId[]`.
  - For each elected host country, pick 1 strong host club: current season's Tier-1 league champion (`sortStandings(season.standings[tier1LeagueId])[0]`) if available and eligible, else highest-reputation Tier-1 club in that country.
  - Implement `getClubWorldCupConfederationSlots(hostConfCounts, primaryHostConf)` mirroring `getConfederationDirectSlots`: base `UEFA 12, CONMEBOL 6, AFC 4, CAF 4, CONCACAF 4, OFC 1`, primary host uses the 1 reserved host berth, each extra co-host deducts 1 from its own confederation (overflow deducted from `['UEFA', 'CONMEBOL', 'AFC', 'CAF', 'CONCACAF']`).
  - Update `participantsFor(state, season, rng)` to return `{ clubs, hosts }` (32 unique clubs: `hosts` + remaining confederation quotas, counting host clubs toward per-country 2-club cap except for C1 champions).
  - In `initializeClubWorldCup`:
    - Seed `hosts` into Pot 1 and pre-assign `hosts[i]` to distinct groups `0..hosts.length - 1`, then draw remaining Pot 1 and Pots 2–4 respecting per-country and confederation constraints.
    - Build tournament venue pool via `selectTournamentVenuePool` (converting host clubs' `countryId`s or using `pickFixtureVenue` with `getHostingRequirementSpec(CLUB_WORLD_CUP)` and `getVenuePoolOptionsForCompetition(CLUB_WORLD_CUP)`) and assign stage-aware venues to group stage and knockout fixtures (both in `initializeClubWorldCup` and `advanceClubWorldCup`).
    - Store `season.tournamentHosts[CLUB_WORLD_CUP] = hosts` and `season.tournamentDraws[CLUB_WORLD_CUP].hosts = hosts`.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npx vitest run src/sim/schedule/clubWorldCup.test.ts src/sim/international/hosting.test.ts src/features/competitions/ClubWorldCup.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```powershell
git add src/sim/international/hosting.ts src/sim/schedule/clubWorldCup.ts src/sim/schedule/clubWorldCup.test.ts src/features/competitions/ClubWorldCup.test.tsx
git commit -m "feat(cwc): elect 1-4 strong random host nations, strong host clubs, and multi-stadium venues"
```

---

### Task 5: Periodic Competition Season Filter & Nations League / U-20 Pathway UI

**Files:**
- Create: `src/features/competitions/competitionSeasons.ts`
- Create: `src/features/competitions/competitionSeasons.test.ts`
- Modify: `src/features/competitions/CompetitionPage.tsx:450-780,1368-1510`
- Modify: `src/features/competitions/QualificationPathwayPanel.tsx:60-85,440-770`
- Modify: `src/features/competitions/TournamentDrawPanel.tsx:16-50`
- Test: `src/features/competitions/CompetitionPage.test.tsx`, `src/features/competitions/QualificationPathwayPanel.test.tsx`

**Interfaces:**
- Consumes: `isCompressedWcqCycle`, `getFeedingNationsLeagueYear`, `getNationsLeagueContinentalQualifiedSet`, `isNationsLeagueSeason`, `isInauguralU20WcQualifierSeason`, `getMidseasonTournamentsForYear`, `getSummerTournamentsForYear` (Tasks 1–3).
- Produces:
  - `getCompetitionSeasons(game: GameState, competition: Competition): Season[]` in `src/features/competitions/competitionSeasons.ts` (sorted descending by `year`).

- [ ] **Step 1: Write failing tests for periodic season filtering and updated Nations League / WCQ / U-20 pathway UI**

Create `src/features/competitions/competitionSeasons.test.ts` testing across a 6-season game (`2022/23`–`2027/28`):
- Annual league (`eng-premier-league`) and club continental (`uefa-champions-league`) return all 6 seasons.
- `fifa-world-cup` returns only `[2025/26]`.
- `fifa-club-world-cup` returns only `[2024/25]`.
- `uefa-nations-league` returns only `[2026/27, 2024/25, 2022/23]`.
- `uefa-euro` returns only `[2027/28, 2023/24]`.
- `afc-asian-cup` returns only `[2026/27, 2022/23]`.
- `caf-afcon` and `fifa-u20-world-cup` return only `[2026/27, 2024/25, 2022/23]`.
- `fifa-arab-cup` returns only `[2025/26]`; `aff-championship` returns `[2027/28, 2025/26, 2023/24]`.
- `wcq-uefa` returns `[2027/28, 2025/26, 2024/25, 2023/24]` (excludes off-years `2022/23` and `2026/27`).
- `u20q-uefa` returns `[2027/28, 2025/26, 2023/24, 2022/23]` (includes inaugural `2022/23`, excludes `2024/25`, `2026/27`).
- In a 1-season `2022/23` game, `fifa-world-cup` and `fifa-club-world-cup` return `[]`.

In `src/features/competitions/CompetitionPage.test.tsx`:
- Opening `fifa-world-cup` in a `2022/23`–`2026/27` world (current season `2026/27`) only lists `2025/26` in `<SeasonSelector>` and auto-selects `2025/26` instead of empty `2026/27`.
- Opening `fifa-world-cup` in a brand-new `2022/23` world omits `<SeasonSelector>` and renders cleanly.
- Nations League page displays Continental Cup qualification status/badges and has the Pathway tab.

In `src/features/competitions/QualificationPathwayPanel.test.tsx`:
- Continental Cup pathway (e.g., UEFA Euro, AFC Asian Cup, CAF AFCON) links to that confederation's **Nations League** (not WCQ).
- WCQ pathway no longer renders the "Continental Qualification" card and uses `isCompressedWcqCycle(game, targetYear)` instead of hardcoded `targetYear <= 2026`.
- Nations League pathway shows how teams qualify for the confederation's Continental Cup.
- U-20 Qualifier pathway in inaugural `2022/23` describes direct qualification for the 48-team FIFA U-20 World Cup 2023.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/features/competitions/competitionSeasons.test.ts src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `competitionSeasons.ts` and update `CompetitionPage.tsx` & `QualificationPathwayPanel.tsx`**

- Create `src/features/competitions/competitionSeasons.ts` implementing `getCompetitionSeasons(game, competition)` per Spec §5.5.
- Update `src/features/competitions/CompetitionPage.tsx`:
  - Compute `availableSeasons = getCompetitionSeasons(game, competition)`.
  - Resolve `season`: requested `?season=` (if in `availableSeasons` or explicitly in `game.seasons` for deep links), else `current` if in `availableSeasons`, else `availableSeasons[0] ?? current`.
  - Render `<SeasonSelector seasons={availableSeasons} ... />` only when `availableSeasons.length > 0`.
  - Update Nations League empty-state text to `(2022–23, 2024–25, …)`.
  - On Nations League tables, show Continental Cup qualification indicator via `getNationsLeagueContinentalQualifiedSet` alongside promotion/relegation zones.
  - On WCQ tables, omit continental qualification badges (WCQ is now pure World Cup qualification).
- Update `src/features/competitions/QualificationPathwayPanel.tsx`:
  - Add all 6 `NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION` IDs to `hasQualificationPathway`.
  - Replace `targetYear <= 2026` with `isCompressedWcqCycle(game, targetYear)`.
  - Remove the Continental Qualification card from the WCQ view.
  - Update the Continental Cup view to show **Nations League** (`Step 1 · Qualifier`) linking to `NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[contConf]`.
  - Add a Nations League pathway view explaining League A–D qualification into the confederation's Continental Cup (with link to the Continental Cup).
  - Update U-20 Qualifier / U-20 World Cup pathway views to handle `isInauguralU20WcQualifierSeason(game, season)` cleanly.

- [ ] **Step 4: Run UI tests to verify they pass**

Run: `npx vitest run src/features/competitions/`
Expected: PASS.

- [ ] **Step 5: Commit Task 5**

```powershell
git add src/features/competitions/competitionSeasons.ts src/features/competitions/competitionSeasons.test.ts src/features/competitions/CompetitionPage.tsx src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.tsx src/features/competitions/QualificationPathwayPanel.test.tsx src/features/competitions/TournamentDrawPanel.tsx
git commit -m "feat(ui): filter periodic competition seasons and link Nations League continental pathways"
```

---

### Task 6: Multi-Season Integration Verification, Golden Snapshot Update & Final Check

**Files:**
- Modify: `src/sim/international/integration.test.ts`
- Modify: `src/test/simulationGolden.test.ts` (update golden snapshot hash after verifying output)
- Update any remaining tests asserting hardcoded `2025/26` on fresh worlds.

- [ ] **Step 1: Add/verify multi-season integration test starting from `2022/23`**

In `src/sim/international/integration.test.ts`, add/update an end-to-end test verifying a world starting at `2022/23`:
- `2022/23`: Nations League runs across all 6 confederations and locks `continentalQualifiersByEdition['AFC:2022']`, `['CAF:2022']`, `['CONCACAF:2022']`, `['UEFA:2022']`, `['CONMEBOL:2022']`, `['OFC:2022']` before Week 25; inaugural U-20 qualifiers lock all 6 confederations for 48-team FIFA U-20 World Cup 2023; Summer 2023 runs AFC Asian Cup (24), AFCON (24), Gold Cup (16), and FIFA U-20 World Cup (48) with those qualified teams; WCQ 2026 stays idle in `2022/23`.
- `2023/24`: WCQ 2026 opens in full 3-season non-compressed mode (`isCompressedWcqCycle === false`); standard U-20 qualifiers run for Summer 2024 continental U-20 cups; Summer 2024 runs UEFA Euro (24), Copa América (10), OFC Cup (8) using `2022/23` Nations League qualifiers.

- [ ] **Step 2: Run full test suite to identify any other tests tied to `2025/26` or golden hash**

Run: `npm test`
Expected: All logic tests pass; only `simulationGolden.test.ts` (and any test hardcoding `season:2025-26` from `createNewGame`) needs intentional update.

- [ ] **Step 3: Update golden snapshot & remaining start-year test expectations**

Update `src/test/simulationGolden.test.ts` with the newly verified deterministic `2022/23` golden hash (plus any start-year assertion in tests calling `createNewGame`).

- [ ] **Step 4: Run complete verification suite (`tsc`, `build`, `npm test`, `git status`)**

Run:
- `npx tsc --noEmit`
- `npm run build`
- `npm test`
Expected: Zero TypeScript errors, clean production build, 100% passing test suite on `master`.

- [ ] **Step 5: Commit Task 6 and confirm clean branch `master`**

```powershell
git add src/sim/international/integration.test.ts src/test/simulationGolden.test.ts
git commit -m "test(sim): verify 2022/23 multi-season flow and update golden snapshot"
git status
```
