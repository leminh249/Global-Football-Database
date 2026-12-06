# FIFA Arab Cup & Mid-Season Regional Tournaments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the 23-nation FIFA Arab Cup (qualifying play-offs, 16-team 4×4 group stage, single-leg knockouts with 3rd place, rotating qualified host, quadrennial mid-season schedule suppressing WAFF) and move all sub-confederation regional cups (`AFF`, `WAFF`, `SAFF`, `EAFF`, `CAFA`) to mid-season using disjoint alternate squads.

**Architecture:** Extend the existing international tournament engine in `src/sim/international/tournaments.ts` (Approach A) by splitting `getSummerTournamentsForYear` and `getMidseasonTournamentsForYear`, adding a `preliminary → group_stage` transition for FIFA Arab Cup, generalizing `buildRegionalAlternateSquadsForSeason` for all mid-season regional cups, and wiring initialization/advancement into `advanceWeek` (Weeks 17–24) without touching the transfer-only `midseason` phase.

**Tech Stack:** TypeScript, React, Vitest, Testing Library, existing deterministic RNG (`createRng`) and Zod game-state schema.

**Spec:** `docs/superpowers/specs/2026-12-06-fifa-arab-cup-design.md`

## Global Constraints

- **All 23 Arab Cup nations** already exist in `src/data/seed/countries.json`: 12 AFC (`bhr, irq, jor, kuw, lbn, oma, ple, qat, ksa, syr, uae, yem`) + 11 CAF (`alg, com, dji, egy, lby, mtn, mar, som, ssd, sdn, tun`). Do not modify `countries.json`.
- **Cadence & WAFF exclusion:** FIFA Arab Cup runs on `seasonYear % 4 === 1` (`2025, 2029, 2033, ...`). WAFF Championship runs on `seasonYear % 4 === 3` (`2027, 2031, ...`) and is omitted whenever FIFA Arab Cup runs. AFF, SAFF, EAFF, CAFA run on all odd seasons (`seasonYear % 2 === 1`). Major senior and U-20 tournaments stay in `getSummerTournamentsForYear`.
- **Calendar & phase safety:** Regular season finishes Week 17 → 4-step `'midseason'` transfer phase → Week 18. Arab Cup `preliminary` runs at Week 17 (draw revealed right after W17); Arab Cup finals run continuously Weeks 18–22 (W18 MD1/MD2, W19 MD3, W20 QF, W21 SF, W22 Final + 3rd place). Other regional cups run continuously starting Week 18 (finishing W20–W24, strictly before Week 25 international break).
- **Host quality & rotation:** Single Arab Cup host per edition; requires live `fifaRank <= 85`, `computeFootballDevelopmentScore >= (infra.hasClubs ? 42 : 24)`, and `>= 2` distinct stadiums with capacity `>= 15_000` when clubs exist; excludes the immediately preceding Arab Cup host when `>= 2` eligible candidates exist.
- **Alternate squads:** All mid-season `international_regional` cups use disjoint alternate squads (`season.regionalAlternateSquads`, excluding `nt.squadPlayerIds`) led by the assistant coach when available; club fixtures during Weeks 17–24 are unaffected.
- **Honors year:** Mid-season tournaments record honors and `completedTournaments` under `season.year` (e.g., `2025`, `2029`); summer tournaments keep `season.year + 1`.
- **Save compatibility:** No breaking changes to `gameStateSchema` / `parseGameStateFast`; `registerInternationalCompetitions` registers `competition:fifa-arab-cup` automatically on load.

## Review Focus

