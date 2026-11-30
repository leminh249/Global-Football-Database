# U-20 Qualifiers, 48-Team FIFA U-20 World Cup, Senior Call-Ups & Player Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add continental U-20 qualification across all 6 confederations (with OFC weakest-team preliminary), upgrade FIFA U-20 World Cup to 48 teams (random 1–4 hosts, no intercontinental play-offs), let senior national coaches call up U-20 players based on form and OVR without idle-team blocking, and fully sync U-20 stats and honors to the Player UI and worker deltas.

**Architecture:** Six dedicated `international_u20` qualifier competitions (`format: 'u20_qualifier'`) run during even-summer regular-season international breaks (`weeks 4, 8, 14, 25`), feeding expanded continental U-20 finals (UEFA 16, CAF 16, AFC 16, CONCACAF 12, CONMEBOL 8, OFC 8), which in turn award all 48 berths (UEFA 11, CAF 10, AFC 9, CONCACAF 8, CONMEBOL 7, OFC 3) to the odd-summer 48-team FIFA U-20 World Cup (`format: 'world_cup_48'`, 12 groups of 4, Round of 32 to Final in 8 off-season weeks). Senior call-up scoring integrates coach youth preference gated strictly on current OVR and form, while `u20Assists` and combined totals flow end-to-end from `applyMatchResult` through `delta.ts` and `queries.ts` into `PlayerPage` and `PlayersPage`.

**Tech Stack:** TypeScript, React 19, Zod v4, Vitest, Vite, Tailwind CSS.

**Spec:** [2026-11-30-u20-qualifiers-48-wc-and-player-sync-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-11-30-u20-qualifiers-48-wc-and-player-sync-design.md)

## Global Constraints

