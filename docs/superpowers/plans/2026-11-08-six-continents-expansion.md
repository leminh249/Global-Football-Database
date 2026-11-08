# Six-Confederation Global Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand Global Football Database across all 6 confederations (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) with 29 nations, 122 real competitions (Tier-1/2 leagues, domestic cups, domestic super cups, and 6 complete continental C1/C2/C3/Super Cup/Youth League pyramids), 556 real clubs with 100% official Wikimedia logos, and an expanded global pool of players, coaches, and 150 referees.

**Architecture:** Reuse and parameterize the existing deterministic scheduling and progression engines (`domestic.ts`, `cup.ts`, `supercup.ts`, `continental.ts`, `continentalProgression.ts`, `youth.ts`) so they handle variable domestic league sizes (`12`, `16`, `18`, `20`, `22`, `24`), variable country cup sizes (`12`–`44`), and confederation-scaled Swiss League Phase + Knockout tournaments (`36`, `24`, `16`, `8` clubs) and Youth Leagues (`32`, `16`, `8` clubs). All new clubs and competitions load from JSON seed files with verified Wikimedia logos recorded in `src/data/assets-manifest.json`.

**Tech Stack:** TypeScript, React 19, Vite, Zustand, Zod, Vitest, Testing Library.

**Spec:** [`docs/superpowers/specs/2026-11-08-six-continents-expansion-design.md`](file:///d:/global-football-database/docs/superpowers/specs/2026-11-08-six-continents-expansion-design.md)

## Global Constraints

- **29 active league nations across 6 confederations:** 5 existing European nations with Tier 1 + Tier 2 (`eng`, `esp`, `ita`, `ger`, `fra`) + 24 new nations with Tier 1 + Domestic Cup + Domestic Super Cup (`por`, `ned`, `bel`, `sco`, `tur`, `bra`, `arg`, `col`, `chi`, `uru`, `usa`, `mex`, `crc`, `jpn`, `kor`, `ksa`, `aus`, `vie`, `egy`, `mar`, `rsa`, `alg`, `nzl`, `fij`).
- **122 total competitions & 556 total clubs:** 34 domestic leagues, 29 domestic cups, 29 domestic super cups, 18 continental C1/C2/C3 competitions, 6 continental super cups, and 6 U19 continental youth leagues.
- **100% real Wikimedia/Wikipedia logos:** Every club and competition logo must be downloaded from an official Wikimedia/Wikipedia URL and recorded in `src/data/assets-manifest.json` (`https://upload.wikimedia.org/...`). Never invent or procedurally synthesize fake crests.
- **39 `FOOTBALL_POWERS` countries with complete `NamePool`s:** Every active club country must have $\ge 20$ first names and $\ge 20$ last names in `src/data/seed/name-pools.json`, generating domestic, foreign, and naturalized (`naturalized: true`, `secondNationalityId`) senior & U19 players, coaches, and `150` referees across all 6 confederations.
- **Deterministic RNG only:** All randomness must flow through `createRng` (`src/sim/rng.ts`); never call `Math.random`.

## Review Focus

1. **8-club OFC League Phase (`teamCount === 8`):** A single round-robin among 8 clubs has only 7 rounds, so slicing 8 rounds from `generateRoundRobin` includes Round 8 (the first reverse round), creating parallel edges in the pairing multigraph. `balanceHomeAway` in `src/sim/schedule/continental.ts` must orient multigraph edges by unique `edge.index` so every club still gets 4 home and 4 away games without throwing.
2. **16-club Domestic Cup (`teamCount === 16`, e.g., Belgium, Egypt, Morocco):** When `clubIds.length === 16`, `prelimMatches = 16 - 16 = 0`. `initializeDomesticCups` in `src/sim/schedule/cup.ts` must start directly at `round_of_16` (Week 14) instead of scheduling an empty `preliminary` stage in Week 2 that would stall cup progression.
3. **12-club Domestic Cup (`teamCount === 12`, e.g., Scotland, Colombia, Chile, Uruguay, Costa Rica, South Korea, Australia, Vietnam, South Africa, Algeria, New Zealand, Fiji):** When `clubIds.length === 12`, the target bracket power-of-two is `8` (`prelimMatches = 4`), so Week 2 `preliminary` winners + 4 byes must advance to `quarter_final` (Week 24), not `round_of_32`.
4. **Tier-1 Leagues without a Tier-2 Pair:** `zoneFor` in `src/features/competitions/CompetitionPage.tsx` and `applyPromotionRelegation` in `src/sim/season/promotion.ts` must only relegate clubs from the 5 leagues present in `DOMESTIC_PAIRS`.
5. **Non-UEFA Youth League Lineups:** `simulateFixture` in `src/sim/season/advance.ts` must check `state.competitions[fixture.competitionId]?.type === 'youth'` rather than hardcoding `'competition:uefa-youth-league'`, so all 6 continental youth leagues field U19 squads exclusively.

---

### Task 1: Expand Name Pools, `FOOTBALL_POWERS`, and Global Referee Generation (`150` Referees)

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Modify: `src/domain/constants.ts:34-41`
- Modify: `src/sim/generation/referees.ts:16-60`
- Modify: `src/sim/generation/world.ts:29`
- Test: `src/data/countries.test.ts`
- Test: `src/sim/generation/referees.test.ts`
- Test: `src/sim/generation/world.test.ts`

**Interfaces:**
- Consumes: `CountryId`, `NamePool`, `Referee` from `src/domain/types.ts`
- Produces:
  - `FOOTBALL_POWERS` containing 39 `CountryId`s (all 29 league nations + 10 additional powers)
  - `NamePool` entries in `src/data/seed/name-pools.json` for `country:sco`, `country:tur`, `country:crc`, `country:ksa`, `country:aus`, `country:vie`, `country:rsa`, `country:nzl`, `country:fij`
  - `REFEREE_COUNT = 150` in `src/sim/generation/world.ts`, with `generateReferees` guaranteeing representation across all available `FOOTBALL_POWERS` countries when `count >= countryIds.length`

- [ ] **Step 1: Write the failing tests in `src/data/countries.test.ts` and `src/sim/generation/referees.test.ts`**

Add assertions to `src/data/countries.test.ts` checking that all 39 `FOOTBALL_POWERS` countries exist in `loadNamePools()` with at least 20 first names and 20 last names, and add a test in `src/sim/generation/referees.test.ts` verifying that `generateReferees(150, ...)` produces 150 referees spanning all 6 confederations (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/data/countries.test.ts src/sim/generation/referees.test.ts`
Expected: FAIL because the 9 new countries are missing from `FOOTBALL_POWERS` and `name-pools.json`.

- [ ] **Step 3: Add the 9 new `NamePool` entries to `src/data/seed/name-pools.json`, update `FOOTBALL_POWERS` in `src/domain/constants.ts`, and update `src/sim/generation/referees.ts` & `src/sim/generation/world.ts`**

- Add `country:sco`, `country:tur`, `country:crc`, `country:ksa`, `country:aus`, `country:vie`, `country:rsa`, `country:nzl`, `country:fij` to `FOOTBALL_POWERS` in `src/domain/constants.ts` and `src/data/seed/name-pools.json` (each with $\ge 20$ authentic first names and $\ge 20$ last names).
- In `src/sim/generation/referees.ts`, when `index < countryIds.length`, pick from a shuffled copy of `countryIds[index]` before falling back to `rng.pick(countryIds)` for remaining slots so every football power has at least one referee when `count >= countryIds.length`.
- In `src/sim/generation/world.ts`, set `const REFEREE_COUNT = 150;` and update `src/sim/generation/world.test.ts` referee count assertion to `150`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/data/countries.test.ts src/sim/generation/referees.test.ts`
Expected: PASS

---

### Task 2: Add All 122 Competitions in `src/data/seed/competitions.json` & Download Official Competition Logos

**Files:**
- Modify: `src/data/seed/competitions.json`
- Modify: `src/data/assets-manifest.json`
- Create: `public/assets/competitions/*.svg` (or `.png` where Wikimedia provides PNG)
- Modify: `src/lib/assets.test.ts`

**Interfaces:**
- Produces: All 122 `Competition` entries in `src/data/seed/competitions.json` matching the exact IDs, names, `teamCount`s, `type`s, `countryId`s, `tier`s, `format`s, and `/assets/competitions/...` logo paths defined in Sections 4.1 and 4.2 of the spec.

- [ ] **Step 1: Write the failing test in `src/lib/assets.test.ts`**

Add a test in `src/lib/assets.test.ts` asserting that `loadCompetitions()` has 122 competitions and every competition has a non-null `logo` whose file exists in `public/assets/competitions/` and whose key exists in `assets-manifest.json` with an `https://upload.wikimedia.org/` URL.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/assets.test.ts`
Expected: FAIL (`expected 25 to have length 122`).

- [ ] **Step 3: Populate `src/data/seed/competitions.json`, download real Wikimedia logos into `public/assets/competitions/`, and update `src/data/assets-manifest.json`**

Add the 97 new competition entries (24 new Tier-1 leagues, 24 new domestic cups, 24 new domestic super cups, and 25 new continental C1/C2/C3/Super Cup/Youth League competitions across `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) to `src/data/seed/competitions.json`, download their real Wikimedia logos, and record their source URLs in `src/data/assets-manifest.json`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/assets.test.ts`
Expected: PASS

---

### Task 3: Add Real Club Seed Files & Official Wikimedia Logos for 5 New UEFA Leagues (`por`, `ned`, `bel`, `sco`, `tur` — 82 Clubs)

**Files:**
- Create: `src/data/seed/clubs/por-primeira-liga.json` (18 clubs)
- Create: `src/data/seed/clubs/ned-eredivisie.json` (18 clubs)
- Create: `src/data/seed/clubs/bel-pro-league.json` (16 clubs)
- Create: `src/data/seed/clubs/sco-premiership.json` (12 clubs)
- Create: `src/data/seed/clubs/tur-super-lig.json` (18 clubs)
- Create: `public/assets/clubs/{por,ned,bel,sco,tur}-*.svg`
- Modify: `src/data/assets-manifest.json`

**Interfaces:**
- Produces: 82 real UEFA clubs (`club:por-*`, `club:ned-*`, `club:bel-*`, `club:sco-*`, `club:tur-*`) automatically loaded by `loadClubs()` via `import.meta.glob('./seed/clubs/*.json')`, with local logos on disk and Wikimedia source URLs in `src/data/assets-manifest.json`.

- [ ] **Step 1: Create the 5 UEFA club seed JSON files and download their 82 official Wikimedia crests**

Populate `por-primeira-liga.json` (18), `ned-eredivisie.json` (18), `bel-pro-league.json` (16), `sco-premiership.json` (12), and `tur-super-lig.json` (18) with real 2024/25–2025/26 clubs, stadiums, capacities, founding years, colors, reputations, and budgets. Download each club's official crest from Wikimedia into `public/assets/clubs/` and record its URL in `src/data/assets-manifest.json`.

- [ ] **Step 2: Verify all 82 new UEFA club logos exist on disk and in `assets-manifest.json`**

Run a quick Node verification command or `npx vitest run src/data/clubs.test.ts` after Task 5 updates the total count.

---

### Task 4: Add Real Club Seed Files & Official Wikimedia Logos for CONMEBOL & CONCACAF (`bra`, `arg`, `col`, `chi`, `uru`, `usa`, `mex`, `crc` — 124 Clubs)

**Files:**
- Create: `src/data/seed/clubs/bra-serie-a.json` (20 clubs)
- Create: `src/data/seed/clubs/arg-primera-division.json` (20 clubs)
- Create: `src/data/seed/clubs/col-primera-a.json` (12 clubs)
- Create: `src/data/seed/clubs/chi-primera-division.json` (12 clubs)
- Create: `src/data/seed/clubs/uru-primera-division.json` (12 clubs)
- Create: `src/data/seed/clubs/usa-mls.json` (18 clubs)
- Create: `src/data/seed/clubs/mex-liga-mx.json` (18 clubs)
- Create: `src/data/seed/clubs/crc-liga-fpd.json` (12 clubs)
- Create: `public/assets/clubs/{bra,arg,col,chi,uru,usa,mex,crc}-*.svg`
- Modify: `src/data/assets-manifest.json`

**Interfaces:**
- Produces: 76 real CONMEBOL clubs and 48 real CONCACAF clubs (124 total) with local Wikimedia crests and manifest URLs.

- [ ] **Step 1: Create the 8 Americas club seed JSON files and download their 124 official Wikimedia crests**

Populate all 8 JSON files with real clubs, download their official Wikimedia crests into `public/assets/clubs/`, and add their source URLs to `src/data/assets-manifest.json`.

---

### Task 5: Add Real Club Seed Files & Official Wikimedia Logos for AFC, CAF & OFC (`jpn`, `kor`, `ksa`, `aus`, `vie`, `egy`, `mar`, `rsa`, `alg`, `nzl`, `fij` — 152 Clubs) & Update `clubs.test.ts`

**Files:**
- Create: `src/data/seed/clubs/jpn-j1-league.json` (18 clubs)
- Create: `src/data/seed/clubs/kor-k-league-1.json` (12 clubs)
- Create: `src/data/seed/clubs/ksa-pro-league.json` (18 clubs)
- Create: `src/data/seed/clubs/aus-a-league.json` (12 clubs)
- Create: `src/data/seed/clubs/vie-v-league-1.json` (12 clubs)
- Create: `src/data/seed/clubs/egy-premier-league.json` (16 clubs)
- Create: `src/data/seed/clubs/mar-botola-pro.json` (16 clubs)
- Create: `src/data/seed/clubs/rsa-premiership.json` (12 clubs)
- Create: `src/data/seed/clubs/alg-ligue-1.json` (12 clubs)
- Create: `src/data/seed/clubs/nzl-national-league.json` (12 clubs)
- Create: `src/data/seed/clubs/fij-premier-league.json` (12 clubs)
- Create: `public/assets/clubs/{jpn,kor,ksa,aus,vie,egy,mar,rsa,alg,nzl,fij}-*.svg`
- Modify: `src/data/assets-manifest.json`
- Modify: `src/data/clubs.test.ts`

**Interfaces:**
- Produces: 72 AFC clubs, 56 CAF clubs, and 24 OFC clubs (total 556 clubs across 34 leagues and 122 competitions) verified by `src/data/clubs.test.ts`.

- [ ] **Step 1: Update `src/data/clubs.test.ts` for 122 competitions and 556 clubs**

Update `src/data/clubs.test.ts` to assert 122 competitions, 556 unique clubs (454 Tier-1 + 102 Tier-2), exact club counts matching `competition.teamCount` for all 34 domestic leagues, and valid local logo files + `https://` Wikimedia manifest URLs for all 556 clubs and 122 competitions.

- [ ] **Step 2: Create the 11 AFC/CAF/OFC club seed JSON files and download their 152 official Wikimedia crests**

Populate all 11 JSON files, download their official Wikimedia crests into `public/assets/clubs/`, and record their URLs in `src/data/assets-manifest.json`.

- [ ] **Step 3: Run `src/data/clubs.test.ts` to verify all 556 clubs and 122 competitions pass**

Run: `npx vitest run src/data/clubs.test.ts`
Expected: PASS

---

### Task 6: Generalize Domestic League Calendar, Domestic Knockout Cups & Super Cups for All 29 Nations and 6 Confederations

**Files:**
- Modify: `src/sim/schedule/calendar.ts:28-43`
- Modify: `src/sim/schedule/domestic.ts:21-30`
- Modify: `src/sim/schedule/cup.ts:14-177`
- Modify: `src/sim/schedule/supercup.ts:12-179`
- Test: `src/sim/schedule/calendar.test.ts`
- Test: `src/sim/schedule/domestic.test.ts`
- Test: `src/sim/schedule/cup.test.ts`
- Test: `src/sim/schedule/supercup.test.ts`

**Interfaces:**
- Produces:
  - `buildDomesticSlots(competitionId, seasonYear, roundCount)` supporting `roundCount` of `22` (12 teams), `30` (16 teams), `34` (18 teams), `38` (20 teams, including `bra-serie-a` and `arg-primera-division`), `42` (22 teams), and `46` (24 teams).
  - `DOMESTIC_CUPS` containing all 29 domestic cups; `initializeDomesticCups` and `advanceDomesticCups` supporting bracket targets $B \in \{32, 16, 8\}$ (including $C = 16$ starting directly at `round_of_16` in Week 14 and $C = 12$ advancing from `preliminary` in Week 2 to `quarter_final` in Week 24).
  - `DOMESTIC_SUPER_CUPS` (29), `CONTINENTAL_SUPER_CUPS` (6), `ALL_SUPER_CUPS` (35), ` initializeSuperCups`, and `advanceSuperCups` handling all 35 super cups in Week 1.

- [ ] **Step 1: Write failing tests in `domestic.test.ts`, `cup.test.ts`, and `supercup.test.ts`**

Add tests for:
- `buildDomesticSlots` with 22 rounds (12 clubs), 30 rounds (16 clubs), and 38 rounds (`competition:bra-serie-a`, `competition:arg-primera-division`).
- `initializeDomesticCups` and `advanceDomesticCups` for a 16-club country (starts at `round_of_16` Week 14, no Week 2 `preliminary`) and a 12-club country (4 `preliminary` ties in Week 2 + 4 byes $\to$ 8 clubs in `quarter_final` Week 24).
- `initializeSuperCups` and `advanceSuperCups` scheduling and completing all 35 super cups (29 domestic + 6 continental) in Week 1.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/schedule/calendar.test.ts src/sim/schedule/domestic.test.ts src/sim/schedule/cup.test.ts src/sim/schedule/supercup.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement generalized scheduling in `calendar.ts`, `domestic.ts`, `cup.ts`, and `supercup.ts`**

- In `calendar.ts`: add `[4, 8, 12, 16]` midweek weeks for `competition:bra-serie-a` and `competition:arg-primera-division`.
- In `domestic.ts`: when `roundCount < SEASON_WEEKS`, slice the first `roundCount` weekend slots (`slots.slice(0, roundCount)`) before mapping dates.
- In `cup.ts`: derive `DOMESTIC_CUPS` from all 29 domestic cup IDs; compute `targetBracket = clubIds.length >= 32 ? 32 : clubIds.length >= 16 ? 16 : 8` and `firstBracketStage = targetBracket === 32 ? 'round_of_32' : targetBracket === 16 ? 'round_of_16' : 'quarter_final'`. If `clubIds.length === targetBracket`, schedule `firstBracketStage` directly at `CUP_STAGE_WEEKS[firstBracketStage]`; otherwise schedule `preliminary` at Week 2 and advance `byeClubs + winners` to `firstBracketStage` after Week 2.
- In `supercup.ts`: include all 29 domestic super cups and all 6 continental super cups (`uefa-super-cup`, `conmebol-recopa`, `concacaf-super-cup`, `afc-super-cup`, `caf-super-cup`, `ofc-super-cup`). In Season 1 (when `!previousSeason`), use `SEASON_1_SUPER_CUP_PAIRS[cupId]` if defined, otherwise pick the top 2 clubs by reputation in that country (for domestic super cups) or in that confederation (for continental super cups).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/schedule/calendar.test.ts src/sim/schedule/domestic.test.ts src/sim/schedule/cup.test.ts src/sim/schedule/supercup.test.ts`
Expected: PASS

---

### Task 7: Generalize Continental League Phase, Knockout Progression & U19 Youth Leagues for All 6 Confederations

**Files:**
- Modify: `src/sim/schedule/continental.ts`
- Modify: `src/sim/season/continentalProgression.ts`
- Modify: `src/sim/schedule/youth.ts`
- Modify: `src/sim/season/advance.ts:54`
- Modify: `src/sim/generation/world.ts:113-117`
- Test: `src/sim/schedule/continental.test.ts`
- Test: `src/sim/season/continentalProgression.test.ts`
- Test: `src/sim/schedule/youth.test.ts`

**Interfaces:**
- Produces:
  - `CONFEDERATION_COMPETITIONS` and `ALL_CONTINENTAL_COMPETITIONS` (18 competitions: 6× C1, 6× C2, 6× C3) in `src/sim/schedule/continental.ts`
  - `selectConfederationClubs(confederation, input)` & `selectEuropeanClubs(input)` producing disjoint `{ c1, c2, c3 }` (and `{ ucl, uel, uecl }` alias for UEFA) of sizes `36/36/36` (UEFA), `24/24/24` (CONMEBOL, AFC), `16/16/16` (CONCACAF, CAF), and `8/8/8` (OFC)
  - `generateContinentalLeaguePhase` supporting `clubIds.length` in `{36, 24, 16, 8}` with 8 balanced League Phase rounds (4 home, 4 away)
  - `advanceContinentalStages` in `src/sim/season/continentalProgression.ts` progressing all 18 continental competitions according to `teamCount` (`>= 24`: top 8 to R16 + 9..24 playoff; `16`: top 4 to QF + 5..12 playoff; `8`: top 4 to SF at Week 17)
  - `YOUTH_LEAGUES` (6 competitions) in `src/sim/schedule/youth.ts` initialized and advanced by `initializeYouthLeague` and `advanceYouthLeague` (`32` clubs from `round_of_32` Week 4; `16` clubs from `round_of_16` Week 8; `8` clubs from `quarter_final` Week 14), with `simulateFixture` in `src/sim/season/advance.ts` using `state.competitions[fixture.competitionId]?.type === 'youth'`

- [ ] **Step 1: Write failing tests in `continental.test.ts`, `continentalProgression.test.ts`, and `youth.test.ts`**

Add tests verifying:
- `initializeContinentalCompetitions` populates all 18 continental competitions across all 6 confederations with strictly disjoint clubs per confederation (`36` UEFA, `24` CONMEBOL/AFC, `16` CONCACAF/CAF, `8` OFC) and 4 home / 4 away League Phase fixtures per club (including 8-club OFC).
- `advanceContinentalStages` advances 36-club, 24-club, 16-club, and 8-club continental tournaments from `league_phase` through `final` to `complete`.
- `initializeYouthLeague` and `advanceYouthLeague` initialize and progress all 6 continental youth leagues (`32`, `16`, and `8` clubs) to `complete` using only `u19` players.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/schedule/continental.test.ts src/sim/season/continentalProgression.test.ts src/sim/schedule/youth.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement multi-confederation logic in `continental.ts`, `continentalProgression.ts`, `youth.ts`, `advance.ts`, and `world.ts`**

- Implement the 6-confederation slot tables and `generateContinentalLeaguePhase` in `src/sim/schedule/continental.ts`.
- Update `src/sim/season/continentalProgression.ts` to support `teamCount` of `36`, `24`, `16`, and `8` across all 18 continental competitions.
- Update `src/sim/schedule/youth.ts` to initialize and progress all 6 youth leagues (`32`, `16`, and `8` clubs).
- Update `src/sim/season/advance.ts` line 54 to `const isYouth = state.competitions[fixture.competitionId]?.type === 'youth';`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/schedule/continental.test.ts src/sim/season/continentalProgression.test.ts src/sim/schedule/youth.test.ts`
Expected: PASS

---

### Task 8: Update Competitions UI (`CompetitionsPage.tsx`, `CompetitionPage.tsx`) & Full-Career Integration Verification

**Files:**
- Modify: `src/features/competitions/CompetitionsPage.tsx`
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Modify: `src/features/competitions/CompetitionsPage.test.tsx`
- Modify: `src/features/competitions/CompetitionPage.test.tsx`
- Modify: `src/sim/generation/world.test.ts`
- Modify: `src/test/fullCareer.test.ts`

**Interfaces:**
- Produces:
  - Global 6-confederation labels and descriptions in `CompetitionsPage.tsx` and `CompetitionPage.tsx`
  - Accurate `zoneFor` badges in `CompetitionPage.tsx` (relegation zone only shown for Tier-1 leagues present in `DOMESTIC_PAIRS`; `Continental places` shown for Tier-1 leagues)
  - Full-career end-to-end test passing across a complete 34-week regular season + 8-week off-season + rollover + export/import

- [ ] **Step 1: Update `CompetitionsPage.tsx` and `CompetitionPage.tsx` and their unit tests**

- In `CompetitionPage.tsx`:
  - Import `DOMESTIC_PAIRS` from `../../sim/season/promotion` and only return `{ label: 'Relegation', tone: 'danger' }` in `zoneFor` when `DOMESTIC_PAIRS.some(([topId]) => topId === competition.id)`.
  - Derive confederation label from `competition.id` prefix (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) when `competition.countryId === null`.
- In `CompetitionsPage.tsx`: keep clear grouping and descriptions covering all 6 confederations.

- [ ] **Step 2: Update `src/sim/generation/world.test.ts` and `src/test/fullCareer.test.ts` for the expanded global world**

Update expected club/competition/fixture/referee counts in `world.test.ts` and `fullCareer.test.ts`, and verify all 6 confederation C1/C2/C3/Super Cup/Youth League champions are crowned.

- [ ] **Step 3: Run full test suite, typecheck, lint, and build**

Run: `npm test && npm run typecheck && npm run lint && npm run build`
Expected: All tests pass, zero TypeScript or ESLint errors, clean production build.