- **Deactivated/sanctioned Arab nations (`17 <= N < 23` or `N <= 16`):** When 1–6 Arab teams are inactive, `playoffCount = 2 * (N - 16)` and `autoCount = 32 - N` must still yield exactly 16 group-stage finalists; when `N <= 16`, skip `preliminary` and launch directly into `group_stage` at Week 18. *(Pinned in Task 2 tests.)*
- **Sparse/small nation emergency backfill:** A nation like Djibouti or Somalia with a shallow player pool must still field 11 fit players + 1 GK in a FIFA Arab Cup match without crashing, even if primary-squad exclusion must be relaxed as a last resort. *(Pinned in Task 3 tests.)*
- **Inaugural 2025 vs 2029 defending champion:** Season `2025–26` automatically seeds Algeria (`nt:senior:country:alg`) as defending champion (if active and not host), whereas `2029–30` uses the actual 2025 in-game winner (and handles the case where the host IS the defending champion without duplicating slots). *(Pinned in Task 2 tests.)*
- **Nations League / mid-season squad lock isolation:** `startsNewIntlWindow` in `advanceWeek` must NOT overwrite `nt.squadPlayerIds` during mid-season regional matches, so primary and alternate squads remain strictly disjoint through Week 24. *(Pinned in Task 3 tests.)*
- **Legacy save load backward compatibility:** Loading a saved career created before `competition:fifa-arab-cup` existed must register the competition via `registerInternationalCompetitions` and pass `parseGameStateFast`. *(Pinned in Task 1 tests.)*

---

### Task 1: Competition Catalog, Arab Membership, Mid-Season Schedule & Logo Asset

**Files:**
- Create: `public/assets/competitions/fifa-arab-cup.svg`
- Modify: `src/sim/international/competitions.ts`
- Modify: `src/sim/international/index.ts`
- Test: `src/sim/international/competitions.test.ts`

**Interfaces:**
- Consumes: `Competition`, `CompetitionId`, `CountryId` from `src/domain/types.ts`
- Produces:
  - `RegionalZone = 'aff' | 'waff' | 'saff' | 'eaff' | 'cafa' | 'arab'`
  - `REGIONAL_MEMBERSHIP.arab` (23 `CountryId`s)
  - `TournamentSpec` (and backwards-compatible type alias `SummerTournamentSpec = TournamentSpec`) with optional `hasPreliminaryPlayoff?: boolean` and `startWeek?: number`
  - `getMidseasonTournamentsForYear(seasonYear: number): TournamentSpec[]`
  - `getSummerTournamentsForYear(summerYear: number): TournamentSpec[]` (regional cups removed)
  - `competition:fifa-arab-cup` in `INTERNATIONAL_COMPETITIONS` and `DRAWN_TOURNAMENT_IDS`
  - Re-exports `getMidseasonTournamentsForYear`, `REGIONAL_MEMBERSHIP`, `TournamentSpec` from `src/sim/international/index.ts`

- [ ] **Step 1: Write failing tests in `src/sim/international/competitions.test.ts`**

