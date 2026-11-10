# 34-Nation Full Domestic Parity Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand Global Football Database from 29 to 63 active domestic nations across all 6 confederations by adding 34 new Tier-1 leagues, 34 domestic cups, 34 domestic super cups (102 new competitions, 224 total), 366 real clubs (922 total) with 100% official Wikimedia logos, 25 new culturally authentic name pools (64 total), 240 FIFA-rank weighted referees, a guaranteed C3 continental path for every nation, zero-sum C1/C2 and youth slot redistribution, and a FIFA-ranking-based foreign recruitment model replacing `FOOTBALL_POWERS`.

**Architecture:** 
1. Core domain types and Zod schemas add optional `fifaRank` to `Country`, loaded into `src/data/seed/countries.json` from the 7 October 2026 FIFA ranking snapshot.
2. 25 new authentic name pools in `src/data/seed/name-pools.json` support fictional player/coach/referee generation for all 63 domestic league nations + Ghana.
3. 102 new competitions and 366 clubs across 34 JSON files loaded via existing loaders, with an automated Wikimedia logo fetcher and manifest updater in `scripts/`.
4. Scheduling engines (`continental.ts`, `youth.ts`, `cup.ts`, `supercup.ts`) updated with redistributed C1/C2 and youth quotas and a new C3 one-club-per-country qualification guarantee.
5. Recruitment model in `src/sim/generation/foreignOrigins.ts` rewritten with reputation tiers (Elite, Strong, Mid, Lower), rank bands, and a 0.01% tail for outside-top-100 nations, deprecating `FOOTBALL_POWERS`.
6. Test counts and UI copy updated to match new world totals: 922 clubs, 224 competitions, 45,178 players, 1,844 staff, 240 referees.

**Tech Stack:** TypeScript 5.8, React 19, Vite, Zustand, Zod 3.24, Vitest, Testing Library.

