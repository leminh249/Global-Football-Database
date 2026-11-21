# Global 82-Nation, 6-Continent Tier-2, Continental Qualification & Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand the world from 63 to 82 active football nations (including Top-100 and outside-Top-100 countries), add 17 new Tier-2 leagues across all 6 continents (22 Tier-2 leagues total) with 100% real Wikipedia/Wikimedia club and competition logos, add Wikipedia-based two-legged C1/C2 Continental Qualification rounds (`stage: 'preliminary'`) with loser drop-down across all 6 confederations, and optimize world creation and weekly simulation performance.

**Architecture:** We extend seed data (`name-pools.json`, `competitions.json`, `src/data/seed/clubs/*.json`, `assets-manifest.json`, `public/assets/`) via a deterministic Node asset fetcher against Wikipedia/Wikimedia APIs, update domestic cup/supercup/youth/continental slot tables, add a two-legged Week 1–2 `preliminary` qualification phase in `continental.ts` + `continentalProgression.ts` that transitions into the 8-round `league_phase` at the end of Week 2, and add `WeakMap` lookup caches to `history.ts`, `staff.ts`, and `foreignOrigins.ts` plus unrolled `getOverallRating` in `ratings.ts`.

**Tech Stack:** TypeScript, React 19, Vite, Vitest, Node.js (`fetch` against Wikipedia/Wikimedia MediaWiki API).

**Spec:** `docs/superpowers/specs/2026-11-20-global-tier2-nations-qualification-design.md`

## Global Constraints

- All 288 new clubs (152 Tier-1 across 19 new nations + 136 Tier-2 across 17 new second divisions) and 74 new competitions must use real downloaded logos from Wikipedia/Wikimedia Commons (`https://upload.wikimedia.org/...`), never generated SVG placeholders (`shieldGrad_`, `compGrad_`, `goldGrad_`).
- Every new nation receives full domestic parity: Tier-1 league (`double_round_robin`, 8 clubs), Domestic Cup (`single_elimination`, 8 clubs), and Domestic Super Cup (`single_match_final`, 2 clubs).
- Existing 17 nations gaining a Tier-2 league have their Domestic Cup `teamCount` increased by +8 (to include both Tier-1 and Tier-2 clubs) and automatically participate in seeded promotion/relegation play-offs (`3 up, 3 down`).
- Continental Qualification (`stage: 'preliminary'`) runs in Week 1 (`leg: 1`, Monday) and Week 2 (`leg: 2`, Monday) for C1 and C2 across all 6 confederations; after Week 2 matches complete, C1 winners enter C1 League Phase, C1 losers drop to C2 League Phase, C2 winners enter C2 League Phase, and C2 losers drop to C3 League Phase.
- Combined calendar must have zero date clashes and at least 2 rest days between matches for every club across all 1,210 clubs.

## Review Focus

1. **Club ID overlap between Tier 1 and Tier 2 in the same country:** No Tier-2 club in any of the 17 new second divisions may share an ID or logo path with an existing Tier-1 club in that country.
2. **Calendar rest-day invariant in Week 1 & Week 2:** Clubs playing in C1/C2 Qualification (`preliminary`) on Monday of Weeks 1–2 must have $\ge 2$ days before Wednesday Super Cup / Domestic Cup Preliminary matches and Saturday domestic league matches.
3. **C3 one-club-per-country guarantee after Qualification drop-down:** `c3Direct` ($N - Q_{C2}$) must always retain the first `config.countries.length` clubs of `c3` so every country in the confederation is guaranteed at least one club in C3 even after C2 qualifying winners move up to C2.
4. **UI CompetitionPage during Weeks 1–2 (`preliminary` stage):** `TablePanel` in `CompetitionPage.tsx` must render the `<KnockoutBracket />` and preliminary stage explanation when a continental competition is in `preliminary` stage.
5. **Custom League / World Editor compatibility:** `initializeContinentalCompetitions` and `advanceContinentalStages` must continue to skip custom league clubs and handle partial test worlds gracefully without throwing.

---

### Task 1: Simulation & World Creation Performance Optimizations

**Files:**
- Modify: `src/sim/generation/history.ts`
- Modify: `src/sim/generation/staff.ts`
- Modify: `src/sim/generation/foreignOrigins.ts`
- Modify: `src/domain/ratings.ts`
- Test: `src/test/performance.test.ts`