Update the summer-list expectations (removing `aff`/`waff`/`saff` from `getSummerTournamentsForYear(2026)` and `2028`) and add tests asserting:
1. `REGIONAL_MEMBERSHIP.arab` has length 23, all IDs exist in `countries.json`, comprising 12 AFC and 11 CAF nations.
2. `INTERNATIONAL_COMPETITIONS` contains `competition:fifa-arab-cup` (`type: 'international_regional'`, `teamCount: 16`, `format: 'group_knockout'`, `logo: '/assets/competitions/fifa-arab-cup.svg'`) and `isDrawnTournament('competition:fifa-arab-cup') === true`.
3. `getMidseasonTournamentsForYear(2025)` includes `fifa-arab-cup` (`startWeek: 17`, `hasPreliminaryPlayoff: true`, `hasThirdPlace: true`), `aff`, `saff`, `eaff`, `cafa`, and **excludes** `waff-championship`.
4. `getMidseasonTournamentsForYear(2026)` and `getMidseasonTournamentsForYear(2028)` return `[]`.
5. `getMidseasonTournamentsForYear(2027)` includes `waff-championship` (`startWeek: 18`), `aff`, `saff`, `eaff`, `cafa`, and **excludes** `fifa-arab-cup`.
6. `getMidseasonTournamentsForYear(2029)` and `2033` include `fifa-arab-cup` and exclude `waff-championship`.
7. `getSummerTournamentsForYear(2026)` and `2028` contain zero `kind === 'regional'` entries.
8. Legacy save compatibility: `registerInternationalCompetitions(state)` on a state missing `competition:fifa-arab-cup` adds it and `parseGameStateFast(state)` succeeds.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/competitions.test.ts`
Expected: FAIL (`getMidseasonTournamentsForYear` not exported / Arab Cup missing).

- [ ] **Step 3: Implement catalog, schedule split, exports, and SVG emblem**

1. Create `public/assets/competitions/fifa-arab-cup.svg` (clean gold/emerald shield & trophy SVG emblem, 64×64 viewBox).
2. In `src/sim/international/competitions.ts`:
   - Extend `RegionalZone` with `'arab'` and populate `REGIONAL_MEMBERSHIP.arab` with the exact 23 country IDs from the spec.
   - Add `competition:fifa-arab-cup` entry to `INTERNATIONAL_COMPETITIONS` and `'competition:fifa-arab-cup'` to `DRAWN_TOURNAMENT_IDS`.
   - Export `interface TournamentSpec` (keeping `export type SummerTournamentSpec = TournamentSpec;`) adding `hasPreliminaryPlayoff?: boolean` and `startWeek?: number`.
   - Remove the 5 regional entries from `getSummerTournamentsForYear(summerYear)`.
   - Export `getMidseasonTournamentsForYear(seasonYear: number): TournamentSpec[]` returning the odd-season regional specs (`fifa-arab-cup` on `seasonYear % 4 === 1` with `waff` suppressed; `waff` on `seasonYear % 4 === 3`; `aff`, `saff`, `eaff`, `cafa` on all `seasonYear % 2 === 1`).
3. Re-export `getMidseasonTournamentsForYear` and `REGIONAL_MEMBERSHIP` from `src/sim/international/index.ts`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/competitions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/assets/competitions/fifa-arab-cup.svg src/sim/international/competitions.ts src/sim/international/index.ts src/sim/international/competitions.test.ts
git commit -m "feat(international): add FIFA Arab Cup competition and mid-season regional schedule"
```

---

### Task 2: Arab Cup Host Selection, Preliminary Play-offs, Draw, Mid-Season Progression & Alternate Squads

**Files:**
- Modify: `src/sim/international/tournaments.ts`
- Modify: `src/sim/international/index.ts`
- Test: `src/sim/international/tournaments.test.ts`

**Interfaces:**
- Consumes: `getMidseasonTournamentsForYear`, `REGIONAL_MEMBERSHIP`, `TournamentSpec` (Task 1); `buildFootballInfraIndex`, `computeFootballDevelopmentScore`, `pickWeightedU20Hosts` (`u20Qualifiers.ts`); `getInternationalBreakDate` (`schedule/calendar.ts`).
- Produces (exported from `tournaments.ts` and `index.ts`):
  - `selectArabCupHost(state: GameState, activeArab: readonly NationalTeam[], seasonYear: number, rng: Rng): NationalTeamId[]`
  - `resolveArabCupDefendingChampion(state: GameState, seasonYear: number): NationalTeamId | null`
  - `getTournamentHostIds(state: GameState, season: Season, spec: TournamentSpec): NationalTeamId[]` (with `getSummerTournamentHostIds` delegating to it)
  - `ensureMidseasonTournamentHosts(state: GameState, season: Season): void`
  - `initializeMidseasonTournaments(state: GameState, season: Season, week: number, rng: Rng): void`
  - `advanceMidseasonTournamentStages(state: GameState, season: Season, completedWeek: number, rng: Rng): void`
  - `buildRegionalAlternateSquadsForSeason(state: GameState, season: Season, onDate?: string): void` (generalized to all active `international_regional` participants)

- [ ] **Step 1: Write failing tests in `src/sim/international/tournaments.test.ts`**