**Spec:** [`docs/superpowers/specs/2026-11-10-thirty-four-nation-expansion-design.md`](file:///d:/global-football-database/docs/superpowers/specs/2026-11-10-thirty-four-nation-expansion-design.md)

## Global Constraints

- **34 new domestic nations (63 total):** UEFA: SUI, CRO, DEN, AUT, NOR, SWE, POL, UKR (8); CONMEBOL: ECU, PAR, VEN, PER, BOL (5); CONCACAF: CAN, PAN, HON, JAM, CUW, HAI (6); AFC: IRN, UZB, QAT, IRQ, UAE, JOR, OMA (7); CAF: SEN, CIV, NGA, COD, CMR, MLI (6); OFC: SOL, NCL (2).
- **102 new competitions (224 total):** 34 Tier-1 double round-robin leagues, 34 single-elimination domestic cups, 34 single-match domestic super cups.
- **366 new clubs (922 total):** Real clubs from the latest top flight of each nation, with real metadata (city, stadium, capacity, founded, colors, tier 1) and calibrated reputation & budgets based on Section 9.2 bands.
- **100% verified Wikipedia/Wikimedia logos:** Every club and competition logo must exist on disk under `public/assets/clubs/` or `public/assets/competitions/` and be recorded in `src/data/assets-manifest.json` with an official Wikimedia URL. No synthetic/AI/fake crests.
- **Fictional names only:** All players, staff, and referees are generated from culturally authentic name pools ($\ge 24$ first names, $\ge 24$ last names).
- **Zero-sum continental sizes:** C1, C2, and C3 team counts stay fixed (UEFA 36, CONMEBOL 24, CONCACAF 16, AFC 24, CAF 16, OFC 8). C1/C2 spots redistributed. C3 adds a one-club-per-country guarantee.
- **Top 100 foreign model:** Elite and Strong clubs draw foreign players exclusively from top-100 FIFA rank nations with a deterministic ~0.01% tail for outside-top-100 countries.
- **Backward compatibility:** `Country.fifaRank` is optional and `SCHEMA_VERSION` remains 1 so older exports parse without errors.

## Review Focus

1. **C3 One-Club-Per-Country Guarantee with Underfilled Leagues:** When a confederation has fewer eligible non-C1/C2 clubs in a country than quota, `selectConfederationClubs` must pick the highest remaining club without failing or producing duplicates.
2. **C1/C2 Sum Consistency:** The redistributed C1/C2 slot maps in `src/sim/schedule/continental.ts` must sum to exactly the confederation's `clubCount` (UEFA 36, CONMEBOL 24, CONCACAF 16, AFC 24, CAF 16, OFC 8).
3. **8-Club and 10-Club Domestic Cup Progressions:** For 8-club leagues (CAN, CUW, SOL), cup starts directly at `quarter_final` (Week 24). For 10-club leagues, prelim (Week 2) has 2 matches (4 teams), 6 byes, advancing 8 teams to `quarter_final` (Week 24). For 12-club leagues, prelim has 4 matches (8 teams), 4 byes, advancing 8 teams to `quarter_final`.
4. **Foreign Recruitment Tail Determinism:** For Elite clubs (reputation $\ge 85$), outside-top-100 countries must not appear in the primary selection pool; their aggregate probability weight must be $\le 0.0002$.
5. **Fixture and Simulation Performance Budget:** The full season with ~15,143 fixtures must complete within `advanceWeek` $< 8$ seconds and full-career $< 120$ seconds.

---

### Task 1: Add `fifaRank` to `Country` Domain Type, Zod Schema, and `countries.json`

**Files:**
- Modify: `src/domain/types.ts:56-64`
- Modify: `src/domain/schema.ts:18-28`
- Modify: `src/data/seed/countries.json`
- Test: `src/data/countries.test.ts`
- Test: `src/domain/schema.test.ts`

**Interfaces:**
- Consumes: `Country` type in `src/domain/types.ts`
- Produces:
  - `fifaRank?: number | null` on `Country`
  - Validation in `countrySchema` allowing `fifaRank` as `z.number().int().min(1).max(300).nullable().optional()`
  - Exact 7 October 2026 FIFA rankings for all 211 countries in `src/data/seed/countries.json` (ranks 1–211 unique; 32/34 new countries in top 100, SOL=152, NCL=156)

- [ ] **Step 1: Write failing tests in `src/data/countries.test.ts`**

Add tests verifying:
- Every country in `loadCountries()` has `fifaRank` defined (a number between 1 and 211, or null).
- All non-null `fifaRank` values are unique.
- The 34 new countries have the exact FIFA ranks listed in Section 7.2 of the design doc.
- Backward compatibility: parsing a country without `fifaRank` with `countrySchema` succeeds.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/data/countries.test.ts`
Expected: FAIL (`fifaRank` undefined on country objects).

- [ ] **Step 3: Update `src/domain/types.ts`, `src/domain/schema.ts`, and populate `fifaRank` in `src/data/seed/countries.json`**

- In `src/domain/types.ts`: add `fifaRank?: number | null;` to `Country`.
- In `src/domain/schema.ts`: add `fifaRank: z.number().int().min(1).max(300).nullable().optional()` to `countrySchema`.
- In `src/data/seed/countries.json`: add `fifaRank` to all 211 country objects matching the 7 October 2026 FIFA ranking table.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/data/countries.test.ts src/domain/schema.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/data/seed/countries.json src/data/countries.test.ts
git commit -m "feat(domain): add fifaRank to Country and seed October 2026 rankings"
```

---

### Task 2: Add 25 New Cultural Name Pools to `src/data/seed/name-pools.json`

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Test: `src/data/countries.test.ts`
- Test: `src/sim/generation/names.test.ts`

**Interfaces:**
- Consumes: `NamePool` from `src/domain/types.ts`
- Produces: 64 total name pools in `src/data/seed/name-pools.json` (39 existing + 25 new: AUT, POL, UKR, ECU, PAR, VEN, PER, BOL, CAN, PAN, HON, JAM, CUW, HAI, IRN, UZB, QAT, IRQ, UAE, JOR, OMA, COD, MLI, SOL, NCL), each with $\ge 24$ first names and $\ge 24$ authentic last names.

- [ ] **Step 1: Write failing tests in `src/data/countries.test.ts`**

Assert that:
- `loadNamePools()` returns exactly 64 pools.
- Every one of the 63 domestic league nations plus Ghana has a valid name pool.
- Each of the 25 new pools has $\ge 24$ first names, $\ge 24$ last names, and non-empty strings.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/data/countries.test.ts`
Expected: FAIL (missing 25 pools, expected length 64).

- [ ] **Step 3: Add the 25 new `NamePool` entries to `src/data/seed/name-pools.json`**

Curate authentic, common first and family names for each of the 25 nations with $\ge 24$ unique first and $\ge 24$ unique last names per pool.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/data/countries.test.ts src/sim/generation/names.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/seed/name-pools.json src/data/countries.test.ts
git commit -m "feat(data): add 25 name pools for 34-nation expansion"
```

---

### Task 3: Add 102 Domestic Competitions (Leagues, Cups, Super Cups) to Seed & Schedule Maps

**Files:**
- Modify: `src/data/seed/competitions.json`
- Modify: `src/sim/schedule/cup.ts`
- Modify: `src/sim/schedule/supercup.ts`
- Test: `src/sim/schedule/cup.test.ts`
- Test: `src/sim/schedule/supercup.test.ts`

**Interfaces:**
- Consumes: `Competition` from `src/domain/types.ts`
- Produces:
  - 102 new competitions in `src/data/seed/competitions.json` (34 leagues, 34 domestic cups, 34 domestic super cups; total 224 competitions).
  - 34 new cup IDs in `DOMESTIC_CUPS` (`src/sim/schedule/cup.ts`).
  - 34 new super cup IDs in `DOMESTIC_SUPER_CUPS`, with league/cup pairings in `SUPER_CUP_LEAGUES` and `SUPER_CUP_CUPS` (`src/sim/schedule/supercup.ts`).
  - Cup round scheduling logic in `cup.ts` supporting 8-team, 10-team, and 12-team brackets smoothly.

- [ ] **Step 1: Write failing tests in `src/sim/schedule/cup.test.ts` and `src/sim/schedule/supercup.test.ts`**

Add tests verifying:
- `DOMESTIC_CUPS` contains all 63 domestic cups.
- `DOMESTIC_SUPER_CUPS` contains all 63 domestic super cups with valid league and cup mappings.
- Cup bracket generation handles 8 teams (starts at quarter_final), 10 teams (prelim 2 matches $\rightarrow$ quarter_final), and 12 teams (prelim 4 matches $\rightarrow$ quarter_final).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/schedule/cup.test.ts src/sim/schedule/supercup.test.ts`
Expected: FAIL (missing cup and super cup mappings).

- [ ] **Step 3: Update `competitions.json`, `src/sim/schedule/cup.ts`, and `src/sim/schedule/supercup.ts`**

- Add the 102 competition records to `src/data/seed/competitions.json` following the IDs in Section 7.2 and 8.1.
- Register all 34 cup IDs in `DOMESTIC_CUPS`.
- Register all 34 super cup IDs in `DOMESTIC_SUPER_CUPS`, `SUPER_CUP_LEAGUES`, and `SUPER_CUP_CUPS`.
- In `initializeDomesticCups` (`src/sim/schedule/cup.ts`), ensure:
  - When `clubIds.length === 8`: no preliminary round; fixtures scheduled directly for `quarter_final` in Week 24.
  - When `clubIds.length === 10`: 2 preliminary matches in Week 2 (bottom 4 teams), 6 byes, advancing 8 teams to `quarter_final` in Week 24.
  - When `clubIds.length === 12`: 4 preliminary matches in Week 2 (bottom 8 teams), 4 byes, advancing 8 teams to `quarter_final` in Week 24.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/schedule/cup.test.ts src/sim/schedule/supercup.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/seed/competitions.json src/sim/schedule/cup.ts src/sim/schedule/supercup.ts src/sim/schedule/cup.test.ts src/sim/schedule/supercup.test.ts
git commit -m "feat(competitions): add 102 domestic competitions and update cup and super cup scheduling"
```

---

### Task 4: Continental & Youth Slot Redistribution and C3 One-Club-Per-Country Guarantee

**Files:**
- Modify: `src/sim/schedule/continental.ts:16-160`
- Modify: `src/sim/schedule/youth.ts:25-95`
- Test: `src/sim/schedule/continental.test.ts`
- Test: `src/sim/schedule/youth.test.ts`

**Interfaces:**
- Consumes: `CONFEDERATION_PYRAMIDS`, `selectConfederationClubs`, `CONFEDERATION_YOUTH_SLOTS`
- Produces:
  - `CONFEDERATION_PYRAMIDS` updated with all 34 new countries across the 6 confederations.
  - C1 and C2 slot maps updated with exact quotas from Section 8.2 (sums to 36/24/16/24/16/8).
  - `selectConfederationClubs` guarantees at least one club per domestic nation in C3 (Section 8.3).
  - Youth league slots updated with exact quotas from Section 8.4 (sums to 32/32/32/32/32/16).

- [ ] **Step 1: Write failing tests in `src/sim/schedule/continental.test.ts` and `src/sim/schedule/youth.test.ts`**

Add tests verifying:
- In each confederation, C1 and C2 slot allocations sum to exactly `pyramid.clubCount`.
- In C3, every country in `pyramid.countries` has at least one club represented in the competition.
- Youth league slot quotas sum to 32 (or 16 for OFC) and include the new league allocations.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/schedule/continental.test.ts src/sim/schedule/youth.test.ts`
Expected: FAIL (slot sum mismatch or missing country allocations).

- [ ] **Step 3: Update `src/sim/schedule/continental.ts` and `src/sim/schedule/youth.ts`**

- In `src/sim/schedule/continental.ts`:
  - Add 34 new countries to `CONFEDERATION_PYRAMIDS[].countries`.
  - Update `c1Slots` and `c2Slots` to match Section 8.2.
  - Update `selectConfederationClubs` C3 selection:
    1. Filter eligible candidates (non-relegated, not in C1 or C2).
    2. For each country in `pyramid.countries`, pick the highest-tier/reputation candidate and add to C3.
    3. Fill remaining C3 slots with the best remaining candidates by reputation.
    4. Assert C3 count equals `pyramid.clubCount` and no duplicate clubs.
- In `src/sim/schedule/youth.ts`: update `CONFEDERATION_YOUTH_SLOTS` to match Section 8.4.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/schedule/continental.test.ts src/sim/schedule/youth.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/schedule/continental.ts src/sim/schedule/youth.ts src/sim/schedule/continental.test.ts src/sim/schedule/youth.test.ts
git commit -m "feat(continental): redistribute C1/C2/youth slots and add C3 one-club-per-country guarantee"
```

---

### Task 5: Club Seed Data & Official Wikimedia Logo Acquisition Pipeline

**Files:**
- Create: `scripts/fetchLogosAndClubs.mjs` (or batch downloader utility)
- Create: 34 club seed files `src/data/seed/clubs/<country>.json` (366 clubs)
- Create: `public/assets/clubs/*.svg` (or `.png`) for 366 clubs
- Create: `public/assets/competitions/*.svg` (or `.png`) for 102 competitions
- Modify: `src/data/assets-manifest.json`
- Test: `src/data/clubs.test.ts`
- Test: `src/lib/assets.test.ts`

**Interfaces:**
- Produces:
  - 34 new club files in `src/data/seed/clubs/` containing 366 real clubs with full metadata, Section 9.2 calibrated reputations/budgets, and local logo paths.
  - 366 downloaded club crests and 102 competition logos in `public/assets/`.
  - Updated `src/data/assets-manifest.json` mapping all asset paths to official Wikimedia URLs.

- [ ] **Step 1: Write failing tests in `src/data/clubs.test.ts` and `src/lib/assets.test.ts`**

Assert that:
- `loadClubs()` loads exactly 922 clubs across 68 leagues.
- Every one of the 922 clubs has a valid local logo file that exists on disk, has an entry in `assets-manifest.json`, and has an official Wikimedia URL.
- No two clubs share the same local logo path.
- All 224 competitions have a valid local logo file and manifest entry.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/data/clubs.test.ts src/lib/assets.test.ts`
Expected: FAIL (missing 366 clubs and 102 competition assets).

- [ ] **Step 3: Create asset downloader script and generate the 34 club files and logos**

- Create `scripts/fetchLogosAndClubs.mjs` to fetch official crests and metadata from Wikipedia/Wikimedia.
- Generate the 34 JSON files in `src/data/seed/clubs/` adhering to the `Club` schema and Section 9.2 budget/reputation bands.
- Download verified official SVG/PNG crests to `public/assets/clubs/` and competition logos to `public/assets/competitions/`.
- Append all entries to `src/data/assets-manifest.json`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/data/clubs.test.ts src/lib/assets.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/ src/data/seed/clubs/ public/assets/ src/data/assets-manifest.json src/data/clubs.test.ts src/lib/assets.test.ts
git commit -m "feat(data): seed 366 real clubs and download verified Wikimedia logos"
```

---

### Task 6: Foreign Player Recruitment Model Rewrite (FIFA Rank Bands & 0.01% Tail)

**Files:**
- Modify: `src/sim/generation/foreignOrigins.ts`
- Modify: `src/sim/generation/players.ts`
- Modify: `src/sim/generation/staff.ts`
- Modify: `src/domain/constants.ts` (remove `FOOTBALL_POWERS`)
- Test: `src/sim/generation/foreignOrigins.test.ts`
- Test: `src/sim/generation/players.test.ts`
- Test: `src/sim/generation/staff.test.ts`

**Interfaces:**
- Consumes: `Country.fifaRank`, `Club.reputation`, `NamePool`
- Produces:
  - `foreignOriginChoices(club, countries, namePools)` returning weighted country options based on Section 12.2 tiers:
    - Elite ($\ge 85$): Global Top 100 + global 0.01% tail for outside-top-100 countries with name pools.
    - Strong (75–84): Global Top 100 + global 0.01% tail.
    - Mid (60–74): Confederation Top 100 + global 0.01% tail.
    - Lower ($< 60$): Confederation all ranks (weighted).
  - Squad foreign counts by tier:
    - Elite: 10–14 senior foreign, 2 naturalized; 3–5 U19 foreign, 1 naturalized; 50% staff foreign.
    - Strong: 7–11 senior foreign, 2 naturalized; 2–4 U19 foreign, 1 naturalized; 40% staff foreign.
    - Mid: 4–7 senior foreign, 1 naturalized; 1–3 U19 foreign, 1 naturalized; 30% staff foreign.
    - Lower: 2–4 senior foreign (0–2 if rep $< 50$), 1 naturalized; 0–2 U19 foreign; 15% staff foreign.
  - Removal of `FOOTBALL_POWERS` constant.

- [ ] **Step 1: Write failing tests in `src/sim/generation/foreignOrigins.test.ts`**

Write deterministic tests:
- Elite club (e.g. Bayern Munich, rep 93): Choices contain no rank $>100$ in main pool; sum of weights for rank $>100$ divided by total weight is $\le 0.0002$.
- Mid club: All non-tail choices belong to the club's confederation and rank $\le 100$.
- Lower club: Choices are drawn from club's confederation across all ranks with non-zero weights for rank $>100$.
- Club's own country is never included in foreign origin choices.
- Every choice has an existing name pool.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/generation/foreignOrigins.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement new foreign origin model and update player/staff generation**

- Rewrite `src/sim/generation/foreignOrigins.ts` implementing `foreignOriginChoices` with tier logic, rank band weights (Table 12.3), and the `tailWeight = totalTop100Weight * 0.0001` distribution.
- Update `src/sim/generation/players.ts` to assign foreign and naturalized counts based on club reputation tier.
- Update `src/sim/generation/staff.ts` to determine foreign staff probability by tier.
- Remove `FOOTBALL_POWERS` from `src/domain/constants.ts` and clean up any imports.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/generation/foreignOrigins.test.ts src/sim/generation/players.test.ts src/sim/generation/staff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/generation/foreignOrigins.ts src/sim/generation/players.ts src/sim/generation/staff.ts src/domain/constants.ts src/sim/generation/foreignOrigins.test.ts
git commit -m "feat(sim): replace FOOTBALL_POWERS with FIFA rank-based foreign origin model"
```

---

### Task 7: Referee Generation Scaling (240 Referees with FIFA-Rank Weighting)

**Files:**
- Modify: `src/sim/generation/referees.ts`
- Modify: `src/sim/generation/world.ts:29`
- Test: `src/sim/generation/referees.test.ts`
- Test: `src/sim/generation/world.test.ts`

**Interfaces:**
- Consumes: `Country.fifaRank`, `NamePool`
- Produces:
  - `REFEREE_COUNT = 240` in `src/sim/generation/world.ts`.
  - `generateReferees(240, ...)` generating from all 64 pool countries with weights: rank 1–10 (5), 11–30 (4), 31–60 (3), 61–100 (2), 101+ (1). At least one referee per pool country, remainder weighted.

- [ ] **Step 1: Write failing tests in `src/sim/generation/referees.test.ts`**

Assert that:
- `generateReferees(240, ...)` produces exactly 240 referees.
- All 6 confederations and all 64 name pool countries are represented.
- Distribution is weighted towards top-ranking nations.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/generation/referees.test.ts`
Expected: FAIL (referee count 150 $\ne$ 240, missing pool countries).

- [ ] **Step 3: Update `src/sim/generation/referees.ts` and `src/sim/generation/world.ts`**

- In `src/sim/generation/referees.ts`: implement FIFA-rank weighting and pool-country seeding.
- In `src/sim/generation/world.ts`: set `const REFEREE_COUNT = 240;`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/generation/referees.test.ts src/sim/generation/world.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/generation/referees.ts src/sim/generation/world.ts src/sim/generation/referees.test.ts src/sim/generation/world.test.ts
git commit -m "feat(referees): scale to 240 referees with FIFA rank-weighted country distribution"
```

---

### Task 8: Update Invariant Tests and UI Copy to 63 Domestic Nations

**Files:**
- Modify: `src/features/competitions/CompetitionsPage.tsx:14`
- Modify: `src/features/competitions/CompetitionsPage.test.tsx`
- Modify: `src/sim/generation/world.test.ts`
- Modify: `src/test/performance.test.ts`
- Modify: `src/test/batchSimulation.test.ts`
- Modify: `src/test/fullCareer.test.ts`

**Interfaces:**
- Produces:
  - Updated UI copy in `CompetitionsPage.tsx`: "63 active football nations" (with optional confederation filter tabs).
  - World counts in `world.test.ts` updated to 922 clubs, 224 competitions, 45,178 players, 1,844 staff, 240 referees, ~15,143 fixtures.
  - Performance tests passing within budgets.

- [ ] **Step 1: Write failing test in `src/features/competitions/CompetitionsPage.test.tsx`**

Assert that the page renders "63 active football nations" and displays competitions from the new countries.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/competitions/CompetitionsPage.test.tsx`
Expected: FAIL ("29 active football nations").

- [ ] **Step 3: Update `CompetitionsPage.tsx` and all test count assertions**

- In `CompetitionsPage.tsx`: update header text to "63 active football nations" and add confederation tabs if needed for ease of browsing.
- In `world.test.ts`, update assertions: 922 clubs, 45,178 players, 1,844 staff, 240 referees, locked fixture count snapshot.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/competitions/CompetitionsPage.test.tsx src/sim/generation/world.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/competitions/CompetitionsPage.tsx src/features/competitions/CompetitionsPage.test.tsx src/sim/generation/world.test.ts
git commit -m "fix(ui): update Competitions page copy and test counts for 63 active nations"
```

---

### Task 9: Full Simulation & Verification Suite Run

**Files:**
- Test: all test files (`npm test`)
- Build: `npm run build`

- [ ] **Step 1: Run full Vitest suite**

Run: `npm test`
Expected: All 70+ test files pass cleanly.

- [ ] **Step 2: Run performance benchmark**

Run: `npx vitest run src/test/performance.test.ts`
Expected: `advanceWeek` completes in $< 8$ seconds.

- [ ] **Step 3: Run full career simulation test**

Run: `npx vitest run src/test/fullCareer.test.ts`
Expected: Full season simulation, offseason progression, season 2 rollover, and export/import round-trip pass in $< 120$ seconds.

- [ ] **Step 4: Run production build**

Run: `npm run build`
Expected: Vite build succeeds with zero errors.

- [ ] **Step 5: Commit any final test lock snapshot adjustments**

```bash
git commit -am "chore: lock final snapshot counts for 34-nation expansion"
```