**Interfaces:**
- Preserves exact signatures and deterministic outputs of `seedPreCareerHistory`, `seedPreCareerStaffHistory`, `foreignOriginChoices`, and `getOverallRating`.

- [ ] **Step 1: Add `WeakMap` club index cache in `src/sim/generation/history.ts` and `src/sim/generation/staff.ts`**
- [ ] **Step 2: Add `WeakMap` memoization per `(countryId, tier)` in `src/sim/generation/foreignOrigins.ts`**
- [ ] **Step 3: Unroll `getOverallRating` in `src/domain/ratings.ts` preserving exact addition order**
- [ ] **Step 4: Run `npx vitest run src/test/performance.test.ts src/sim/generation/history.test.ts src/sim/generation/foreignOrigins.test.ts src/domain/ratings.test.ts` to verify speed and 100% test pass**

---

### Task 2: 18 New Name Pools for 19 New Nations (82 Name Pools Total)

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Modify: `src/data/countries.test.ts`

**Interfaces:**
- Produces: 82 name pools in `src/data/seed/name-pools.json` covering all 82 active league nations (`country:hun`, `country:gre`, `country:srb`, `country:cze`, `country:rou`, `country:cyp`, `country:gua`, `country:slv`, `country:tri`, `country:tha`, `country:chn`, `country:idn`, `country:mas`, `country:tun`, `country:gha`, `country:ang`, `country:tan`, `country:tah`, `country:png`), each with $\ge 24$ unique first names and $\ge 24$ unique last names.

- [ ] **Step 1: Update `src/data/countries.test.ts` to expect 82 name pools covering all 82 domestic league nations**
- [ ] **Step 2: Add the 18 new culturally authentic name pools to `src/data/seed/name-pools.json`**
- [ ] **Step 3: Run `npx vitest run src/data/countries.test.ts src/sim/generation/names.test.ts` and verify pass**

---

### Task 3: Seed Data & Real Wikimedia Logos for 19 New Nations + 17 New Tier-2 Leagues

**Files:**
- Create: `scripts/expansionWave2Data.mjs`
- Create: `scripts/fetchWave2Logos.mjs`
- Modify: `src/data/seed/competitions.json`
- Create: 36 new club JSON files in `src/data/seed/clubs/*.json`
- Modify: `src/data/assets-manifest.json`
- Create: 288 club logos in `public/assets/clubs/` and 74 competition logos in `public/assets/competitions/`
- Modify: `src/data/clubs.test.ts`, `src/lib/assets.test.ts`

**Interfaces:**
- Produces: 298 competitions in `src/data/seed/competitions.json` (82 Tier-1 leagues, 22 Tier-2 leagues, 82 Domestic Cups, 82 Domestic Super Cups, 18 Continental, 6 Continental Super Cups, 6 Youth Leagues) and 1,210 clubs across 104 league files in `src/data/seed/clubs/*.json` (972 Tier-1, 238 Tier-2), all with verified Wikimedia logos on disk and in `assets-manifest.json`.

- [ ] **Step 1: Define the 19 new nations (57 competitions, 152 Tier-1 clubs) and 17 new Tier-2 leagues (17 competitions, 136 Tier-2 clubs) in `scripts/expansionWave2Data.mjs`**
- [ ] **Step 2: Run `scripts/fetchWave2Logos.mjs` to resolve and download 100% real Wikipedia/Wikimedia logos for all 288 new clubs and 74 new competitions, write the 36 new `src/data/seed/clubs/*.json` files, update `src/data/seed/competitions.json` (including +8 cup `teamCount` for the 17 nations gaining Tier 2), and update `src/data/assets-manifest.json`**
- [ ] **Step 3: Update `src/data/clubs.test.ts` and `src/lib/assets.test.ts` for 298 competitions and 1,210 clubs and run `npx vitest run src/data/clubs.test.ts src/lib/assets.test.ts`**

---

### Task 4: Domestic Cup, Super Cup, Continental & Youth Slot Integration

**Files:**
- Modify: `src/sim/schedule/cup.ts`
- Modify: `src/sim/schedule/supercup.ts`
- Modify: `src/sim/schedule/continental.ts`
- Modify: `src/sim/schedule/youth.ts`
- Modify: `src/sim/schedule/cup.test.ts`, `src/sim/schedule/supercup.test.ts`, `src/sim/schedule/youth.test.ts`