Add tests covering:
1. **Arab Cup host selection & rotation:**
   - With full clubs & countries loaded, `selectArabCupHost` picks 1 host with `fifaRank <= 85`, `computeFootballDevelopmentScore >= 42`, and `>= 2` stadiums `>= 15_000` (never picks Somalia/Djibouti/South Sudan/Yemen/Comoros).
   - Across 2025 → 2029 → 2033, never repeats the immediately preceding edition's host when `>= 2` eligible Arab hosts exist.
2. **Defending champion & automatic/play-off split:**
   - In 2025 with 23 active Arab teams: `initializeMidseasonTournaments(state, season, 17, rng)` creates 7 single-leg `preliminary` fixtures at Week 17 (14 distinct lower-ranked teams, neutral venue in host country), keeps Host + Algeria (default 2021 champion) + next 7 top FIFA-ranked teams as the 9 automatic qualifiers, and sets `continentalStages['competition:fifa-arab-cup'] = 'preliminary'`.
   - When the host IS Algeria, automatic qualifiers still total 9 distinct teams (no duplicate).
   - In 2029 after a recorded 2025 winner (e.g. Jordan `nt:senior:country:jor`), Jordan receives the defending champion automatic berth even if ranked outside top 9.
   - Edge case `N = 20` active Arab teams → 4 play-off ties (8 teams) + 12 automatic = 16 finalists; `N = 16` active Arab teams → skips `preliminary` and starts `group_stage` at Week 18.
3. **Full FIFA Arab Cup lifecycle (Weeks 17–22):**
   - Completing Week 17 `preliminary` triggers `advanceMidseasonTournamentStages` → persists `season.tournamentDraws['competition:fifa-arab-cup']` (1 host, 4 pots of 4 with host in Group A slot 1 and defending champion in Pot 1, 4 groups A–D of 4), updates `competitionClubs` to the 16 finalists, schedules 24 group fixtures across Week 18 (MD1 & MD2) and Week 19 (MD3).
   - Completing Weeks 18–19 → schedules 4 `quarter_final` ties at Week 20.
   - Completing Week 20 → schedules 2 `semi_final` ties at Week 21.
   - Completing Week 21 → schedules 1 `final` + 1 `third_place` at Week 22.
   - Completing Week 22 → records `winner`, `runner_up`, `third_place` honors with `year: 2025` and `internationalCycle.completedTournaments['competition:fifa-arab-cup:2025'] = winnerId`, sets stage `'complete'`.
4. **Mid-season AFF / WAFF / SAFF / EAFF / CAFA lifecycle (Weeks 18–24):**
   - Season 2025 (`seasonYear = 2025`): `initializeMidseasonTournaments` at Week 18 initializes `aff`, `saff`, `eaff`, `cafa` (and NOT `waff`), all completing by Week 20–24 with honors dated `year: 2025`.
   - Season 2027 (`seasonYear = 2027`): initializes `waff` (and NOT `fifa-arab-cup`), completing at Week 22 with honors dated `year: 2027`.
