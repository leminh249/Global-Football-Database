# 2022-Format World Cup Qualification (6 Confederations) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade senior Men's FIFA World Cup Qualification across all 6 confederations to match the exact 2022 FIFA World Cup multi-round and group structures (for both full 3-season cycles and the compressed 2025/26 inaugural season), with balanced 1–4 co-host slot handling, full 211-nation eligibility, and persistent Best Group Winners / Best Runners-Up tables in non-World-Cup and historical seasons.

**Architecture:** Keep the existing 6 `competition:wcq-*` IDs and `competition:wcq-intercontinental-playoff` while extending `WcqStage`, `Fixture.wcqRound`, and `InternationalCycleState` backward-compatibly. Use a unified Round 1 two-legged preliminary mechanism (`excess = teams - targetGroupTeams`) for AFC, CAF, and OFC, add a Week 23 pre-playoff window in Season 2 / compressed 2025/26 for ties that cannot precede Week 14, and persist per-cycle WCQ snapshots so UI cross-group ranking tables remain visible in every season.

**Tech Stack:** TypeScript, React 19, Zod, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-08-wcq-2022-format-six-confederations-design.md`

## Global Constraints

- Keep senior FIFA World Cup finals at **32 teams** (`UEFA 13`, `CAF 5`, `AFC 4+1 PO`, `CONMEBOL 4+1 PO`, `CONCACAF 3+1 PO`, `OFC 0+1 PO`, `+1 base host`). Do **not** modify U-20 World Cup or U-20 qualifiers.
- Do **not** change `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]`, domestic league calendars, Nations League windows, or mid-season regional cup windows (`[18, 19, 20, 21]`).
- Use `WCQ_PRE_PLAYOFF_WEEK = 23` exclusively in World Cup summer seasons (`season.year + 1 === targetYear`, always odd years) for deciders/final matchdays that cannot fit before Week 14, always completing before Week 25 Intercontinental Play-offs.
- All 211 active senior FIFA nations participate in WCQ; do **not** filter `SANCTIONED_COUNTRIES` out of WCQ.
- All new fields on `InternationalCycleState` and widened unions on `WcqStage` / `Fixture.wcqRound` must be backward-compatible in TypeScript (`src/domain/types.ts`), Zod schemas, and fast-path validators (`src/domain/schema.ts`).
- All draws and pairings must use deterministic `createRng(...)` seeds.

## Review Focus

- **Pre-update save import/load compatibility:** A save created before this change (missing `qualifierByeTeams`, `wcqCycleSnapshots`, and using only `wcqRound: 1 | 2` and old `WcqStage` values) must pass `parseExportJson` / `validateExportEnvelope` and render on `CompetitionPage` without throwing or losing Best-Ranked tables. *(Pinned by tests in Task 1 & Task 4.)*
- **Multi-OFC or 4-host CONCACAF/AFC slot totals:** Any 1–4 host combination (including 4 CONCACAF hosts yielding `direct = 0`, 4 AFC hosts yielding `direct = 1`, or 2 OFC hosts where `WORLD_CUP_SLOTS.OFC.direct === 0`) must yield `hosts.length + sum(direct) + 2 === 32` and produce exactly 32 unique active World Cup finalists. *(Pinned by tests in Task 2 & Task 3.)*
- **CONCACAF host auto-credit + non-host Octagonal:** When 1–3 CONCACAF nations co-host (e.g., USA/MEX/CAN), those hosts skip WCQ in full cycles so the 8-team Octagonal has 8 real non-host contenders (`5 byes + 3 R2 winners`), while the hosts still appear at the top of `continentalQualifiers.CONCACAF` for the 16-team Gold Cup. *(Pinned by tests in Task 2 & Task 3.)*
- **Week 23 squad refresh & stage advancement in full `advanceWeek` loop:** Non-break Week 23 WCQ matches (AFC R4 play-off in full cycles; AFC R2 MD5 / CAF R3 / OFC R3 Final in compressed 2025/26) must refresh senior squads before kickoff, run `advanceWorldCupQualifiers` immediately after completion, and finish strictly before Week 25 `scheduleIntercontinentalPlayoffs`. *(Pinned by tests in Task 1 & Task 3.)*
- **Off-year (`2026/27`) and historical (`2025/26` viewed from `2027/28`) UI tables:** Opening a WCQ competition during a post-WC off-year or selecting an earlier season via `SeasonSelector` must still render the Best Group Winners / Best Runners-Up ranking tables and WC / Play-off status badges rather than empty specs. *(Pinned by tests in Task 3 & Task 4.)*

---

### Task 1: Domain Types, Schema Validators & Season Engine Hooks

**Files:**
- Modify: `src/domain/types.ts:350-445`
- Modify: `src/domain/schema.ts:355-375, 596-620, 955-972`
- Modify: `src/sim/season/apply.ts:17-50`
- Modify: `src/sim/season/advance.ts:546-630`
- Test: `src/domain/schema.test.ts`, `src/sim/season/advance.test.ts`

**Interfaces:**
- Consumes: Existing `GameState`, `Season`, `Fixture`, `Standing`, `InternationalCycleState` in `src/domain/types.ts`.
- Produces:
  - `WcqStage = 'preliminary' | 'round1' | 'round2' | 'round3' | 'playoff' | 'complete'`
  - `Fixture.wcqRound?: 1 | 2 | 3 | 4`
  - `WcqCycleSnapshot` interface in `src/domain/types.ts` (containing `targetWorldCupYear`, `worldCupHostIds`, `isCompressed`, `qualifierStage`, `qualifierRound1Groups`, `qualifierRound1Standings`, `qualifierRound2Groups`, `qualifierRound2Standings`, `qualifierDirectQualified`, `qualifierPlayoffCandidate`, `continentalQualifiers`, `qualifierByeTeams?`)
  - Optional `qualifierByeTeams?: Partial<Record<CompetitionId, NationalTeamId[]>>` and `wcqCycleSnapshots?: Record<string, WcqCycleSnapshot>` on `InternationalCycleState`
  - `applyMatchResult` guard skipping archived earlier-round WCQ `group_stage` fixtures (`wcqRound < activeGroupRound`)
  - `advanceWeek` non-break WCQ support (squad refresh + `syncQualifierStandingsToCycle` + `advanceWorldCupQualifiers` on any non-break week with scheduled WCQ fixtures, e.g. Week 23)

- [ ] **Step 1: Write failing tests for widened WCQ schema validation and non-break Week 23 WCQ execution**

In `src/domain/schema.test.ts`, add tests verifying:
1. A career export containing `wcqRound: 3` / `wcqRound: 4`, `qualifierStage: { 'competition:wcq-afc': 'preliminary', 'competition:wcq-concacaf': 'round3' }`, `qualifierByeTeams`, and `wcqCycleSnapshots` passes `validateExportEnvelope` (both fast path and Zod fallback).
2. A legacy export without `qualifierByeTeams` / `wcqCycleSnapshots` and with `wcqRound: 1` / `qualifierStage: { 'competition:wcq-afc': 'round1' }` still passes `validateExportEnvelope`.

In `src/sim/season/advance.test.ts`, add a test verifying:
1. A scheduled `competition:wcq-afc` `stage: 'playoff'` fixture placed on `week: 23` (non-break week) is simulated by `advanceWeek(state, 23)` with populated national team squads and transitions `qualifierStage['competition:wcq-afc']` from `'playoff'` to `'complete'`.
2. In `applyMatchResult`, completing a `wcqRound: 1` (or `2`) `group_stage` fixture while `qualifierRound2Standings[compId]` is active (`stage === 'round3'` or `'round2'` with Round 2 groups) does **not** mutate `season.standings[compId]`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/schema.test.ts src/sim/season/advance.test.ts`
Expected: FAIL (type/schema validation rejects `wcqRound: 3|4`, `'preliminary'`, `'round3'`; Week 23 does not trigger `advanceWorldCupQualifiers`).

