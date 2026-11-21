# Foreign Origin Diversity, Curated Non-League Nations & Naturalized Realism — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand curated name pools with 46 notable non-league FIFA nations, enforce strict FIFA-ranking recruitment tiers with an exact 20% non-league foreign share at mid/lower clubs (0% outside-top-100 at elite/strong clubs), and calibrate naturalized player generation so ~30–40% of clubs carry naturalized players (3–5 at mid-tier clubs) while 60–70% carry zero.

**Architecture:** Add 46 authentic `NamePool` entries to `src/data/seed/name-pools.json` (total 128). Extend `ForeignOriginInput` with optional `leagueCountryIds` (defaulting to the 82 seeded league nations from `loadCompetitions()`, passed dynamically from `world.ts`, `editor.ts`, and `lifecycle.ts`) and split `mid`/`lower` origins into explicit 80% league / 20% non-league weighted pools using tier-calibrated FIFA rank weights. Replace the binary `0 | 1` naturalized roll in `src/sim/generation/players.ts` with tier-specific club probabilities and count ranges.

**Tech Stack:** TypeScript, Vitest, Vite, JSON seed data.

**Spec:** `docs/superpowers/specs/2026-11-20-foreign-origins-naturalized-realism-design.md`

## Global Constraints

- Curated non-league scope is exactly **46** nations (16 UEFA, 12 CAF, 10 AFC, 6 CONCACAF, 2 OFC; 24 Top-100 + 22 Outside-100), raising `name-pools.json` from 82 to **128** pools, each with ≥ 24 unique `firstNames` and ≥ 24 unique `lastNames`.
- `elite` (`rep >= 85`) and `strong` (`rep 75–84`) clubs have **0%** outside-top-100 (`fifaRank > 100`) foreign or naturalized origins (no Fiji-at-Bayern edge case).
- `mid` (`rep 60–74`) and `lower` (`rep < 60`) clubs allocate **20%** of foreign origin weight to non-league nations and **80%** to league nations.
- Naturalized players appear in **30–40%** of clubs overall (so **60–70% of clubs have 0** naturalized players; never enforce ≥ 1 per club). Triggered `mid` clubs receive **3–5** senior naturalized players; `strong` receive **1–3**; `elite` receive **1–2**; `lower` (`rep 50–59`) receive **1–3** and `lower` (`rep < 50`) receive **1–2**.
- Preserve `WeakMap` memoization in `foreignOrigins.ts` so `createNewGame` stays < 2.5s and `advanceWeek` stays < 1.5s.

## Review Focus

- **CONMEBOL mid/lower clubs (0 regional non-league nations):** All 10 CONMEBOL countries already have leagues; the 20% non-league bucket must redistribute cleanly to global non-league nations (`rank <= 145` for `mid`, all ranks for `lower`) rather than dropping to 0%.
- **Synthetic/partial `namePools` in unit tests:** When `namePools` has no non-league nations (or only non-league nations), `foreignOriginChoices` must fall back cleanly to the non-empty side without `NaN` weights or empty results.
- **Dynamic custom leagues in World Editor:** Passing live `leagueCountryIds` from `state.competitions` ensures creating a league for one of the 46 non-league countries immediately reclassifies it as a league nation.
- **No duplicate `CountryId` entries in `foreignOriginChoices`:** Every country must appear at most once in the returned weighted array across all tiers and confederations.
- **Referees coverage across 128 pools:** `generateReferees(240)` must cover all 128 pool nations and preserve FIFA-rank band monotonicity.

---

### Task 1: Add 46 Curated Non-League Name Pools (`name-pools.json`)

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Test: `src/data/countries.test.ts`, `src/sim/generation/referees.test.ts`

**Interfaces:**
- Produces: 128 authentic `NamePool` records in `src/data/seed/name-pools.json` (82 domestic-league nations + 46 curated non-league nations).

- [ ] **Step 1: Update failing expectations in `src/data/countries.test.ts` and `src/sim/generation/referees.test.ts`**
  - Update pool count expectation from `82` to `128`, assert all 82 domestic nations + all 46 curated non-league nations exist in `loadNamePools()`, and verify every one of the 46 new pools has ≥ 24 unique `firstNames` and ≥ 24 unique `lastNames`.
  - Update `referees.test.ts` to assert `poolCountryIds` has length `128` and `refCountries.size` is `128`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/data/countries.test.ts src/sim/generation/referees.test.ts`
  - Expected: FAIL (`expected 82 to be 128`).
- [ ] **Step 3: Append 46 authentic non-league `NamePool` entries to `src/data/seed/name-pools.json`**
  - UEFA (16): `wal`, `svk`, `svn`, `irl`, `bih`, `nir`, `alb`, `mkd`, `isl`, `geo`, `fin`, `mne`, `bul`, `arm`, `kaz`, `est`.
  - CAF (12): `bfa`, `cpv`, `gui`, `gab`, `uga`, `ben`, `zam`, `mad`, `gam`, `ken`, `tog`, `zim`.
  - AFC (10): `syr`, `ple`, `bhr`, `tjk`, `kgz`, `lbn`, `phi`, `ind`, `sgp`, `mya`.
  - CONCACAF (6): `sur`, `dom`, `nca`, `guy`, `pur`, `cub`.
  - OFC (2): `van`, `sam`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/data/countries.test.ts src/sim/generation/referees.test.ts src/sim/generation/names.test.ts`
  - Expected: PASS.

---

### Task 2: Tier-Calibrated Foreign Origins & 20% Non-League Bucket (`foreignOrigins.ts`)