- Calendar invariants: `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]` and `OFFSEASON_WEEKS = 8` must remain unchanged.
- All random draws, host picks, and fixtures must use deterministic `createRng(...)` seeds.
- Backward compatibility: `Player.u20Assists` and `InternationalCycleState.u20ContinentalQualifiers` must be optional in TypeScript and Zod (`src/domain/schema.ts`); loading a pre-update save mid-season past Week 4 must skip initializing U-20 qualifiers for the underway season and never corrupt already-scheduled tournaments.
- FIFA U-20 World Cup has **no intercontinental play-offs**, exact slot quotas `{ UEFA: 11, CAF: 10, AFC: 9, CONCACAF: 8, CONMEBOL: 7, OFC: 3 }` (= 48), and **1–4 random active hosts** (capped by the host confederation's quota).
- Senior national coach call-ups for U-20 players must be based on **current form and OVR** (never raw `potential`), and idle senior teams in summer off-season must not block U-20 players from U-20 tournaments.
- Final verified commits land on branch `master`.

## Review Focus

- **Random OFC host count cap:** Picking random 1–4 hosts when OFC is selected must never pick 4 hosts (OFC quota is 3), and must still yield exactly 48 total participants. (Pinned in Task 3 tests.)
- **Pre-update save loaded mid-season past Week 4:** Calling `ensureInternationalState` on an even-summer save at Week 10 must register the 6 `u20q-*` competitions without scheduling unplayable past-week fixtures, and summer finals must still run via FIFA-rank fallback. (Pinned in Task 2 tests.)
- **48-team Round of 32 bracket group-separation & half-separation:** Across arbitrary 8-of-12 advancing third-place combinations, `build48TeamBracket` must produce 16 unique ties covering all 32 teams with zero same-group R32 matchups and same-group 1st/2nd on opposite halves. (Pinned in Task 3 tests.)
- **U-20 qualifier exclusion from Coach Reviews & Team of Tournament:** Completing `u20q-*` qualifiers must never trigger false coach sackings in `reviewNationalCoachesInWindow` or generate qualifier XIs in `computeTeamOfTournament`. (Pinned in Task 2 tests.)
- **Cap-tied U-20 dual-national & worker delta sync:** A U-20 player cap-tied to Country A at senior level cannot play U-20 for Country B, and `u20Assists` must survive `captureStateCheckpoint → buildSimulationDelta → applySimulationDelta`. (Pinned in Tasks 4 & 5 tests.)

---

## File Structure

- **Domain & Schema:** `src/domain/types.ts`, `src/domain/schema.ts`
- **Competition Catalog:** `src/sim/international/competitions.ts`, `src/sim/international/index.ts`
- **U-20 Qualifiers (new):** `src/sim/international/u20Qualifiers.ts`, `src/sim/international/u20Qualifiers.test.ts`
- **48-Team Bracket, Draw & Participants:** `src/sim/international/knockoutBracket.ts`, `src/sim/international/tournaments.ts`, `src/sim/international/participants.ts`
- **Squads & Season Hooks:** `src/sim/international/squads.ts`, `src/sim/season/advance.ts`, `src/sim/season/offseason.ts`, `src/sim/season/teamOfTournament.ts`, `src/sim/international/coachReview.ts`
- **Match Apply, Delta & Queries:** `src/sim/season/apply.ts`, `src/sim/delta.ts`, `src/features/queries.ts`
- **Player & Competition UI:** `src/features/players/PlayerPage.tsx`, `src/features/players/PlayersPage.tsx`, `src/features/competitions/CompetitionPage.tsx`, `src/features/competitions/QualificationPathwayPanel.tsx`, `src/features/competitions/KnockoutBracket.tsx`

---

### Task 1: Domain Types, Schema & Competition Catalog

**Files:**
- Modify: `src/domain/types.ts:37-50,225-236,341-368`
- Modify: `src/domain/schema.ts:41-55,228-238,595-610`
- Modify: `src/sim/international/competitions.ts:56-160,474-616`
- Modify: `src/sim/international/index.ts:15-24,134-142`
- Test: `src/sim/international/competitions.test.ts`

**Interfaces:**
- Produces in `src/domain/types.ts`:
  - `CompetitionFormat` includes `'world_cup_48' | 'u20_qualifier'`
  - `Player.u20Assists?: number`
  - `InternationalCycleState.u20ContinentalQualifiers?: Record<string, NationalTeamId[]>`
- Produces in `src/sim/international/competitions.ts`:
  - `U20_WORLD_CUP_SLOTS: Record<Confederation, number>` (`{ UEFA: 11, CAF: 10, AFC: 9, CONCACAF: 8, CONMEBOL: 7, OFC: 3 }`)
  - `U20Q_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId>`
  - `U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId>`
  - `DRAWN_TOURNAMENT_IDS` includes `'competition:fifa-u20-world-cup'`
  - Updated `getSummerTournamentsForYear`: `fifa-u20-world-cup` `targetTeams: 48`, `uefa-u19-championship` `targetTeams: 16`, `caf-u20-afcon` `targetTeams: 16`, `conmebol-u20-championship` `targetTeams: 8`, `groupSize: 4`

- [ ] **Step 1: Write failing tests in `src/sim/international/competitions.test.ts`**

Add assertions checking:
- `U20_WORLD_CUP_SLOTS` equals `{ UEFA: 11, CAF: 10, AFC: 9, CONCACAF: 8, CONMEBOL: 7, OFC: 3 }` and sums to `48`.
- All 6 `U20Q_COMPETITION_BY_CONFEDERATION` entries exist in `INTERNATIONAL_COMPETITIONS` with `type: 'international_u20'` and `format: 'u20_qualifier'`.
- `fifa-u20-world-cup` has `teamCount: 48`, `format: 'world_cup_48'`, and `isDrawnTournament('competition:fifa-u20-world-cup') === true`.
- Even-year `getSummerTournamentsForYear(2026)` has `uefa-u19-championship` (`targetTeams: 16`), `caf-u20-afcon` (`targetTeams: 16`), `afc-u20-asian-cup` (`targetTeams: 16`), `concacaf-u20-championship` (`targetTeams: 12`), `conmebol-u20-championship` (`targetTeams: 8`, `groupSize: 4`), `ofc-u19-championship` (`targetTeams: 8`).
- `gameStateSchema` accepts `player.u20Assists`, `internationalCycle.u20ContinentalQualifiers`, and the new formats `'world_cup_48'` and `'u20_qualifier'`, while still accepting legacy saves without them.
- `registerInternationalCompetitions` upgrades metadata (`teamCount`/`format`) on an existing pre-update save when no current-season fixtures exist for that competition, and leaves metadata untouched if current-season fixtures already exist.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/sim/international/competitions.test.ts`
Expected: FAIL on missing `U20Q_COMPETITION_BY_CONFEDERATION`, old slot counts (24), and `isDrawnTournament` returning false for U-20 WC.

- [ ] **Step 3: Implement domain types, Zod schema, and competition catalog updates**

- Update `src/domain/types.ts` and `src/domain/schema.ts` with `'world_cup_48'`, `'u20_qualifier'`, `u20Assists?: number`, and `u20ContinentalQualifiers?: Record<string, NationalTeamId[]>`.
- Update `src/sim/international/competitions.ts` with `U20Q_COMPETITION_BY_CONFEDERATION`, `U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION`, updated `U20_WORLD_CUP_SLOTS`, 6 new `u20q-*` competitions, expanded UEFA/CAF/CONMEBOL/U-20 WC entries, updated `getSummerTournamentsForYear`, and include `'competition:fifa-u20-world-cup'` in `DRAWN_TOURNAMENT_IDS`.
- Update `registerInternationalCompetitions(state)` in `src/sim/international/index.ts` to register missing competitions and safely upgrade `teamCount`/`format` on existing saves when the current season has no fixtures for that competition. Re-export `U20Q_COMPETITION_BY_CONFEDERATION`, `U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION`, and `U20_WORLD_CUP_SLOTS`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/competitions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/domain/types.ts src/domain/schema.ts src/sim/international/competitions.ts src/sim/international/index.ts src/sim/international/competitions.test.ts; git commit -m "feat(u20): add 6 U-20 qualifier competitions and 48-team U-20 WC catalog"`

---

### Task 2: U-20 Continental Qualifiers Engine & Lifecycle Integration

**Files:**
- Create: `src/sim/international/u20Qualifiers.ts`
- Create: `src/sim/international/u20Qualifiers.test.ts`
- Modify: `src/sim/international/index.ts:25-42,100-142`
- Modify: `src/sim/season/advance.ts:350-415`
- Modify: `src/sim/season/offseason.ts:454-465`
- Modify: `src/sim/season/teamOfTournament.ts:24,76-82`
- Modify: `src/sim/international/coachReview.ts:28-36,51-56`
- Test: `src/sim/international/u20Qualifiers.test.ts`, `src/sim/international/coachReview.test.ts`, `src/sim/season/teamOfTournament.test.ts`

**Interfaces:**
- Consumes from Task 1: `U20Q_COMPETITION_BY_CONFEDERATION`, `U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION`, `getSummerTournamentsForYear`, `pickHostCount`, `InternationalCycleState.u20ContinentalQualifiers`.
- Produces in `src/sim/international/u20Qualifiers.ts`:
  - `selectContinentalU20Hosts(state: GameState, conf: Confederation, activeConfU20: readonly NationalTeam[], targetTeams: number, rng: Rng): NationalTeamId[]`
  - `initializeU20QualifiersForSeason(state: GameState, season: Season, rng: Rng): void`
  - `advanceU20Qualifiers(state: GameState, season: Season, completedWeek: number): void`
  - `getU20QualifierQualifiedTeams(state: GameState, season: Season, conf: Confederation): NationalTeamId[]`
  - `isU20QualifierCompetition(competitionId: CompetitionId): boolean`
  - `getU20QualifierTargetSlots(state: GameState, season: Season, conf: Confederation): number`

- [ ] **Step 1: Write failing tests in `src/sim/international/u20Qualifiers.test.ts`, `coachReview.test.ts`, and `teamOfTournament.test.ts`**

Tests must pin:
- Only runs on even-summer seasons (`(season.year + 1) % 2 === 0`); does nothing on odd-summer seasons.
- Pre-selects 1–4 random host nations per continental U-20 finals from ALL active confederation U-20 teams (not restricted to top-6).
- UEFA / AFC / CAF / CONCACAF / CONMEBOL non-host teams split into seeded groups of 4–6 playing single round-robin across `INTERNATIONAL_BREAK_WEEKS` (`4, 8, 14, 25`), completing by Week 14/25 and recording exactly `targetTeams` qualified teams (`hosts + top non-hosts`) in `internationalCycle.u20ContinentalQualifiers[`${conf}:${evenSummerYear}`]`.
- **OFC weakest-team preliminary:**
  - With 9 active OFC U-20 teams (target 8, `excess = 1`): ONLY the **2 weakest non-host teams** play a 2-legged `stage: 'playoff'` tie in Week 4 (leg 1 MD1, leg 2 MD2); top non-hosts + hosts receive byes; tie winner takes the 8th spot.
  - With 11 active OFC U-20 teams (target 8, `excess = 3`): ONLY the **4 weakest non-host teams** play a single round-robin preliminary group for the 8th spot; top non-hosts + hosts receive byes.
  - With ≤ 8 active OFC U-20 teams (`excess <= 0`): zero elimination fixtures; all active OFC teams recorded directly in `u20ContinentalQualifiers`.
- **Mid-season pre-update save guard (Review Focus):** Calling `ensureInternationalState` on an even-summer season at `currentWeek: 10` does NOT create any `u20q-*` fixtures.
- **Coach review & TOT exclusion (Review Focus):** `reviewNationalCoachesInWindow` and `computeTeamOfTournament` ignore competitions with `format === 'u20_qualifier'`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/sim/international/u20Qualifiers.test.ts src/sim/international/coachReview.test.ts src/sim/season/teamOfTournament.test.ts`
Expected: FAIL (`u20Qualifiers.ts` not found).

- [ ] **Step 3: Implement `src/sim/international/u20Qualifiers.ts` and hook into season lifecycle, `teamOfTournament.ts`, and `coachReview.ts`**

- Implement `selectContinentalU20Hosts`, `initializeU20QualifiersForSeason` (with `season.phase === 'regular' && season.currentWeek <= 4` guard when no fixtures exist yet), `advanceU20Qualifiers`, `getU20QualifierQualifiedTeams`, `isU20QualifierCompetition`, `getU20QualifierTargetSlots`.
- In `src/sim/international/index.ts`: call `initializeU20QualifiersForSeason` in `ensureInternationalState` (both on bootstrap and safely on loaded saves when `currentWeek <= 4` and no `u20q-*` fixtures exist) and re-export the public helpers.
- In `src/sim/season/advance.ts`: call `advanceU20Qualifiers(state, season, week)` after international break week fixtures finish.
- In `src/sim/season/offseason.ts`: call `initializeU20QualifiersForSeason(state, nextSeason, createRng(`${state.seed}:${nextSeasonId}:u20q`))` inside `startNextSeason`.
- In `src/sim/season/teamOfTournament.ts` and `src/sim/international/coachReview.ts`: skip competitions where `competition.format === 'u20_qualifier'`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/u20Qualifiers.test.ts src/sim/international/coachReview.test.ts src/sim/season/teamOfTournament.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/sim/international/u20Qualifiers.ts src/sim/international/u20Qualifiers.test.ts src/sim/international/index.ts src/sim/season/advance.ts src/sim/season/offseason.ts src/sim/season/teamOfTournament.ts src/sim/season/teamOfTournament.test.ts src/sim/international/coachReview.ts src/sim/international/coachReview.test.ts; git commit -m "feat(u20): implement 6-confederation U-20 qualifiers with OFC weakest-team preliminary"`

---

### Task 3: 48-Team FIFA U-20 World Cup Draw, Round of 32 Bracket & Continental Qualification Feed

**Files:**
- Modify: `src/sim/international/knockoutBracket.ts:1-215`
- Modify: `src/sim/international/tournaments.ts:53-166,213-248,397-542,617-790,974-1175`
- Modify: `src/sim/international/participants.ts:1-46`
- Test: `src/sim/international/knockoutBracket.test.ts`, `src/sim/international/tournaments.test.ts`, `src/sim/international/participants.test.ts`

**Interfaces:**
- Consumes from Tasks 1–2: `U20_WORLD_CUP_SLOTS`, `isDrawnTournament`, `u20ContinentalQualifiers`, `selectContinentalU20Hosts`.
- Produces:
  - `build48TeamBracket(sortedGroups: readonly Standing[][], qualifiedThirds: readonly QualifiedThird[]): Array<[NationalTeamId, NationalTeamId]>` in `knockoutBracket.ts`
  - Updated `resolveU20WorldCupParticipants` (target 48, random 1–4 hosts capped at confederation quota, no intercontinental play-offs) and `drawWorldCup48Groups` (12 groups A–L, Pots 1–4 of 12, max 1 team/confederation/group) in `tournaments.ts`.

- [ ] **Step 1: Write failing tests in `knockoutBracket.test.ts`, `tournaments.test.ts`, and `participants.test.ts`**

Tests must pin:
- `build48TeamBracket` (Review Focus): tested across multiple 8-of-12 third-place combinations — always produces exactly 16 ties (32 unique teams), zero same-group pairings in Round of 32, and every group's 1st and 2nd place team sit on opposite halves (ties 0–7 vs ties 8–15).
- `selectU20WorldCupHosts` & `resolveU20WorldCupParticipants` (Review Focus):
  - Picks 1–4 random active U-20 nations (including nations NOT in `HOST_CAPABLE_COUNTRY_IDS` and outside top-6 FIFA rank across seeds).
  - When OFC hosts, host count never exceeds 3 (`U20_WORLD_CUP_SLOTS.OFC === 3`).
  - Total participants = 48 with exact confederation counts `{ UEFA: 11, CAF: 10, AFC: 9, CONCACAF: 8, CONMEBOL: 7, OFC: 3 }` (hosts counted inside their confederation's quota, zero intercontinental play-offs).
- `drawWorldCup48Groups`: produces 12 groups (`A`–`L`) of 4 teams, 4 pots of 12, places all 1–4 hosts into separate Pot 1 groups, and enforces max 1 team per confederation per group.
- Full 8-week off-season simulation of 48-team FIFA U-20 World Cup progresses `group_stage` (weeks 1–3) → `round_of_32` (week 4) → `round_of_16` (week 5) → `quarter_final` (week 6) → `semi_final` (week 7) → `final` + `third_place` (week 8) → `complete`, recording winner/runner-up/3rd-place honors.
- Continental U-20 finals use `u20ContinentalQualifiers` when present, and on completion populate `u20Qualifiers[`${conf}:${summerYear + 1}`]` with all finalists ordered by finish (1st, 2nd, 3rd, 4th, QF losers by group record, remaining group finishers).
- `revealSummerTournamentDraws` reveals the 48-team U-20 World Cup draw (hosts, pots, 12 groups) and `revalidateDraw` replaces inactive U-20 teams from the `'u20'` pool (not `'senior'`).
- `getTournamentTeamIds` returns up to 48 teams for `competition:fifa-u20-world-cup` and reads `u20ContinentalQualifiers` for `u20_continental`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/sim/international/knockoutBracket.test.ts src/sim/international/tournaments.test.ts src/sim/international/participants.test.ts`
Expected: FAIL (`build48TeamBracket` not defined, U-20 WC still 24 teams / 6 groups).

- [ ] **Step 3: Implement `build48TeamBracket`, 48-team draw/hosts/progression, and participant previews**

- In `src/sim/international/knockoutBracket.ts`: implement `build48TeamBracket(sortedGroups, qualifiedThirds)` placing 1st and 2nd from each of the 12 groups on opposite halves and using backtracking to pair the 8 advancing 3rd-place teams against 8 designated group winners (4 per half) with no same-group matchups.
- In `src/sim/international/tournaments.ts`:
  - Update `selectU20WorldCupHosts` to pick a random active confederation (avoiding immediate repeat when possible) and `Math.min(pickHostCount(rng), U20_WORLD_CUP_SLOTS[conf], confActive.length)` random active U-20 nations from that entire confederation.
  - Update `resolveU20WorldCupParticipants` target cascade to start at `48` (`48 → 32 → 24 → 16 → 12 → 8 → 4`).
  - Update `selectParticipantsWithoutHosts` for `u20_continental` to read `state.internationalCycle?.u20ContinentalQualifiers?.[`${spec.confederation}:${summerYear}`]` first (with FIFA-rank fallback), and `getSummerTournamentHostIds` for `u20_continental` to use `selectContinentalU20Hosts` (random 1–4 hosts).
  - Add `drawWorldCup48Groups` (12 groups A–L, 4 pots of 12, hosts in Pot 1, backtracking max-1-per-confederation per group, `randomizeNonPot1Slots`) and wire it into `buildGroups` when `isU20WorldCup && teams.length === 48`.
  - Update `revealSummerTournamentDraws` to handle `spec.kind === 'u20_world_cup'` via `resolveU20WorldCupParticipants` and update `revalidateDraw` to accept `tier: NationalTeamTier`.
  - Update `advanceSummerTournamentStages`: handle `numGroups === 12` (`getBestRankedTierRows(standings, 2, 8)` → `build48TeamBracket` → `round_of_32`), add `if (currentStage === 'round_of_32')` → `round_of_16`, and rank all `u20_continental` finalists (including QF losers by group record + remaining teams by `rankTeamsByGroupTier`) into `u20Qualifiers`.
- In `src/sim/international/participants.ts`: update `getTournamentTeamIds` for `u20_continental` (checking `u20ContinentalQualifiers`) and 48-team `u20_world_cup`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/knockoutBracket.test.ts src/sim/international/tournaments.test.ts src/sim/international/participants.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/sim/international/knockoutBracket.ts src/sim/international/knockoutBracket.test.ts src/sim/international/tournaments.ts src/sim/international/tournaments.test.ts src/sim/international/participants.ts src/sim/international/participants.test.ts; git commit -m "feat(u20): upgrade FIFA U-20 World Cup to 48 teams with R32 bracket and random 1-4 hosts"`

---

### Task 4: Senior NT Call-Ups for U-20 Players (Form & OVR) & Scoped Summer Blocking

**Files:**
- Modify: `src/sim/international/squads.ts:51-195,252-310`
- Modify: `src/sim/season/advance.ts:355-365`
- Modify: `src/sim/season/offseason.ts:156-165`
- Test: `src/sim/international/squads.test.ts`

**Interfaces:**
- Produces in `src/sim/international/squads.ts`:
  - `CallUpScoreContext = { tier?: NationalTeamTier; coachYouth?: number; onDate?: string }`
  - `computeCallUpScore(player: Player, context?: CallUpScoreContext): number`
  - `selectNationalSquad(eligible: readonly Player[], targetSize: number, excludeIds?: ReadonlySet<PlayerId>, context?: CallUpScoreContext): PlayerId[]`
  - `refreshNationalTeamSquads(state: GameState, onDate: string, targetSizeByTeam?: Record<NationalTeamId, number>, u20EditionYear?: number, seniorBlockingTeamIds?: ReadonlySet<NationalTeamId>): void`

- [ ] **Step 1: Write failing tests in `src/sim/international/squads.test.ts`**

Tests must pin:
- An in-form, high-OVR U-20 player is called up by a senior NT head coach (and a youth-trusting coach with high `attributes.youth` favors an in-form U-20 player over an out-of-form veteran of comparable OVR, whereas a low-OVR high-potential U-20 player is NOT called up over better-OVR/better-form players).
- **Cap-tying guard (Review Focus):** A U-20 dual-national already cap-tied to Country A (`capTiedCountryId === 'country:a'`) is eligible for Country A U-20 and NOT eligible for Country B U-20.
- **Scoped summer blocking:** Passing `seniorBlockingTeamIds` containing only active summer senior teams lets U-20 players from idle senior teams (not in `seniorBlockingTeamIds`) be selected for their U-20 squad during summer tournaments, while U-20 players called up by an active senior tournament team are excluded from U-20 (no double-booking).
- Without `seniorBlockingTeamIds` (regular-season breaks), all active senior teams block U-20 selection as before.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/sim/international/squads.test.ts`
Expected: FAIL on new parameters / cap-tying / summer scoping assertions.

- [ ] **Step 3: Implement form/OVR coach call-up scoring, cap-tying guard, cohort alignment & scoped summer blocking**

- In `src/sim/international/squads.ts`:
  - Enforce `player.capTiedCountryId` in `isPlayerEligibleForNationalTeam` and `buildEligiblePlayerBuckets` for `tier === 'u20'`.
  - Extend `computeCallUpScore(player, context?)`: base score `ovr * 0.55 + formScore * 0.25 + fitnessScore * 0.2 - fatiguePenalty`, plus when `context?.tier === 'senior'` and `context.onDate` puts age ≤ 20, apply a modest OVR-and-form-gated coach `youth` adjustment (high `coachYouth >= 60` + `form >= 6.5` gives up to `+3` scaled by `ovr / 80`; low `coachYouth < 45` + `form < 7.0` gives down to `-2`; never uses `attributes.potential`).
  - Pass senior team's head coach's `attributes.youth` into `selectNationalSquad` in `refreshNationalTeamSquads`.
  - Support optional `seniorBlockingTeamIds?: ReadonlySet<NationalTeamId>`: when provided, only players from senior teams in `seniorBlockingTeamIds` are added to `claimedU20`.
- In `src/sim/season/advance.ts`: compute `u20EditionYear = (season.year + 1) % 2 === 0 ? season.year + 2 : season.year + 1` and pass it to `refreshNationalTeamSquads(state, breakDate, undefined, u20EditionYear)`.
- In `src/sim/season/offseason.ts`: before `refreshNationalTeamSquads`, compute the set of senior teams participating in this summer's tournaments (`world_cup`, `continental`, `regional`) via `getTournamentTeamIds` / `getSummerTournamentsForYear(summerYear)` and pass it as `seniorBlockingTeamIds`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/squads.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/sim/international/squads.ts src/sim/international/squads.test.ts src/sim/season/advance.ts src/sim/season/offseason.ts; git commit -m "feat(u20): add form/OVR coach call-up selection and scoped summer U-20 availability"`

---

### Task 5: U-20 Assists Recording, Delta Sync & International Queries

**Files:**
- Modify: `src/sim/season/apply.ts:104-122`
- Modify: `src/sim/delta.ts:34-50`
- Modify: `src/features/queries.ts:1026-1044`
- Test: `src/sim/delta.test.ts`, `src/features/queries.test.ts`, `src/sim/match/internationalMatch.test.ts`

**Interfaces:**
- Consumes from Task 1: `Player.u20Assists`.
- Produces in `src/features/queries.ts`:
  - `getPlayerInternationalTotals(state: GameState, playerId: PlayerId)` returns `{ internationalCaps, internationalGoals, internationalAssists, u20Caps, u20Goals, u20Assists, totalCaps, totalGoals, totalAssists }`.

- [ ] **Step 1: Write failing tests in `src/sim/delta.test.ts`, `src/features/queries.test.ts`, and `src/sim/match/internationalMatch.test.ts`**

Tests must pin:
- `applyMatchResult` on a U-20 match increments `u20Caps`, `u20Goals`, and `u20Assists` without setting `capTiedCountryId`.
- **Delta sync (Review Focus):** `captureStateCheckpoint → buildSimulationDelta → applySimulationDelta` propagates `u20Assists` updates cleanly to the base state.
- `getPlayerInternationalTotals` aggregates `u20Caps`, `u20Goals`, `u20Assists` across U-20 qualifiers, continental U-20 finals, and FIFA U-20 World Cup matches, preserves higher legacy counter values, and returns exact `totalCaps`, `totalGoals`, `totalAssists` (`senior + u20`).
- `getPlayerNationalHonors` includes U-20 honors (e.g., FIFA U-20 World Cup winner, AFC U-20 Asian Cup runner-up) for players who appeared in the tournament.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/sim/delta.test.ts src/features/queries.test.ts src/sim/match/internationalMatch.test.ts`
Expected: FAIL (`u20Assists` missing / undefined).

- [ ] **Step 3: Implement `u20Assists` recording, delta sync, and query totals**

- In `src/sim/season/apply.ts`: add `p.u20Assists = (p.u20Assists ?? 0) + (assistsByPlayer.get(pid) ?? 0);` inside the `if (isU20)` branch.
- In `src/sim/delta.ts`: add `'u20Assists'` to `INTERNATIONAL_PLAYER_FIELDS` and `u20Assists: player.u20Assists` to `internationalFields()`.
- In `src/features/queries.ts`: extend `getPlayerInternationalTotals` to accumulate `u20Assists` from `row.assists` when `row.tier === 'u20'`, reconcile against `player?.u20Assists ?? 0`, and compute `totalCaps`, `totalGoals`, `totalAssists`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/delta.test.ts src/features/queries.test.ts src/sim/match/internationalMatch.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/sim/season/apply.ts src/sim/delta.ts src/sim/delta.test.ts src/features/queries.ts src/features/queries.test.ts src/sim/match/internationalMatch.test.ts; git commit -m "feat(u20): record and delta-sync u20Assists and combined international totals"`

---

### Task 6: Player Profile & Players Directory UI Sync

**Files:**
- Modify: `src/features/players/PlayerPage.tsx:114-214`
- Modify: `src/features/players/PlayersPage.tsx:397-428`
- Test: `src/features/players/PlayerPage.test.tsx`, `src/features/players/PlayersPage.test.tsx`

**Interfaces:**
- Consumes from Task 5: `getPlayerInternationalTotals` (`u20Assists`, `totalCaps`, `totalGoals`, `totalAssists`), `getPlayerNationalHonors`, `getPlayerInternationalHistory`, `getPlayerNationalTeamIds`.

- [ ] **Step 1: Write failing UI tests in `src/features/players/PlayerPage.test.tsx` and `src/features/players/PlayersPage.test.tsx`**

Tests must pin:
- On `PlayerPage`:
  - Renders `U20 Assists` alongside `U20 Caps`, `U20 Goals`, `U20 avg rating`, plus Senior stats and combined `Total` international summary (caps, goals, assists) when a player has international appearances.
  - Renders a clickable U-20 national team link (`/national-teams/nt:u20:...`) when the player has U-20 appearances, U-20 honors, or active U-20 squad membership.
  - Displays U-20 tournament honors (with U-20 team link) alongside Senior honors, and year-by-year U-20 appearances (qualifiers + finals) in `International history`.
- On `PlayersPage`:
  - When a player has BOTH senior caps (`10`, `3` goals) and U-20 caps (`6`, `2` goals), the `Intl` column displays BOTH senior and U-20 numbers instead of hiding U-20.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/features/players/PlayerPage.test.tsx src/features/players/PlayersPage.test.tsx`
Expected: FAIL on missing `U20 Assists`, combined totals, U-20 link, and hidden U-20 stats in `PlayersPage`.

- [ ] **Step 3: Update `PlayerPage.tsx` and `PlayersPage.tsx`**

- In `src/features/players/PlayerPage.tsx` (`PlayerInternationalStatsCard`):
  - Show Senior NT link and (when player has U-20 caps/honors/squad membership) U-20 NT link (`/national-teams/nt:u20:...`) side-by-side at top of the card.
  - Display Senior stats (`Senior Caps`, `Goals`, `Assists`, `Senior avg rating`), U-20 stats (`U20 Caps`, `U20 Goals`, `U20 Assists`, `U20 avg rating`), and a compact combined summary bar (`Total: X caps · Y goals · Z assists`) when `totalCaps > 0`.
- In `src/features/players/PlayersPage.tsx`:
  - In the `Intl` column, render Senior stats and U-20 stats together when both are > 0 (e.g. `10 (3) · U20 6 (2)`), or whichever tier is > 0.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/players/PlayerPage.test.tsx src/features/players/PlayersPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/features/players/PlayerPage.tsx src/features/players/PlayerPage.test.tsx src/features/players/PlayersPage.tsx src/features/players/PlayersPage.test.tsx; git commit -m "feat(ui): sync U-20 caps, goals, assists, honors and combined totals on Player pages"`

---

### Task 7: Competition Page, Qualification Pathway & Bracket UI + Full Verification

**Files:**
- Modify: `src/features/competitions/CompetitionPage.tsx:78-112,228-235,382-435,541-600`
- Modify: `src/features/competitions/QualificationPathwayPanel.tsx:14-60,315-555`
- Modify: `src/features/competitions/KnockoutBracket.tsx:312-330`
- Test: `src/features/competitions/CompetitionPage.test.tsx`, `src/features/competitions/QualificationPathwayPanel.test.tsx`

**Interfaces:**
- Consumes from Tasks 1–3: `U20Q_COMPETITION_BY_CONFEDERATION`, `U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION`, `U20_WORLD_CUP_SLOTS`, `isU20QualifierCompetition`, `getU20QualifierTargetSlots`, `getSummerTournamentHostIds`.

- [ ] **Step 1: Write failing UI tests in `CompetitionPage.test.tsx` and `QualificationPathwayPanel.test.tsx`**

Tests must pin:
- `CompetitionPage` renders `competition:fifa-u20-world-cup` (`world_cup_48`) with 12 groups, a Best 3rd-placed table qualifying top **8** teams, accurate 48-team subtitle (`12 groups of 4 teams. Top 2 from each group plus 8 best third-placed teams advance to Round of 32.`), and Round of 32 knockout tab.
- `CompetitionPage` renders `u20q-*` competitions (`u20_qualifier`) with group standings and qualified status badges (and renders KnockoutBracket for OFC 2-legged play-off when OFC has 2 weakest teams playing off).
- `QualificationPathwayPanel` returns `hasQualificationPathway === true` and renders pathway views for `fifa-u20-world-cup` (48 teams, 6 confederations with 11/10/9/8/7/3 slots, no intercontinental play-offs), each continental U-20 finals, and each `u20q-*` qualifier.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.test.tsx`
Expected: FAIL on 48-team U-20 WC best-3rd count (still 4), missing U-20 pathway support, and missing `u20_qualifier` handling.

- [ ] **Step 3: Update `CompetitionPage.tsx`, `QualificationPathwayPanel.tsx`, and `KnockoutBracket.tsx`**

- In `CompetitionPage.tsx`:
  - Recognize `u20q-*` in `confederationLabel`.
  - Support 12-group best-third-place table (`world_cup_48` / `groupKeys.length === 12` → `getBestRankedTierRows(allStandings, 2, 8)`), update `fifa-u20-world-cup` subtitle copy, and handle `isU20Qualifier` (`competition.format === 'u20_qualifier'`) status badges + OFC playoff bracket display.
- In `QualificationPathwayPanel.tsx`:
  - Extend `hasQualificationPathway` and add U-20 pathway cards for `competition:fifa-u20-world-cup`, the 6 continental U-20 finals, and the 6 `u20q-*` qualifiers (explicitly noting no intercontinental play-offs and OFC weakest-team preliminary).
- In `KnockoutBracket.tsx`:
  - Treat `competition?.format === 'u20_qualifier'` as two-legged when legs exist (`!isSingleLegTournament` when `format === 'u20_qualifier'`).

- [ ] **Step 4: Run competition UI tests**

Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run full verification suite (typecheck, lint, all tests, production build)**

Run:
- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run build`
Expected: All exit 0 with zero errors or failing tests.

- [ ] **Step 6: Commit docs and Task 7 changes on `master`**

Run: `git add docs/superpowers/specs/2026-11-30-u20-qualifiers-48-wc-and-player-sync-design.md docs/superpowers/plans/2026-11-30-u20-qualifiers-48-wc-and-player-sync.md src/features/competitions/CompetitionPage.tsx src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.tsx src/features/competitions/QualificationPathwayPanel.test.tsx src/features/competitions/KnockoutBracket.tsx; git commit -m "feat(ui): add 48-team U-20 World Cup and U-20 qualifier pathways & bracket views"`