- [ ] **Step 3: Implement type, schema, `apply.ts`, and `advance.ts` changes**

1. `src/domain/types.ts`:
   - Widen `WcqStage` to `'preliminary' | 'round1' | 'round2' | 'round3' | 'playoff' | 'complete'`.
   - Widen `Fixture.wcqRound` to `1 | 2 | 3 | 4`.
   - Export `WcqCycleSnapshot` and add optional `qualifierByeTeams` and `wcqCycleSnapshots` fields to `InternationalCycleState`.
2. `src/domain/schema.ts`:
   - Update `fixtureSchema.wcqRound` and `isValidFixtureFast` to accept `1 | 2 | 3 | 4`.
   - Add `wcqStageSchema = z.enum(['preliminary', 'round1', 'round2', 'round3', 'playoff', 'complete'])` and `wcqCycleSnapshotSchema`, and add optional `qualifierByeTeams` and `wcqCycleSnapshots` to `internationalCycleSchema`.
3. `src/sim/season/apply.ts`:
   - Replace `skipArchivedWcqRound1` with a check that skips standing mutation when `fixture.stage === 'group_stage'`, `fixture.wcqRound !== undefined`, and the competition has already advanced past that group round (i.e., `wcqStage === 'complete' || wcqStage === 'playoff'`, or `qualifierRound2Groups?.[compId]` is populated while `fixture.wcqRound` belongs to the archived first group stage: `fixture.wcqRound <= 2 && compId === 'competition:wcq-afc'` when in `'round3'`, or `fixture.wcqRound === 1` when `wcqStage === 'round2' || wcqStage === 'round3'`).
