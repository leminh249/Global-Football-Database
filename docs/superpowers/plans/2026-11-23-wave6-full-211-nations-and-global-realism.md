# Wave 6 Full 211-Nation Coverage, Global Realism & 5-Year Residency Naturalization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Tier 1 domestic leagues and cups for all 45 remaining FIFA nations (reaching 211/211 coverage) with real Wikipedia/Wikimedia logos (falling back to national federation crests), calibrate lower-ranked club reputations globally, factor physicality/stamina into global foreign-origin and domestic/foreign player generation, and add 5-year continuous residency naturalization during careers.

**Architecture:** Modularize the work into five clean, testable tasks: (1) Global foreign-origin physicality weight & domestic/foreign squad ratio in `foreignOrigins.ts` + `players.ts`; (2) 5-year residency naturalization in `types.ts`, `history.ts`, `lifecycle.ts`, and `offseason.ts`; (3) Global ceiling-only club reputation calibration script for ranks `>= 95`; (4) Wave 6 data definitions for all 45 missing nations (`scripts/wave6/*`) + logo fetcher with federation fallback (`scripts/fetchWave6Logos.mjs`); (5) Full test suite & WCQ 210-nation balance verification + production build.

**Tech Stack:** TypeScript, React, Vite, Vitest, Node.js ESM scripts (`.mjs`), Wikipedia/Wikimedia REST & Action APIs.

**Spec:** `docs/superpowers/specs/2026-11-23-wave6-full-211-nations-and-global-realism-design.md`

## Global Constraints

- All new `Player` fields (`residencyCountryId`, `residencySeasons`) must be optional for save-game backward compatibility.
- All simulation randomness must use the seeded `Rng`; never use `Math.random()`.
- Initial world-gen pre-naturalized rates (`SENIOR_NATURALIZED` / `YOUTH_NATURALIZED`) in `players.ts` remain unchanged.
- Every Wave 6 nation must have at least 8 clubs (8–12 clubs) so `src/sim/schedule/cup.ts` runs a domestic cup for all 211 nations.
- Every club and competition must have a unique real local logo file in `public/assets/` (real crest or national federation crest fallback) registered in `src/data/assets-manifest.json`.
- `SANCTIONED_COUNTRIES` (Russia) remains excluded from international competitions (210 active WCQ nations).

## Review Focus

- **Empty `nonLeagueCountries` in 211/211 world:** `foreignOrigins.ts` must gracefully normalize `leagueChoices` to 1.0 when `nonLeagueCountries` is empty, and custom World Editor subsets with league-less nations must still hit the 80/20 split.
- **Cap-tied players must never switch via 5-year residency:** A player with `capTiedCountryId` set who spends 5+ seasons abroad must remain ineligible for residency naturalization.
- **Residency streak resets when switching host countries:** Playing 3 seasons in Country A + 2 seasons in Country B must NOT trigger 5-year residency in Country B (counter resets to 1 on country change).
- **Ceiling-only reputation calibration must not inflate low-rep leagues:** Already-calibrated leagues like Fiji (`27–39`) or Solomon Islands (`34–43`) must remain untouched, and no club reputation may drop below `25`.
- **All 210 non-sanctioned FIFA nations activate for WCQ:** Every Wave 6 nation must generate enough healthy domestic players + goalkeepers to become `active: true` and enter WCQ with balanced multi-round groups (CAF `>= 40` -> 10 groups, AFC 46 -> 8 groups, CONCACAF 35 -> 6 groups, OFC 11 -> 2 groups, UEFA 54 -> 10 groups).

---

### Task 1: Global Physicality Weight in `foreignOrigins.ts` & Country-Aware Foreign Ratio in `players.ts`

**Files:**
- Modify: `src/sim/generation/foreignOrigins.ts`
- Modify: `src/sim/generation/players.ts`
- Test: `src/sim/generation/foreignOrigins.test.ts`
- Test: `src/sim/generation/players.test.ts`

**Interfaces:**
- Produces: `export function physicalityWeight(country: Country): number` in `src/sim/generation/foreignOrigins.ts`.
- Modifies: `originWeight(country, tier)` in `foreignOrigins.ts` to multiply by `physicalityWeight(country)`; `generateSquad` in `players.ts` so `rep < 50` clubs in `strength <= 1 && (fifaRank ?? 211) > 160` countries spawn `rng.int(0, 1)` senior foreigners.

