# Hyphenated Surname Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add realistic double-barrelled hyphenated surnames (e.g., `Callum Lewis-Potter`) to person name generation across all 6 FIFA confederations, targeting 30–35% of generated people worldwide across players (domestic, foreign, naturalized), staff, and referees while leaving a meaningful share of clubs and countries without hyphenated names.

**Architecture:** Centralize hyphenated surname eligibility (curated 143-country set across all 6 confederations) and construction inside `generatePersonName` in `src/sim/generation/names.ts`, accepting an optional `hyphenatedSurnameChance` override. Add a lightweight club-level RNG gate in `src/sim/generation/players.ts` (`generateSquad`, `generateYouthSquad`) and `src/sim/generation/staff.ts` (`generateClubStaff`) so ~28% of clubs disable hyphenated surnames completely while enabled clubs and non-club callers (referees, national staff, youth intake) stay calibrated to 30–35% worldwide.

**Tech Stack:** TypeScript, Vitest, deterministic seeded `Rng`.

**Spec:** `docs/superpowers/specs/2026-11-24-hyphenated-surname-generation-design.md`

## Global Constraints
- Worldwide hyphenated surname rate must land in **30–35%** across generated people.
- Eligible countries must span all **6 confederations** (`UEFA`, `CONMEBOL`, `CONCACAF`, `CAF`, `AFC`, `OFC`).
- All 5 `family-first` countries (`country:vie`, `country:mya`, `country:hkg`, `country:mac`, `country:tpe`) must never receive hyphenated surnames and must retain their 3-part display-name format.
- Must remain 100% deterministic for a given `Rng` seed.
- Keep `lastName` as the hyphenated surname (`Lewis-Potter`) so `buildDisplayName` and `normalizeCareerDisplayNames` preserve `Callum Lewis-Potter` with zero UI changes.

## Review Focus
- **Already-hyphenated pool surnames:** A surname already containing `-` (241 exist in `name-pools.json`) must never be hyphenated a second time (no `A-B-C`).
- **Duplicate surname parts:** The second surname in `Last1-Last2` must differ from `Last1` and must not already contain `-`.
- **Naturalized players with hyphenated surnames:** When `naturalized: true` and a hyphenated surname is generated, do not append an extra space-separated third surname (`First Last1-Last2`, not `First Last1-Last2 Last3`).
- **Small/single-surname pools:** If a pool has only 1 surname (or no eligible second surname), fall back cleanly to the single surname without throwing.
- **Club-level exclusion:** When a club rolls the gate OFF, zero players/staff generated for that club receive newly hyphenated surnames (including foreign/naturalized signings).

---

### Task 1: Core Hyphenated Surname Logic in `names.ts`

**Files:**
- Modify: `src/sim/generation/names.ts`
- Test: `src/sim/generation/names.test.ts`

**Interfaces:**
- Produces:
  - `export const HYPHENATED_SURNAME_COUNTRIES: ReadonlySet<CountryId>`
  - `export const DEFAULT_HYPHENATED_SURNAME_CHANCE = 0.48`
  - `export const CLUB_HYPHENATED_SURNAME_GATE = 0.72`
  - `export const CLUB_ENABLED_HYPHENATED_SURNAME_CHANCE = 0.66`
  - `export function supportsHyphenatedSurname(countryId: CountryId, pool?: Pick<NamePool, 'nameOrder'>): boolean`
  - `export function generatePersonName(country: Country, pool: NamePool, rng: Rng, options?: { naturalized?: boolean; hyphenatedSurnameChance?: number }): GeneratedName`