4. `src/sim/season/advance.ts`:
   - Compute `hasScheduledWcq = !isBreakWeek && scheduledNonBreakIntl.some((f) => state.competitions[f.competitionId]?.type === 'international_qualifier')`.
   - Include `hasScheduledWcq` in `startsNewIntlWindow` so senior squads refresh before Week 23 WCQ matches.
   - Change the post-match qualifier block (`if (isBreakWeek && state.nationalTeams)`) to run `syncQualifierStandingsToCycle` and `advanceWorldCupQualifiers` when `(isBreakWeek || hasScheduledWcq) && state.nationalTeams` (keeping `advanceU20Qualifiers` strictly on `isBreakWeek`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain/schema.test.ts src/sim/season/advance.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/domain/schema.test.ts src/sim/season/apply.ts src/sim/season/advance.ts src/sim/season/advance.test.ts
git commit -m "feat(wcq): extend WCQ stage/round schema, snapshots, and Week 23 engine hooks"
```

---

### Task 2: All-211 Eligibility, 1–4 Co-Host Berth Guarantee & Preliminary/Group Initialization

**Files:**
- Modify: `src/sim/international/qualifiers.ts:1-750`
- Test: `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: `WcqStage`, `WcqCycleSnapshot`, `Fixture.wcqRound` from Task 1.
- Produces:
  - `WCQ_PRE_PLAYOFF_WEEK = 23` constant in `src/sim/international/qualifiers.ts`
  - `getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf?)` with exact 32-team total invariant across all 1–4 host combinations (including multi-OFC overflow deduction from largest remaining direct-slot confederation)
  - `initializeWorldCupQualifiersForSeason(state, season, rng)` initializing:
    - Full 3-season cycle (2030+): AFC R1 Prelim (`6` two-legged ties in W4, 34 byes saved in `qualifierByeTeams`), CAF R1 Prelim (`14` two-legged ties in W4, 26 byes), OFC R1 Prelim (`3` two-legged ties in W4 for 11 teams, 5 byes), UEFA R1 (`10` groups of 5–6), CONMEBOL R1 (`1` group of 10), CONCACAF R1 (`6` groups of 5 for bottom 30 non-hosts, Top-5 non-hosts saved in `qualifierByeTeams`, CONCACAF hosts skipped from WCQ & auto-credited in `continentalQualifiers.CONCACAF`).
    - Compressed 2025/26 cycle (`targetYear <= 2026`): AFC R1 Prelim (`6` ties W4), CAF R1 Prelim (`14` ties W4), OFC R1 Prelim (`3` ties W4), UEFA (`10` groups of 5–6 single RR), CONMEBOL (`1` group of 10, 6 matchdays of single RR), CONCACAF (`6` groups of 5–6 single RR).
    - Sparse worlds (`confTeams.length <= targetGroupTeams`): automatically skips preliminary ties and falls back cleanly to group stage.

- [ ] **Step 1: Write failing tests in `src/sim/international/qualifiers.test.ts`**

Add tests covering:
1. **All 211 nations initialized in 2030 full cycle (`year = 2027`):**
   - `AFC`: `stage === 'preliminary'`, exactly `6` two-legged ties (`12` fixtures in W4, `stage: 'preliminary'`, `wcqRound: 1`), `qualifierByeTeams['competition:wcq-afc']` has length `34` (and includes any AFC WC host).
   - `CAF`: `stage === 'preliminary'`, exactly `14` two-legged ties (`28` fixtures in W4), `qualifierByeTeams['competition:wcq-caf']` has length `26`.
   - `OFC`: `stage === 'preliminary'`, exactly `3` two-legged ties (`6` fixtures in W4), `qualifierByeTeams['competition:wcq-ofc']` has length `5`.
   - `UEFA`: `stage === 'round1'`, `10` groups (5 of 5 + 5 of 6), double RR.
   - `CONMEBOL`: `stage === 'round1'`, `1` group of `10`, double RR.
   - `CONCACAF` (0 CONCACAF hosts): `stage === 'round1'`, `6` groups of `5` (`30` teams), single RR, `qualifierByeTeams['competition:wcq-concacaf']` has length `5` (top 5 FIFA-ranked).
   - `CONCACAF` (3 CONCACAF co-hosts USA/MEX/CAN): hosts do NOT appear in CONCACAF R1 fixtures or `qualifierByeTeams`, `qualifierByeTeams` still has `5` top non-hosts, remaining `27` non-hosts split across `6` groups (4–5 teams each).
2. **Compressed 2025/26 inaugural cycle (`year = 2025`) with all 211 nations:**
   - `UEFA`: `10` groups (5–6 teams), single RR (`5` matchdays).
   - `CONMEBOL`: `1` group of `10` teams, `6` scheduled matchdays (`30` fixtures across W4, W8, W14).
   - `CONCACAF`: `6` groups (5–6 teams), single RR (`5` matchdays).
   - `AFC`, `CAF`, `OFC`: `stage === 'preliminary'` with `6`, `14`, and `3` two-legged ties in W4 respectively.
3. **1–4 co-host 32-team berth invariant (`getConfederationDirectSlots`):**
   - Check 1 host (each conf), 2/3/4 hosts in same conf (UEFA, CAF, AFC, CONMEBOL, CONCACAF), cross-confederation combos (UEFA 2 + CAF 1; AFC 1 + OFC 1), and 2 OFC hosts edge case: in every case `totalHosts + sum(directSlots) + 2 === 32` and no confederation has negative direct slots.
4. **All active teams eligible even if `SANCTIONED_COUNTRIES` is non-empty:** Russia (`country:rus`) and all 211 active teams appear in WCQ initialization.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/sim/international/qualifiers.test.ts -t "preliminary|co-host|2025/26|all 211"`
Expected: FAIL (current code has no preliminary stage, uses 4-team compressed groups, and lacks multi-OFC overflow guard).

- [ ] **Step 3: Implement eligibility, co-host berth balancing, and preliminary/group initialization in `src/sim/international/qualifiers.ts`**

1. Export `WCQ_PRE_PLAYOFF_WEEK = 23`.
2. In `getActiveSeniorTeams(state)`: include all `t.tier === 'senior' && t.active` without excluding `SANCTIONED_COUNTRIES`.
3. Update `getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf?)` so that after per-confederation co-host deduction, if `totalHosts + sum(direct) + 2 > 32` (overflow from 2+ hosts in a 0-direct confederation like OFC), deduct the overflow 1-by-1 in deterministic priority order `['UEFA', 'CAF', 'AFC', 'CONMEBOL', 'CONCACAF']`.
4. Add helpers:
   - `getPreliminaryTargetGroupTeams(conf: Confederation): number | null` (`AFC: 40`, `CAF: 40`, `OFC: 8`, others `null`).
   - `buildPreliminarySplit(confTeams, hostSet, targetGroupTeams)` returning `{ byeTeams, prelimTeams }` where hosts are always in `byeTeams`, and when `confTeams.length > targetGroupTeams`, `excess = Math.min(confTeams.length - targetGroupTeams, Math.floor(nonHostTeams.length / 2))` puts the bottom `2 * excess` non-hosts into `prelimTeams` and all remaining teams into `byeTeams`.
   - `schedulePreliminaryTies(season, compId, prelimTeams, week, rng)` splitting `prelimTeams` into seeded upper half vs shuffled lower half and scheduling `excess` two-legged ties (`stage: 'preliminary'`, `wcqRound: 1`, `leg: 1` MD1 / `leg: 2` MD2).
5. Update `getRound1Format` and `initializeWorldCupQualifiersForSeason`:
   - For AFC/CAF/OFC when `prelimTeams.length >= 2`: set `qualifierStage[compId] = 'preliminary'`, store `qualifierByeTeams[compId] = byeTeams`, schedule two-legged preliminary ties in Season 0 Week 4, and set `season.competitionClubs[compId] = confTeams`.
   - For CONCACAF in full cycles (`!isInauguralCompressed && nonHostCount >= 14`): exclude CONCACAF WC hosts from WCQ fixtures (while keeping them ready for `continentalQualifiers.CONCACAF`), put top 5 non-hosts into `qualifierByeTeams[compId]`, and draw the remaining non-hosts into `6` single-RR groups (`A–F`).
   - For compressed `2025/26`: UEFA → `10` single-RR groups; CONMEBOL → `1` group of 10 (6 rounds of single RR); CONCACAF → `6` single-RR groups; AFC/CAF/OFC → R1 preliminary in W4 (if above target group size, else direct to `8`, `10`, `2` single-RR groups).
   - Update `getBreakSlotsForSeason` and `getNextBreakWeek` with an optional `includePrePlayoff = false` flag that appends `{ week: WCQ_PRE_PLAYOFF_WEEK, matchday: 1/2 }` when `seasonYear + 1 === targetYear`.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npx vitest run src/sim/international/qualifiers.test.ts -t "preliminary|co-host|2025/26|all 211"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/qualifiers.ts src/sim/international/qualifiers.test.ts
git commit -m "feat(wcq): add 2022 preliminary rounds, Wiki compressed groups, and 32-team co-host balance"
```