- [ ] **Step 1: Write failing tests in `src/sim/generation/foreignOrigins.test.ts` and `src/sim/generation/players.test.ts`**
  - Test `physicalityWeight(country)` returns a higher weight for high-endurance/physical countries (e.g. Senegal/Nigeria/CAF) than lower-endurance/lower-physical countries (e.g. OFC/low-physical), bounded in `[0.75, 1.55]`.
  - Test `foreignOriginChoices` produces higher weight for a physical/high-endurance nation than an otherwise equal-rank, equal-strength nation.
  - Test `foreignOriginChoices` still returns valid normalized weights summing to ~1 when all 211 countries have leagues (`nonLeagueCountries` empty), while still respecting 80/20 when an explicit subset `leagueCountryIds` is passed.
  - Test `generateSquad` for a `rep < 50` club in a `strength: 1, fifaRank > 160` country spawns `0–1` senior foreign players while leaving `SENIOR_NATURALIZED` unchanged.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/sim/generation/foreignOrigins.test.ts src/sim/generation/players.test.ts`
  - Expected: FAIL (`physicalityWeight` not exported).

- [ ] **Step 3: Implement `physicalityWeight` in `src/sim/generation/foreignOrigins.ts` and country-aware low-rep foreign cap in `src/sim/generation/players.ts`**
  - In `foreignOrigins.ts`: import `getCountryAttributeBias`, `getCountryPlaystyleProfile` from `../match/profiles`; implement `physicalityWeight(country)` with `enduranceFactor = clamp(1 + (1.0 - staminaDrainMultiplier) * 1.6, 0.82, 1.30)` and `physicalFactor = clamp(1 + physicalBias * 0.04, 0.86, 1.20)`; multiply into `originWeight`.
  - In `players.ts`: in `case 'lower':` when `club.reputation < 50`, check `const lowDev = clubCountry.strength <= 1 && (clubCountry.fifaRank ?? 211) > 160;` -> `seniorForeignCount = lowDev ? rng.int(0, 1) : rng.int(0, 2);`.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/sim/generation/foreignOrigins.test.ts src/sim/generation/players.test.ts`
  - Expected: PASS.

---

### Task 2: 5-Year Continuous Residency Naturalization