5. **Generalized alternate squads:**
   - `buildRegionalAlternateSquadsForSeason` builds disjoint alternate squads (`regionalAlternateSquads[teamId]` disjoint from `nt.squadPlayerIds`) for all FIFA Arab Cup entrants (at Week 17) and AFF/WAFF/SAFF/EAFF/CAFA entrants (at Week 18), even when there is no World Cup in `competitionClubs`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/tournaments.test.ts`
Expected: FAIL (new functions undefined / old summer regional assertions fail).

- [ ] **Step 3: Implement mid-season tournament engine in `src/sim/international/tournaments.ts` and export from `index.ts`**

Key implementation details (kept modular via clean helpers inside `tournaments.ts`):
- `selectArabCupHost`: filter `activeArab` by `fifaRank <= 85`, `score >= (infra.hasClubs ? 42 : 24)`, and (when `infra.hasClubs`) `distinct15k >= 2`; fallback to top half (1..6) if empty; exclude last Arab Cup host from prior seasons if `candidates.length > 1`; return `pickWeightedU20Hosts(candidates, 1, rng)`.
- `resolveArabCupDefendingChampion`: scan `internationalCycle.completedTournaments` for highest `< seasonYear` key `competition:fifa-arab-cup:*`, fallback to latest `nt.honors` winner `< seasonYear`, fallback to `nt:senior:country:alg` when no prior edition exists (`seasonYear <= 2025` or first edition).
- `resolveArabCupSplit(state, season, activeArab, hosts)`: returns `{ autoTeams, playoffPairs }` using `playoffCount = 2 * (activeArab.length - 16)` when `activeArab.length > 16`, pairing `playoffTeams[i]` vs `playoffTeams[playoffCount - 1 - i]`.
- `buildArabCupGroups`: Pot 1 = Host (Group A slot 1) + Defending Champion (if distinct, placed into shuffled B–D slot 1) + highest-ranked remaining teams to make 4; Pots 2–4 = remaining 12 teams sorted by `fifaRank`, shuffled into Groups A–D, non-Pot-1 slots randomized.
- Unified stage/schedule helpers parameterized by `mode: 'summer' | 'midseason'`:
  - Mid-season dates via `getInternationalBreakDate(season.year, week, matchday)` and `week` directly (not `SEASON_WEEKS + offWeek`).
  - Arab Cup group stage compacts 3 rounds into 2 weeks (`W18 MD1`, `W18 MD2`, `W19 MD1`); AFF 5-team groups compact into `W18 MD1/MD2`, `W19 MD1/MD2`, `W20 MD1`; 3-round other regional cups play `W18, W19, W20`.
  - Honor year = `mode === 'midseason' ? season.year : season.year + 1`.
- Update `buildRegionalAlternateSquadsForSeason(state, season, onDate?)` to build disjoint alternate squads for ALL teams in any `international_regional` competition in `season.competitionClubs` (not only World Cup overlapping teams), preserving existing already-built alternate squads so Week 18 initialization doesn't rebuild/clobber Week 17 Arab Cup alternate squads.
- Update any existing summer-regional tests in `tournaments.test.ts` to match mid-season regional scheduling.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/tournaments.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/tournaments.ts src/sim/international/index.ts src/sim/international/tournaments.test.ts
git commit -m "feat(international): implement FIFA Arab Cup flow and mid-season regional engine"
```

---

### Task 3: Season Loop Integration, Alternate Squad Match Simulation & Coach Review

**Files:**
- Modify: `src/sim/international/index.ts`
- Modify: `src/sim/season/advance.ts`
- Modify: `src/sim/season/offseason.ts`
- Modify: `src/sim/international/coachReview.ts`
- Test: `src/sim/international/coachReview.test.ts`
- Test: `src/sim/international/integration.test.ts`

**Interfaces:**
- Consumes: `ensureMidseasonTournamentHosts`, `initializeMidseasonTournaments`, `advanceMidseasonTournamentStages` (Task 2).
- Produces: End-to-end regular-season simulation of FIFA Arab Cup (Weeks 17–22) and mid-season regional cups (Weeks 18–24) with disjoint alternate squads, assistant-led coaching, club match isolation, and accurate head-coach review.

- [ ] **Step 1: Write failing tests in `coachReview.test.ts` and `integration.test.ts`**

1. In `coachReview.test.ts`:
   - Test that a national team playing a completed `international_regional` cup with `regionalAlternateSquads` and an active assistant does **not** get post-tournament head-coach sacked AND is **not** placed in `tournamentParticipants` (so it still receives normal 20% routine review if not in another major tournament).
   - Test that a team playing a completed `international_regional` cup **without** an active assistant (head coach led) still undergoes post-tournament review.