---

### Task 3: Full Multi-Round Progression, Co-Host Bracket Scaling, Snapshots & Cross-Group Specs

**Files:**
- Modify: `src/sim/international/qualifiers.ts:720-2269`
- Modify: `src/sim/international/index.ts:150-175`
- Test: `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: Preliminary state, `qualifierByeTeams`, `WCQ_PRE_PLAYOFF_WEEK`, `getConfederationDirectSlots` from Task 2.
- Produces:
  - Complete `advanceWorldCupQualifiers(state, season, completedWeek, rng)` state machine handling all stages (`preliminary → round1/round2 → round3 → playoff → complete`) for both full 3-season cycles and compressed 2025/26.
  - `WcqCycleView` and `resolveWcqCycleView(state: GameState, season: Season, competitionId: CompetitionId): WcqCycleView | null` exported from `src/sim/international/qualifiers.ts` and re-exported from `src/sim/international/index.ts`.
  - Updated `getQualifierDetailedStatuses(state, season, competitionId, round?)` and `getWcqBestRankedSpecs(state, competitionId, round, season?)` working identically for active WC years, active non-WC years (`2027/28`, `2028/29`), post-WC off-years (`2026/27`), and historical seasons.
  - Automatic archival of completed cycles into `cycle.wcqCycleSnapshots[String(targetWorldCupYear)]` both upon cycle completion and before `ensureCycleState` rolls over to the next 4-year cycle.

- [ ] **Step 1: Write failing tests in `src/sim/international/qualifiers.test.ts`**

Add comprehensive tests for:
1. **Full 3-season 2030 cycle (`2027–2029`) with all 211 nations:**
   - Simulate all scheduled WCQ weeks (including `W23` in Season 2) before `S2 W25`.
   - Assert exact progression for every confederation:
     - **AFC:** R1 `6` prelim ties → R2 `8` groups of `5` (Asian Cup `24` locked) → R3 `2` groups of `6` → R4 `1` single-leg play-off in `S2 W23` → `complete`.
     - **CAF:** R1 `14` prelim ties → R2 `10` groups of `4` (AFCON `24` locked) → R3 `5` two-legged ties → `complete`.
     - **CONCACAF:** R1 `6` groups of `5` (Gold Cup `16` locked including top-5 byes) → R2 `3` two-legged ties (`A1 vs F1`, `B1 vs E1`, `C1 vs D1`) → R3 Octagonal `1` group of `8` (14 MDs) → `complete`.
     - **OFC:** R1 `3` prelim ties → R2 `2` groups of `4` (OFC Cup `8` locked) → R3 SF + Final → `complete`.
     - **UEFA:** R1 `10` groups (5–6) → R2 `3` paths (12 teams incl. 2 Nations League) → `complete`.
     - **CONMEBOL:** `1` group of `10` (18 MDs) → `complete`.
   - `areConfederationQualifiersComplete` is `true` before `S2 W25`; `scheduleIntercontinentalPlayoffs` + `resolveWorldCupQualifiedTeams` yields **32 unique active teams**.
2. **Compressed 2025/26 cycle (`2025`) with all 211 nations:**
   - Simulate `W4, W8, W14, W23`, then `W25` IC play-offs.
   - Assert AFC reaches `8×5` R2 groups, CAF reaches `10×4` R2 groups + `direct` R3 play-off ties in `W23`, OFC reaches `2×4` R2 groups + Final in `W23`, UEFA has `10` groups, CONMEBOL has `1×10`, CONCACAF has `6` groups, and `resolveWorldCupQualifiedTeams` yields **32 unique active teams**.
3. **2–4 Co-Host End-to-End Balance Tests:**
   - **4 AFC hosts (`direct = 1`):** AFC R3 two group winners contest R4 decider → winner goes to `qualifierDirectQualified.AFC` (length 1) and loser goes to `qualifierPlayoffCandidate.AFC`! Total WC = 32.
   - **3 AFC hosts (`direct = 2`):** Two R3 group winners direct, two runners-up play R4.
   - **2 AFC hosts (`direct = 3`):** Two R3 winners + best runner-up direct, other runner-up vs best 3rd play R4.
   - **3 CAF hosts (`direct = 3`):** Top `6` non-host R2 group winners play `3` two-legged R3 ties → `3` direct qualifiers.
   - **3 CONCACAF hosts (`direct = 1`):** Hosts skip WCQ, still top `continentalQualifiers.CONCACAF`, Octagonal has `8` non-hosts (5 byes + 3 R2 winners), 1st direct + 2nd IC play-off.
   - **4 CONCACAF hosts (`direct = 0`):** Octagonal 1st goes to IC play-off, 0 direct.
   - **4 UEFA hosts (`direct = 10`):** 10 R1 group winners direct, no R2 play-offs scheduled, stage completes directly after R1.
4. **Non-World-Cup & Historical Best-Ranked Specs Tests:**
   - After completing `2025/26` and rolling over into off-year `2026/27` (`season.year = 2026`), `resolveWcqCycleView(state, season2026, 'competition:wcq-afc')` returns the completed 2026 snapshot (`isOffYearFallback: true`), and `getWcqBestRankedSpecs(state, 'competition:wcq-afc', 1, season2026)` returns non-empty Group Winners specs!
   - When viewing historical `season2025` from inside `2027/28` (after the 2030 cycle has started), `getWcqBestRankedSpecs(state, 'competition:wcq-uefa', 1, season2025)` and `getQualifierDetailedStatuses(state, season2025, 'competition:wcq-uefa', 1)` still return the 2025/26 Best Group Winners & Best Runners-Up specs and `Qualified` statuses!

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run src/sim/international/qualifiers.test.ts -t "Full 3-season|4 AFC hosts|3 CONCACAF hosts|off-year"`
Expected: FAIL.