**Files:**
- Modify: `src/sim/generation/foreignOrigins.ts`
- Modify: `src/sim/generation/players.ts`, `src/sim/generation/staff.ts`, `src/sim/generation/world.ts`, `src/sim/editor.ts`, `src/sim/season/lifecycle.ts` (propagate optional `leagueCountryIds`)
- Test: `src/sim/generation/foreignOrigins.test.ts`

**Interfaces:**
- Consumes: `loadCompetitions()` from `src/data/seedData.ts`, 128 pools from Task 1.
- Produces:
  - `export interface ForeignOriginInput { club: Club; countries: Record<CountryId, Country>; namePools: Record<CountryId, NamePool>; leagueCountryIds?: ReadonlySet<CountryId>; }`
  - `export function fifaRankWeight(rank: number | null | undefined, tier?: RecruitmentTier): number`
  - `export function getLeagueCountryIds(competitions: Record<CompetitionId, Competition> | readonly Competition[]): ReadonlySet<CountryId>`
  - `export function foreignOriginChoices(input: ForeignOriginInput): Array<{ value: CountryId; weight: number }>`

- [ ] **Step 1: Write/update tests in `src/sim/generation/foreignOrigins.test.ts`**
  - Elite (`club:ger-bayern-munich`) and strong clubs have **0%** outside-top-100 (`fifaRank > 100`) weight — Fiji (`country:fij`) has 0 weight and never appears across 10,000 draws.
  - Mid clubs (UEFA, AFC, CONMEBOL, OFC) allocate **~20%** (`0.18–0.22`) of foreign weight to non-league nations (including CONMEBOL fallback to global non-league `rank <= 145`) and **~80%** to league nations, with elevated visibility for less-popular league nations (`rank > 50` and regional `rank > 100`).
  - Lower clubs (AFC, OFC, CONMEBOL) allocate **~20%** (`0.18–0.22`) to non-league nations and **~80%** to league nations (including global outside-top-100 league nations).
  - Partial/synthetic `namePools` (no non-league pools or custom `leagueCountryIds` overriding a nation) handle fallback and dynamic Editor classification without duplicates or `NaN`.
- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run src/sim/generation/foreignOrigins.test.ts`
  - Expected: FAIL on new 0% elite cutoff and 20% non-league share assertions.
- [ ] **Step 3: Implement tier-calibrated `foreignOrigins.ts` and wire `leagueCountryIds`**
  - Implement `fifaRankWeight(rank, tier)` with tier-specific curves from spec §4.2, cached default seeded `leagueCountryIds` (from `loadCompetitions()`), nested `WeakMap` cache keyed by `(countries, namePools, leagueCountryIds)` -> `${club.countryId}:${tier}`, strict `<= 100` cutoff for `elite`/`strong`, and explicit `80% / 20%` league vs. non-league split for `mid`/`lower`.
  - Pass `leagueCountryIds` through `PlayerGenerationInput`, `StaffGenerationInput`, `world.ts`, `editor.ts`, and `lifecycle.ts`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/sim/generation/foreignOrigins.test.ts src/sim/generation/staff.test.ts`
  - Expected: PASS.

---

### Task 3: Realistic Naturalized Player Distribution (`players.ts`)

**Files:**
- Modify: `src/sim/generation/players.ts`
- Test: `src/sim/generation/players.test.ts`

**Interfaces:**
- Consumes: `foreignOriginChoices` with `leagueCountryIds` from Task 2.
- Produces: Updated `generateSquad` and `generateYouthSquad` honoring spec §4.3 probabilities and count ranges.

- [ ] **Step 1: Update tests in `src/sim/generation/players.test.ts`**
  - Elite clubs (Bayern Munich): 100% of foreign and naturalized players are FIFA Top-100 (0 outside-top-100).
  - Tier naturalized count bounds when triggered: `elite` `0` or `1–2`, `strong` `0` or `1–3`, `mid` `0` or `3–5`, `lower (50–59)` `0` or `1–3`, `lower (< 50)` `0` or `1–2`.
  - Club-level frequency test across a representative sample of all tiers (including developing domestic `rep < 50` clubs): **28%–42%** of senior squads have naturalized players (meaning **58%–72%** have exactly **0** naturalized players — proving no club is forced to have ≥ 1).
  - Non-league foreign share across mid & lower clubs statistically lands near **20%** (`15%–25%`).
- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run src/sim/generation/players.test.ts`
  - Expected: FAIL on new naturalized frequency/count and non-league share assertions.
- [ ] **Step 3: Implement naturalized probability + count range in `src/sim/generation/players.ts`**
  - Replace `SENIOR_NATURALIZED_CHANCE` / `YOUTH_NATURALIZED_CHANCE` and `rollNaturalized` with tier-specific `{ chance, min, max }` tables matching spec §4.3 (including `lower < 50` at `32%`, `1–2`).
- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run src/sim/generation/players.test.ts`
  - Expected: PASS.

---

### Task 4: Golden Master Update & Full Verification

**Files:**
- Modify: `src/test/simulationGolden.test.ts` (update deterministic golden hash & byte count if world generation changes)
- Verify: All 76 test files + `npm run build`

- [ ] **Step 1: Update `simulationGolden.test.ts` with new deterministic world hash**
  - Run `npx vitest run src/test/simulationGolden.test.ts` to capture exact deterministic `GOLDEN_BYTES` and `GOLDEN_HASH` after Tasks 1–3, update constants, and confirm pass.
- [ ] **Step 2: Run performance benchmark and full Vitest test suite**
  - Run: `npx vitest run src/test/performance.test.ts` (verify `createNewGame` and `advanceWeek` remain fast).
  - Run: `npx vitest run` (verify 0 failures across all 76 test files).
- [ ] **Step 3: Run production build**
  - Run: `npm run build` (verify `tsc -b && vite build` exits with code 0).