**Files:**
- Modify: `src/domain/types.ts` (add optional `residencyCountryId?: CountryId` and `residencySeasons?: number` on `Player`)
- Modify: `src/sim/generation/history.ts` (seed `residencyCountryId` & `residencySeasons` up to 4 from pre-career `clubHistory`)
- Modify: `src/sim/season/lifecycle.ts` (export `processResidencyNaturalization(state: GameState, rng: Rng): number`)
- Modify: `src/sim/season/offseason.ts` (invoke `processResidencyNaturalization` during season rollover before next season's `refreshNationalTeamSquads`)
- Test: `src/sim/season/lifecycle.test.ts`

**Interfaces:**
- Produces: `export function processResidencyNaturalization(state: GameState, rng: Rng): number` in `src/sim/season/lifecycle.ts` (returns count of newly naturalized players).
- Consumes: `Player.residencyCountryId`, `Player.residencySeasons`, `Player.capTiedCountryId`, `Player.naturalized`, `getAge`, `getOverallRating`.

- [ ] **Step 1: Write failing tests in `src/sim/season/lifecycle.test.ts`**
  - Test player spending 5 continuous seasons at clubs in a foreign country (e.g., Brazilian player in Vietnam) aged `>= 21` becomes eligible and can naturalize (`naturalized: true`, `nationalityId: hostCountryId`, `secondNationalityId: originalNationalityId`, `birthCountryId` unchanged, residency fields cleared).
  - Test player with `capTiedCountryId` set NEVER naturalizes even after 5+ seasons.
  - Test player who moves from Country A (3 seasons) to Country B resets `residencySeasons` to 1 and does NOT naturalize in year 5 total.
  - Test player aged `< 21` or with `< 5` seasons does not naturalize.
  - Test deterministic seeded RNG produces both acceptances and rejections across a batch of eligible players (confirming random choice rather than 100% forced naturalization).

- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run src/sim/season/lifecycle.test.ts`
  - Expected: FAIL (`processResidencyNaturalization` not defined).

- [ ] **Step 3: Implement residency tracking and `processResidencyNaturalization`**
  - Add optional `residencyCountryId?: CountryId; residencySeasons?: number;` to `Player` in `src/domain/types.ts`.
  - In `src/sim/generation/history.ts`, after seeding `clubHistory` for a foreign non-naturalized player, count consecutive recent seasons in `club.countryId` and set `residencyCountryId` + `residencySeasons = Math.min(4, count)` when `count > 0`.
  - Implement `processResidencyNaturalization(state, rng)` in `src/sim/season/lifecycle.ts` and hook it into season rollover in `src/sim/season/offseason.ts` right alongside `developPlayers` / `processRetirements`.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/sim/season/lifecycle.test.ts src/sim/season/offseason.test.ts`
  - Expected: PASS.

---

### Task 3: Global Ceiling-Only Club Reputation Calibration (`fifaRank >= 95`)

**Files:**
- Create: `scripts/calibrateReputations.mjs`
- Modify: `src/data/seed/clubs/*.json` (only leagues with `fifaRank >= 95` whose `maxRep` exceeds the ceiling)
- Test: `src/data/clubs.test.ts`, `src/sim/generation/players.test.ts`

**Interfaces:**
- Ceiling function:
  - `rank 95–125`: base `56`
  - `rank 126–155`: base `48`
  - `rank 156–185`: base `42`
  - `rank 186–211`: base `36`
  - `+6` bonus if `country.strength >= 2`.
- Ceiling-only: if `maxRep <= ceiling`, leave league untouched (preserves Fiji `27–39`, Solomon Islands `34–43`, etc.). Otherwise linearly scale club reputations down so `newMax = ceiling`, floor `>= 25`, and scale `transferBudget` / `wageBudget` proportionally.

- [ ] **Step 1: Write and run `scripts/calibrateReputations.mjs`**
  - Run: `node scripts/calibrateReputations.mjs`
  - Inspect stdout report of adjusted leagues and confirm Fiji / Solomon Islands / top-94 leagues are untouched and no club rep `< 25`.

- [ ] **Step 2: Run data and player tests**
  - Run: `npx vitest run src/data/clubs.test.ts src/sim/generation/players.test.ts`
  - Update any outdated club-specific reputation expectations if needed and verify PASS.

---

### Task 4: Wave 6 — Add All 45 Missing FIFA Nations + Real Logos & Federation Crest Fallback

**Files:**
- Create: `scripts/wave6/uefa.mjs` (3 nations: `and`, `gib`, `lie`)
- Create: `scripts/wave6/ofc.mjs` (3 nations: `asa`, `cok`, `tga`)
- Create: `scripts/wave6/concacaf.mjs` (11 nations: `lca`, `vin`, `msr`, `aru`, `dma`, `cay`, `tca`, `vir`, `bah`, `vgb`, `aia`)
- Create: `scripts/wave6/afc.mjs` (12 nations: `yem`, `tpe`, `cam`, `sri`, `lao`, `mng`, `bhu`, `mac`, `bru`, `pak`, `tls`, `gum`)
- Create: `scripts/wave6/caf.mjs` (16 nations: `sdn`, `tog`, `gnb`, `sle`, `bdi`, `cta`, `lbr`, `les`, `swz`, `mri`, `cha`, `eri`, `stp`, `dji`, `som`, `sey`)
- Create: `scripts/expansionWave6Data.mjs`
- Create: `scripts/fetchWave6Logos.mjs` (adapted from `fetchWave5Logos.mjs`: writes `src/data/seed/clubs/<slug>.json`, appends 90 competitions to `src/data/seed/competitions.json`, fetches real Wikipedia/Wikimedia crests with automatic national federation crest fallback, updates `src/data/assets-manifest.json`)
- Modify: `src/data/seed/competitions.json`, `src/data/assets-manifest.json`, `public/assets/clubs/*`, `public/assets/competitions/*`, `src/data/seed/clubs/*`

- [ ] **Step 1: Author the 5 confederation data modules (`scripts/wave6/*.mjs`) and `scripts/expansionWave6Data.mjs`**
  - Every nation has: Tier 1 league (`>= 8` real clubs, reputations inside the Task 3 rank/strength band), domestic cup (`teamCount` matching league), and `federationWikiTitle`.

- [ ] **Step 2: Create and run `scripts/fetchWave6Logos.mjs`**
  - Run outside sandbox (`BypassSandbox: true` for Wikipedia/Wikimedia network access) so every new league, cup, and club gets a verified real image or national federation crest fallback.
  - Verify 0 missing/invalid assets and 211/211 countries have Tier 1 leagues.

- [ ] **Step 3: Update `src/data/clubs.test.ts` seed count assertions and verify**
  - Run: `npx vitest run src/data/clubs.test.ts src/data/countries.test.ts`
  - Expected: PASS with 211 Tier 1 leagues, 211 domestic cups, and 100% valid local logo files + manifest entries.

---

### Task 5: Full-World Verification (WCQ 210 Nations, Tests, Build)

**Files:**
- Modify: `src/sim/generation/world.test.ts` (update global foreign share & non-league expectations for 211/211 world)
- Modify: `src/sim/international/qualifiers.test.ts` (add/verify full-world WCQ test confirming all 210 non-sanctioned FIFA nations are active and group counts match CAF=10, UEFA=10, AFC=8, CONCACAF=6, OFC=2, CONMEBOL=1)

- [ ] **Step 1: Run full generation and international test suites**
  - Run: `npx vitest run src/sim/generation/ src/sim/international/ src/sim/season/`
  - Fix any snapshot/assertion updates caused by the 211-nation expansion and verify PASS.

- [ ] **Step 2: Run full test suite and production build**
  - Run: `npx vitest run`
  - Run: `npm run build`
  - Expected: All tests PASS and build succeeds with 0 errors.