- [ ] **Step 3: Implement multi-round progression, co-host bracket scaling, snapshots, and `resolveWcqCycleView` in `src/sim/international/qualifiers.ts` & export in `src/sim/international/index.ts`**

1. **`advanceWorldCupQualifiers`:**
   - **Stage `'preliminary'` (AFC, CAF, OFC):** Wait until all `stage === 'preliminary'` fixtures complete. Compute two-legged tie winners via `getTwoLeggedWinner`, combine with `cycle.qualifierByeTeams[compId]`, sort by FIFA rank, draw into `8` groups of `5` (AFC), `10` groups of `4` (CAF), or `2` groups of `4` (OFC). Store in `qualifierRound1Groups` / `qualifierRound1Standings` (slot 1), set `qualifierStage[compId] = 'round1'` (or `'round2'` for clarity—keep slot 1 = first group stage so `syncQualifierStandingsToCycle` stays unified, while setting fixture `wcqRound: 2` for AFC/CAF/OFC post-prelim group stage!). Schedule group matchdays across remaining break slots (with `includePrePlayoff = isCompressed` for AFC 5-round single RR in 2025/26 so MD5 lands on `W23 MD1`).
   - **Stage `'round1'` (First group stage):**
     - When complete: archive into `qualifierRound1Standings`, lock `continentalQualifiers[conf]` (for CONCACAF full cycle, prepend `[...concacafHosts, ...top5Byes]`).
     - **Compressed 2025/26:**
       - `CAF`: advance top `direct * 2` non-host group winners to `stage: 'playoff'` (`wcqRound: 3`, `direct` two-legged ties in `W23`).
       - `OFC`: advance top non-host `A1` vs `B1` to `stage: 'final'` (`wcqRound: 3`, single leg in `W23`).
       - `UEFA`, `CONMEBOL`, `AFC`, `CONCACAF`: lock `qualifierDirectQualified[conf]` and `qualifierPlayoffCandidate[conf]` directly and mark `'complete'`.
     - **Full cycle (`!isCompressed`):**
       - `AFC`: 12 non-hosts (8 non-host winners + 4 best runners-up) → `2` groups of `6` in `qualifierRound2Groups` (`wcqRound: 3`), set `stage = 'round3'`, schedule across `S1 W14, W25, S2 W4, W8, W14`.
       - `CAF`: top `direct * 2` non-host group winners (seeded top half vs shuffled bottom half by FIFA rank) → `direct` two-legged ties (`wcqRound: 3`, `stage: 'playoff'`), set `stage = 'playoff'`.
       - `CONCACAF`: 6 group winners (`A1..F1`) → 3 two-legged ties (`[A1, F1], [B1, E1], [C1, D1]`, `wcqRound: 2`, `stage: 'playoff'`), set `stage = 'round2'`.
       - `OFC`: top 2 non-hosts per group (`[A1, B2], [B1, A2]`, `wcqRound: 3`, `stage: 'semi_final'`), set `stage = 'round3'`.
       - `UEFA`: `Math.min(10, direct)` group winners direct; if `remainingDirect > 0`, schedule `remainingDirect` 4-team paths (`wcqRound: 2`, `stage: 'semi_final'`) using `buildUefaPlayoffPool`, else `'complete'`.
       - `CONMEBOL`: lock `direct` + `1` IC PO and mark `'complete'`.
   - **Stage `'round2'`:**
     - `CONCACAF`: once the 3 two-legged R2 ties complete, combine the 3 winners with `qualifierByeTeams['competition:wcq-concacaf']` (5 top non-hosts) into 1 group of `8` (`A`) in `qualifierRound2Groups` (`wcqRound: 3`, double RR = 14 matchdays across `S1 W4–S2 W14`), set `stage = 'round3'`.
     - `UEFA`: SF → Final → append path winners to `qualifierDirectQualified.UEFA` → `'complete'`.
   - **Stage `'round3'`:**
     - `AFC` (2×6 groups): when complete, apply exact balanced co-host rule for `direct = 1..4`:
       - `4`: top 2/group direct; two 3rd-place teams → R4 single-leg (`wcqRound: 4`, `stage: 'playoff'`, `S2 W23`).
       - `3`: 2 group winners + best runner-up direct; other runner-up vs best 3rd → R4 single-leg (`S2 W23`).
       - `2`: 2 group winners direct; two runners-up → R4 single-leg (`S2 W23`).
       - `1`: 0 locked yet; two group winners → R4 single-leg (`S2 W23`, winner → direct, loser → IC Play-off!).
     - `CONCACAF` (1×8 Octagonal): when complete, top `direct` non-hosts → `qualifierDirectQualified.CONCACAF`, `(direct + 1)`-th → `qualifierPlayoffCandidate.CONCACAF`, mark `'complete'`.
     - `OFC`: SF (`S1 W4`) → Final (`S1 W8`) → winner to `qualifierPlayoffCandidate.OFC`, mark `'complete'`. (In compressed `2025/26`, direct single-leg Final in `W23` → winner to `qualifierPlayoffCandidate.OFC`, mark `'complete'`.)
   - **Stage `'playoff'`:**
     - `CAF`: two-legged aggregate winners → `qualifierDirectQualified.CAF`, mark `'complete'`.
     - `AFC`: R4 single-leg match resolves `qualifierPlayoffCandidate.AFC` (and when `direct === 1`, sets `qualifierDirectQualified.AFC = [winner]` and `qualifierPlayoffCandidate.AFC = loser`), mark `'complete'`.
   - Rollover support: in `initializeWorldCupQualifiersForSeason`, continue scheduling pending group rounds or rolled-over knockout ties for `stage === 'round1' | 'round2' | 'round3' | 'playoff'`.