**Interfaces:**
- Produces: Updated `DOMESTIC_CUPS` (82 cups), `DOMESTIC_SUPER_CUPS` / `SUPER_CUP_LEAGUES` / `SUPER_CUP_CUPS` (82 domestic super cups), `CONFEDERATION_PYRAMIDS` (82 countries across 6 confederations with balanced C1/C2 slot sums), and `CONFEDERATION_YOUTH_SLOTS` (82 leagues summing to 32/32/32/32/32/16).

- [ ] **Step 1: Add the 19 new Domestic Cups to `DOMESTIC_CUPS` in `src/sim/schedule/cup.ts`**
- [ ] **Step 2: Add the 19 new Domestic Super Cups and mappings to `src/sim/schedule/supercup.ts`**
- [ ] **Step 3: Add the 19 new countries and redistributed C1/C2 slots to `CONFEDERATION_PYRAMIDS` (and `UEFA_SLOTS_EXPANDED`) in `src/sim/schedule/continental.ts`**
- [ ] **Step 4: Update `CONFEDERATION_YOUTH_SLOTS` in `src/sim/schedule/youth.ts` for all 82 leagues**
- [ ] **Step 5: Run `npx vitest run src/sim/schedule/cup.test.ts src/sim/schedule/supercup.test.ts src/sim/schedule/youth.test.ts`**

---

### Task 5: Continental Qualification Rounds (`stage: 'preliminary'`) for C1 & C2 Across All 6 Confederations

**Files:**
- Modify: `src/sim/schedule/continental.ts`
- Modify: `src/sim/season/continentalProgression.ts`
- Modify: `src/features/competitions/CompetitionPage.tsx`
- Modify: `src/features/competitions/CompetitionsPage.tsx`
- Modify: `src/sim/schedule/continental.test.ts`, `src/sim/season/continentalProgression.test.ts`

**Interfaces:**
- Produces:
  - `ConfederationPyramidConfig.qualifyingTies: { c1: number; c2: number }` (`UEFA: { c1: 7, c2: 8 }`, `CONMEBOL: { c1: 4, c2: 4 }`, `CONCACAF: { c1: 4, c2: 4 }`, `AFC: { c1: 4, c2: 4 }`, `CAF: { c1: 4, c2: 2 }`, `OFC: { c1: 2, c2: 2 }`).
  - `splitConfederationQualification(config, selected)` and `generateContinentalQualificationFixtures(...)` in `src/sim/schedule/continental.ts`.
  - Week 1 (`leg: 1`, Monday) and Week 2 (`leg: 2`, Monday) two-legged `preliminary` ties for C1 and C2 in `initializeContinentalCompetitions`, transitioning at Week 2 in `advanceContinentalStages` (`src/sim/season/continentalProgression.ts`) into the 8-round `league_phase` (Weeks 3, 5, 7, 9, 11, 13, 15, 17) with C1 qualifying winners → C1 League Phase, C1 qualifying losers → C2 League Phase, C2 qualifying winners → C2 League Phase, and C2 qualifying losers → C3 League Phase.

- [ ] **Step 1: Add `qualifyingTies`, `splitConfederationQualification`, and `generateContinentalQualificationFixtures` to `src/sim/schedule/continental.ts` and update `initializeContinentalCompetitions`**
- [ ] **Step 2: Update `advanceContinentalStages` in `src/sim/season/continentalProgression.ts` to resolve Week 2 `preliminary` winners and losers and initialize the C1, C2, and C3 League Phases for Week 3**
- [ ] **Step 3: Update `CompetitionPage.tsx` and `CompetitionsPage.tsx` to display `Preliminary round` qualification brackets and updated 82-nation copy**
- [ ] **Step 4: Update and run `npx vitest run src/sim/schedule/continental.test.ts src/sim/season/continentalProgression.test.ts src/features/competitions/CompetitionPage.test.tsx src/features/competitions/CompetitionsPage.test.tsx`**

---

### Task 6: Update World / Career / Golden Master Tests & Full Verification

**Files:**
- Modify: `src/sim/generation/world.test.ts`
- Modify: `src/sim/worker.test.ts`
- Modify: `src/test/fullCareer.test.ts`
- Modify: `src/test/simulationGolden.test.ts`

- [ ] **Step 1: Update world counts and continental stage assertions in `world.test.ts`, `worker.test.ts`, `fullCareer.test.ts`, and `simulationGolden.test.ts`**
- [ ] **Step 2: Run full test suite `npx vitest run` and production build `npm run build`**