2. In `integration.test.ts`:
   - Full-season simulation test for `2025–26` (Weeks 1 → 24, across the 4-step `midseason` phase): verifies FIFA Arab Cup completes by Week 22 with `preliminary`, `group_stage`, `quarter_final`, `semi_final`, `third_place`, `final` all completed, a champion recorded with `year: 2025`, WAFF has 0 fixtures, AFF/SAFF/EAFF/CAFA complete by Week 24, primary `nt.squadPlayerIds` are strictly disjoint from played regional alternate lineups (except sparse emergency fallback), club matches in Weeks 17–24 run normally, and small Arab nations (e.g. Djibouti/Somalia) complete their Arab Cup matches without throwing.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/international/coachReview.test.ts src/sim/international/integration.test.ts`
Expected: FAIL.

- [ ] **Step 3: Wire season loop, match simulation, and coach review**

1. `src/sim/international/index.ts` (`ensureInternationalState`) & `src/sim/season/offseason.ts` (`startNextSeason`): call `ensureMidseasonTournamentHosts(state, season)` alongside `ensureSummerTournamentHosts`.
2. `src/sim/season/advance.ts`:
   - In `advanceWeek`:
     - Before gathering `week` fixtures, if `state.nationalTeams`, call `initializeMidseasonTournaments(state, season, week, createRng(`${state.seed}:${season.id}:midseason-tournaments:w${week}`))` (idempotent; only triggers on weeks matching a mid-season spec's `startWeek`, e.g., 17 and 18).
     - Narrow `startsNewIntlWindow` so it only checks `state.competitions[f.competitionId]?.type === 'international_nations_league'` (preventing mid-season regional cups from refreshing/mutating `nt.squadPlayerIds`).
     - After simulating fixtures, if `state.nationalTeams`, call `advanceMidseasonTournamentStages(state, season, week, createRng(`${state.seed}:${season.id}:midseason-stage:w${week}`))`.
   - In `simulateInternationalFixture`:
     - For `isRegionalComp`: use `fixtureSeason?.regionalAlternateSquads?.[nt.id]` whenever populated (not only during World Cup overlap).
     - During emergency backfill for `usingAltSquad`: first try backfilling excluding `nt.squadPlayerIds`; if still `< 11` fit players or no fit GK (tiny nation edge case), fall back to allowing `nt.squadPlayerIds` so matches never fail.
     - In `resolveNtStaff`: when `isRegionalComp` uses an alternate squad (`Boolean(fixtureSeason?.regionalAlternateSquads?.[nt.id]?.length)`) and an active assistant exists, return `[{ ...assistant, role: 'head_coach' }]`.
3. `src/sim/international/coachReview.ts`:
   - Helper `isAssistantLedRegional(season, state, comp, teamId)` returning true when `comp?.type === 'international_regional'`, `(season.regionalAlternateSquads?.[teamId]?.length ?? 0) > 0`, and the team has an active non-retired `assistantCoachId`.
   - Exclude assistant-led regional fixtures when populating `tournamentParticipants` (per-team) and skip post-tournament review for those teams on that competition.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/coachReview.test.ts src/sim/international/integration.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/index.ts src/sim/season/advance.ts src/sim/season/offseason.ts src/sim/international/coachReview.ts src/sim/international/coachReview.test.ts src/sim/international/integration.test.ts
git commit -m "feat(international): run mid-season regional cups in advanceWeek with alternate squads"
```

---

### Task 4: Participants Preview & Competition / Draw UI Updates

**Files:**
- Modify: `src/sim/international/participants.ts`
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Modify: `src/features/competitions/TournamentDrawPanel.tsx`
- Test: `src/sim/international/participants.test.ts`
- Test: `src/features/competitions/TournamentDrawPanel.test.tsx`
- Test: `src/features/competitions/CompetitionPage.test.tsx`

**Interfaces:**
- Consumes: `getMidseasonTournamentsForYear`, `getSummerTournamentsForYear`, `getTournamentHostIds` (Tasks 1–2).
- Produces: Accurate Teams tab, Host badges, and Draw tab empty/populated states for FIFA Arab Cup and all mid-season regional cups.

- [ ] **Step 1: Write failing tests in `participants.test.ts`, `TournamentDrawPanel.test.tsx`, and `CompetitionPage.test.tsx`**