2. **Snapshots & `resolveWcqCycleView`:**
   - Write `saveCycleSnapshot(cycle)` capturing a deep copy of current cycle WCQ maps into `cycle.wcqCycleSnapshots[String(cycle.targetWorldCupYear)]`; invoke it when all 6 confeds reach `'complete'` and before `ensureCycleState` resets for a new cycle (preserving prior `wcqCycleSnapshots` across resets!).
   - Export `resolveWcqCycleView(state, season, competitionId)`:
     - If `season` belongs to the active `internationalCycle` (`targetYear - 3 <= season.year < targetYear`), return live cycle view (`isOffYearFallback: false`).
     - If `season` belongs to an earlier cycle with a saved snapshot in `wcqCycleSnapshots[String(targetYearForSeason)]`, return that snapshot (`isHistorical: true`).
     - If `season` is a post-WC off-year (`season.year === prevTargetYear`, empty WCQ standings/fixtures) and a previous snapshot exists (or an earlier season in `state.seasons` has WCQ standings), return the most recent completed cycle snapshot (`isOffYearFallback: true`).
     - Legacy-save fallback: if no snapshot exists for a historical season that has `season.standings[competitionId]`, synthesize a minimal `WcqCycleView` directly from `season.standings[competitionId]` and `season.fixtures`!
   - Update `getWcqBestRankedSpecs` and `getQualifierDetailedStatuses` to accept an optional `season` parameter (defaulting to current season) and read via `resolveWcqCycleView`, ensuring Best Group Winners / Best Runners-Up / Best 3rd specs are accurate for every confederation across all active, non-WC, off-year, and historical seasons.