- [ ] **Step 1: Write failing tests in `src/sim/generation/names.test.ts`**
  - Test that `HYPHENATED_SURNAME_COUNTRIES` covers all 6 confederations (`UEFA`, `CONMEBOL`, `CONCACAF`, `CAF`, `AFC`, `OFC`) and excludes all `family-first` pools.
  - Test that `generatePersonName` with `hyphenatedSurnameChance: 1` on an eligible country (`country:eng`) produces `First Last1-Last2` with distinct parts (`Last1 !== Last2`), `lastName === 'Last1-Last2'`, and `displayName === '${firstName} ${lastName}'`.
  - Test that `generatePersonName` with `hyphenatedSurnameChance: 0` never generates a hyphenated surname (for non-hyphenated pool entries).
  - Test that `generatePersonName` on an already-hyphenated surname never double-hyphenates (`lastName.split('-').length <= 2`).
  - Test that `generatePersonName` with `{ naturalized: true, hyphenatedSurnameChance: 1 }` on an eligible country produces a 2-word `fullName` (`First Last1-Last2`), not a 3-word triple surname.
  - Test that a 1-surname pool falls back gracefully without throwing.
  - Test that across all 211 countries sampled uniformly, default `generatePersonName` produces hyphenated surnames at **30–35%** worldwide.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/sim/generation/names.test.ts`
  - Expected: FAIL (missing exports / hyphenated surname behavior).

- [ ] **Step 3: Implement curated country set and hyphenated surname logic in `src/sim/generation/names.ts`**
  - Add `HYPHENATED_SURNAME_COUNTRIES` (143 realistic countries across all 6 confederations), constants, and `supportsHyphenatedSurname`.
  - In `generatePersonName`, resolve `chance = options?.hyphenatedSurnameChance ?? DEFAULT_HYPHENATED_SURNAME_CHANCE`.
  - When `supportsHyphenatedSurname(country.id, pool)` and `chance > 0` and `!baseLastName.includes('-')`, roll `rng.chance(chance)` and join with a second candidate from `pool.lastNames.filter((s) => s !== baseLastName && !s.includes('-'))`.
  - Only add `secondLastName` for `options?.naturalized` when `!hyphenated`.

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run src/sim/generation/names.test.ts`
  - Expected: PASS.

---

### Task 2: Club-Level Gate in `players.ts` and `staff.ts`

**Files:**
- Modify: `src/sim/generation/players.ts`
- Modify: `src/sim/generation/staff.ts`
- Test: `src/sim/generation/players.test.ts`, `src/sim/generation/staff.test.ts`, `src/sim/generation/referees.test.ts`

**Interfaces:**
- Consumes: `CLUB_HYPHENATED_SURNAME_GATE`, `CLUB_ENABLED_HYPHENATED_SURNAME_CHANCE`, `generatePersonName` from `src/sim/generation/names.ts`.

- [ ] **Step 1: Write failing tests in `players.test.ts`, `staff.test.ts`, and `referees.test.ts`**
  - In `players.test.ts`: across a representative sample of clubs across all 6 continents, verify:
    1. Some clubs have **0** generated hyphenated-surname players (even among eligible-country clubs).
    2. Some clubs have hyphenated-surname players (both domestic and naturalized/foreign).
    3. Worldwide generated player hyphenated rate lands in **30–35%**.
  - In `staff.test.ts`: verify generated club staff include hyphenated surnames across multiple clubs while some clubs have none, and worldwide rate lands in **30–35%**.
  - In `referees.test.ts`: verify generated referees across a large batch include hyphenated surnames across continents and land in **30–35%**.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/sim/generation/players.test.ts src/sim/generation/staff.test.ts src/sim/generation/referees.test.ts`
  - Expected: FAIL on club-exclusion / distribution assertions before club gate is wired.

- [ ] **Step 3: Wire club-level gate in `src/sim/generation/players.ts` and `src/sim/generation/staff.ts`**
  - In `generateSquad` and `generateYouthSquad`: roll `const hyphenatedSurnameChance = rng.chance(CLUB_HYPHENATED_SURNAME_GATE) ? CLUB_ENABLED_HYPHENATED_SURNAME_CHANCE : 0;` and pass it through `takeUniqueName` into `generatePersonName`.
  - In `generateClubStaff`: roll `const hyphenatedSurnameChance = rng.chance(CLUB_HYPHENATED_SURNAME_GATE) ? CLUB_ENABLED_HYPHENATED_SURNAME_CHANCE : 0;` and pass it through `takeUniqueName` into `generatePersonName`.

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run src/sim/generation/names.test.ts src/sim/generation/players.test.ts src/sim/generation/staff.test.ts src/sim/generation/referees.test.ts`
  - Expected: PASS.

---

### Task 3: Full Verification (Test Suite + Typecheck/Build)

**Files:**
- None (verification only)

- [ ] **Step 1: Run full project test suite**
  - Run: `npm test`
  - Expected: 0 failures.

- [ ] **Step 2: Run TypeScript build check**
  - Run: `npm run build`
  - Expected: exit 0, no TypeScript errors.