1. In `participants.test.ts`:
   - Test `getTournamentTeamIds(game, season2025, 'competition:fifa-arab-cup')` returns active Arab entrants with host first before draw, and returns the 16 drawn teams once `season.tournamentDraws['competition:fifa-arab-cup']` exists.
   - Test `getTournamentTeamIds(game, season2025, 'competition:waff-championship')` returns `[]` (since WAFF is suppressed in Arab Cup season 2025–26), and returns WAFF members in season 2027–28.
2. In `TournamentDrawPanel.test.tsx`:
   - Test `competition:fifa-arab-cup` before draw in `2025–26` shows: `"Draw will be revealed after the late-November qualifying play-offs."`
   - Test `competition:fifa-arab-cup` in off-cycle season `2026–27` shows: `"No FIFA Arab Cup is scheduled for the 2026–27 season."`
   - Test `competition:fifa-arab-cup` with a stored draw renders Host, Pots 1–4, and Groups A–D cleanly.
3. In `CompetitionPage.test.tsx`:
   - Verify FIFA Arab Cup page renders Draw tab, Teams tab with Host badge, and World label without errors.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/international/participants.test.ts src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement UI and participant preview updates**

1. `src/sim/international/participants.ts`: look up `spec` from `getMidseasonTournamentsForYear(season.year)` first, then `getSummerTournamentsForYear(season.year + 1)`. For `spec.hasPreliminaryPlayoff` before the draw exists, return active regional entrants with hosts first (capped at `REGIONAL_MEMBERSHIP[spec.regionalZone].length` so all 23 entrants appear until the 16-team draw locks).
2. `src/features/competitions/CompetitionPage.tsx`: resolve `spec` from `[...getMidseasonTournamentsForYear(season.year), ...getSummerTournamentsForYear(season.year + 1)]`, and also resolve `effectiveHosts` for mid-season tournaments if `season.tournamentHosts[competition.id]` is not yet populated.
3. `src/features/competitions/TournamentDrawPanel.tsx`: check `getMidseasonTournamentsForYear(season.year)` alongside `getSummerTournamentsForYear(season.year + 1)`; when a drawn tournament is mid-season (`competition.id === 'competition:fifa-arab-cup'` or `hasPreliminaryPlayoff`), show `"Draw will be revealed after the late-November qualifying play-offs."` when scheduled, or `` `No ${competition.name} is scheduled for the ${season.year}–${String((season.year + 1) % 100).padStart(2, '0')} season.` `` when off-cycle.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/participants.test.ts src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/participants.ts src/features/competitions/CompetitionPage.tsx src/features/competitions/TournamentDrawPanel.tsx src/sim/international/participants.test.ts src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.test.tsx
git commit -m "feat(ui): support FIFA Arab Cup and mid-season regional tournaments in views"
```

---

### Task 5: Full Test Suite, Golden Snapshot Verification & Build Check

**Files:**
- Modify (only if snapshots/expectations shifted intentionally due to adding FIFA Arab Cup & moving regional cups to mid-season): `src/test/simulationGolden.test.ts` (and any other affected test files)

**Interfaces:**
- Consumes: All changes from Tasks 1–4.
- Produces: Green full Vitest suite, clean TypeScript build, clean lint, and clean git status on `master`.

- [ ] **Step 1: Run the entire test suite and typecheck/build**

Run: `npx vitest run`
Run: `npm run build`
Inspect any failures carefully — distinguish real bugs (fix in code) from expected shifts in `simulationGolden.test.ts` or tests that hardcoded summer regional cups (update with clear justification).

- [ ] **Step 2: Fix any remaining issues and re-run full verification**

Run: `npx vitest run`
Run: `npm run build`
Expected: 100% tests PASS, build exits 0 with zero errors.

- [ ] **Step 3: Commit any golden/test adjustments + design & plan docs on `master`**

```bash
git add docs/superpowers/specs/2026-12-06-fifa-arab-cup-design.md docs/superpowers/plans/2026-12-06-fifa-arab-cup.md <updated test files>
git commit -m "test: update golden expectations for FIFA Arab Cup and mid-season regionals"
```