3. Re-export `resolveWcqCycleView`, `WCQ_PRE_PLAYOFF_WEEK`, and `type WcqCycleView` from `src/sim/international/index.ts`.

- [ ] **Step 4: Run `qualifiers.test.ts` and verify all new tests pass**

Run: `npx vitest run src/sim/international/qualifiers.test.ts`
Expected: PASS (updating any old test in `qualifiers.test.ts` that asserted the pre-update 4-team compressed groups or old 2-round AFC/CAF/CONCACAF/OFC format).

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/qualifiers.ts src/sim/international/index.ts src/sim/international/qualifiers.test.ts
git commit -m "feat(wcq): implement 2022 multi-round progression, co-host scaling, and cycle snapshots"
```

---

### Task 4: Competition Page, Knockout Bracket & Qualification Pathway UI

**Files:**
- Modify: `src/features/competitions/CompetitionPage.tsx:363-780`
- Modify: `src/features/competitions/QualificationPathwayPanel.tsx:90-360, 535-750`
- Modify: `src/features/competitions/KnockoutBracket.tsx:320-355`
- Test: `src/features/competitions/CompetitionPage.test.tsx`, `src/features/competitions/QualificationPathwayPanel.test.tsx`

**Interfaces:**
- Consumes: `resolveWcqCycleView`, `getWcqBestRankedSpecs`, `getQualifierDetailedStatuses`, `getWcqRound1Fixtures` from `src/sim/international`.
- Produces:
  - `CompetitionPage` displaying WCQ group tables, confederation-accurate round switchers (`Round 2 (Groups)` / `Round 3 (Final Groups)` for AFC, `Round 1 (Groups)` / `Round 3 (Octagonal)` for CONCACAF), `KnockoutBracket` including `'preliminary'` ties, Best Group Winners / Best Runners-Up tables in **all** seasons (active WC years, active non-WC years, off-years with banner, historical seasons).
  - `QualificationPathwayPanel` accurately describing all 2022 stages (preliminary rounds, group stages, Top-5 CONCACAF byes, co-host adjusted berths) in both full and compressed modes.

- [ ] **Step 1: Write failing UI tests in `CompetitionPage.test.tsx` and `QualificationPathwayPanel.test.tsx`**

1. In `CompetitionPage.test.tsx`:
   - Test rendering `competition:wcq-afc` during an **off-year** (`2026/27`) right after a completed `2025/26` cycle: asserts the completed-cycle banner, group tables (`Group A`..`Group H`), and **Best group winners** ranking table are all rendered!
   - Test rendering `competition:wcq-uefa` viewing a **historical** `2025/26` season while the current season is `2027/28`: asserts **Best group winners** and **Best runners-up** tables and `Qualified` badges remain visible!
   - Test rendering `competition:wcq-afc` with `stage: 'preliminary'` fixtures: asserts `Preliminary round` appears in `KnockoutBracket`.
   - Test rendering `competition:wcq-concacaf` when Octagonal is active: asserts round switcher labels (`Round 1` and `Round 3 (Octagonal)`).
2. In `QualificationPathwayPanel.test.tsx`:
   - Test full-cycle pathway cards for AFC (4 stages: Round 1 Preliminary, Round 2 8×5 Groups, Round 3 2×6 Groups, Round 4 AFC Play-off), CAF (3 stages: Round 1 Preliminary, Round 2 10×4 Groups, Round 3 Play-off Ties), CONCACAF (3 stages: Round 1 6×5 Groups, Round 2 Play-off Ties, Round 3 Octagonal with Top 5 byes), and OFC (3 stages: Round 1 Preliminary, Round 2 2×4 Groups, Round 3 Semi-finals & Final).

- [ ] **Step 2: Run UI tests to verify they fail**

Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement UI updates in `CompetitionPage.tsx`, `QualificationPathwayPanel.tsx`, and `KnockoutBracket.tsx`**

1. `src/features/competitions/CompetitionPage.tsx`:
   - Replace `isActiveCycleSeason` gating with `const wcqView = isConfedQualifier ? resolveWcqCycleView(game, season, competition.id) : null;`.
   - When building `wcqBracketSeason`: merge knockout fixtures across the view's cycle seasons (including `f.stage === 'preliminary'`, `'playoff'`, `'semi_final'`, `'final'`).
   - Drive `r1Standings`, `r2Standings`, `qualifierDetailedStatuses`, and `wcqBestSpecs` from `wcqView` (passing `season` to `getQualifierDetailedStatuses` and `getWcqBestRankedSpecs`).
   - Add confederation-specific round button labels (`AFC`: `Round 2 (Groups)` / `Round 3 (Final)`, `CONCACAF`: `Round 1 (Groups)` / `Round 3 (Octagonal)`, default `Round 1` / `Round 2`) and render a concise informational note when `wcqView.isOffYearFallback` is true (`Completed ${wcqView.targetWorldCupYear} World Cup qualification results — ${wcqView.targetWorldCupYear + 4} qualifiers begin next season.`).
   - Ensure `KnockoutBracket` renders even when `groupKeys.length === 0` (e.g., while AFC/CAF/OFC are still in Round 1 Preliminary before Round 2 groups are drawn!), without showing the misleading `"No table data for this season."` empty state!
2. `src/features/competitions/QualificationPathwayPanel.tsx`:
   - Update `stageBadge` to support `'preliminary'` (`Preliminary`) and `'round3'` (`Round 3`).
   - Update `buildConfederationSteps` and `confederationSummaryLine` for AFC (4 rounds), CAF (3 rounds), CONCACAF (3 rounds + Top-5 bye + host note), OFC (3 rounds), UEFA (2 rounds, showing co-host adjusted play-off paths including 0 paths when 4 hosts), and CONMEBOL (1 round), plus accurate compressed 2025/26 copy matching the Wikipedia-aligned compressed formats.
3. `src/features/competitions/KnockoutBracket.tsx`:
   - Update `ruleCopy` for `competition?.format === 'wc_qualifier'` to state `'Two-legged ties decided on aggregate (extra time & penalties if level); single-match ties go straight to extra time and penalties.'` so both preliminary/playoff two-legged ties and SF/Final single-leg ties are accurately described.

- [ ] **Step 4: Run UI tests to verify they pass**

Run: `npx vitest run src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/competitions/CompetitionPage.tsx src/features/competitions/QualificationPathwayPanel.tsx src/features/competitions/KnockoutBracket.tsx src/features/competitions/CompetitionPage.test.tsx src/features/competitions/QualificationPathwayPanel.test.tsx
git commit -m "feat(ui): display 2022 multi-round WCQ brackets, pathways, and persistent best-ranked tables"
```

---

### Task 5: Full Regression Suite, Golden/Integration Verification & Production Build

**Files:**
- Verify / update (only where old format assumptions existed): `src/sim/international/integration.test.ts`, `src/test/simulationGolden.test.ts`, `src/test/fourYearSoak.test.ts`, `src/sim/sanctions.test.ts`

**Interfaces:**
- Consumes: All changes from Tasks 1–4.
- Produces: Cleanly passing full test suite (`npm test`), TypeScript typecheck, and production build (`npm run build`).

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: Identify any test failing due to updated 2022 WCQ group counts, Week 23 fixtures, or golden snapshot hash drift.

- [ ] **Step 2: Inspect and resolve any regression or outdated expectation**

- Verify every failure individually: fix any genuine bug in source code; only update test expectations where the test explicitly hardcoded pre-update WCQ formats (e.g., compressed 4-team group counts, old `simulationGolden` snapshot if WCQ fixture schedule changed).
- Verify `src/sim/sanctions.test.ts`, `src/sim/international/integration.test.ts`, and `src/test/fourYearSoak.test.ts` (4-year soak covering `2025/26` → `2026/27` off-year → `2027/28` → `2028/29` → `2029/30` WC 2030!) all pass cleanly.

- [ ] **Step 3: Run full test suite and production build**

Run: `npm test`
Expected: 100% PASS, 0 failures.

Run: `npm run build`
Expected: Clean TypeScript + Vite production build, exit code 0.

- [ ] **Step 4: Commit any test updates and final verification**

```bash
git add -A
git commit -m "test(wcq): update integration and golden tests for 2022 WCQ formats"
```
