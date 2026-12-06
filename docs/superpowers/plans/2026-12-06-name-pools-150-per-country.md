# Name Pools 150-per-Country Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand general male given-name and surname pools across all 211 FIFA countries in `src/data/seed/name-pools.json` so every country has at least 150 combined entries (`firstNames + lastNames >= 150`), while keeping all generated names culturally authentic and strictly fictional (no real football players, managers, or referees).

**Architecture:** Preserve all existing entries and runtime generation logic untouched (`names.ts`, `realFootballNames.ts`, `real-football-names.json`), expand `src/data/seed/name-pools.json` confederation-by-confederation using online general male name/surname references (never football rosters), record per-country provenance in `src/data/seed/name-pools.sources.json`, and enforce the new invariants in `src/data/namePools.test.ts`.

**Tech Stack:** TypeScript, Vitest, Node.js (ESM scratch merge/validation scripts), JSON seed data.

**Spec:** `docs/superpowers/specs/2026-12-06-name-pools-150-per-country-design.md`

## Global Constraints

- Every one of the 211 countries in `src/data/seed/name-pools.json` must satisfy `firstNames.length + lastNames.length >= 150`, `firstNames.length >= 65`, and `lastNames.length >= 50`.
- Preserve 100% of existing `firstNames`, `lastNames`, `middleNames`, and `nameOrder` values for all 211 countries (append-only expansion).
- Every added name must be a general male given name or established surname from online general naming/census/linguistic references — zero football roster sources.
- Every entry must be trimmed, non-empty, contain no consecutive whitespace, start with an uppercase Unicode letter (`^\p{Lu}`), not be a single-letter initial (`/^[A-Z]\.$/`), and be case-insensitively unique within its list.
- Word-count budget: pools with `middleNames` (`vie`, `mya`, `hkg`, `mac`, `tpe`) must only add single-word `firstNames` and `lastNames`; all other pools must keep `max(firstName words) + max(lastName words) <= 4` so generated full names stay capped at 4 words.
- Generated players, staff, and referees must never match `isRealFootballName()` (`src/data/realFootballNames.ts`).
- Do not stage or commit unrelated untracked files (e.g. `artifacts/performance/*`). Commit cleanly on `master`.

## Review Focus

- **Four-word full-name cap with naturalization/hyphenation:** Adding multi-word given names or 3-word surnames to pools that already have multi-word partners or `middleNames` would break `names.test.ts`; pinned in Task 1 via word-budget assertion in `src/data/namePools.test.ts`.
- **Internal/consecutive whitespace or control characters in scraped/copied names:** Names with double spaces or tabs pass `.trim() === name` but break `.split(' ')`; pinned in Task 1 in `src/data/namePools.test.ts`.
- **Accidental deletion or mutation of existing seed names:** Overwriting a country's array could silently drop existing entries; enforced by the merge helper in Task 2 (asserts original prefix unchanged) and verified via git diff check in Task 6.
- **Provenance drift between `name-pools.json` and `name-pools.sources.json`:** Expanding countries without logging sources would break auditability; pinned in Task 1 via source-file schema test in `src/data/namePools.test.ts`.
- **Real football person name collisions across newly added names:** Newly added names paired with existing names could produce real footballers/managers/referees if `isRealFootballName()` or `world.test.ts` fails; verified across full world generation and multi-seed 211-country sampling in Task 6.

---

### Task 1: Pin 150-name pool invariants and provenance checks (TDD Red)

**Files:**
- Modify: `src/data/namePools.test.ts:10-48`

**Interfaces:**
- Consumes: `loadNamePools()` from `src/data/seedData.ts`, `src/data/seed/name-pools.sources.json`
- Produces: Failing Vitest suite pinning all spec thresholds and Review Focus invariants.

- [ ] **Step 1: Update `src/data/namePools.test.ts` with target thresholds and Review Focus assertions**

```ts
it('has at least 150 combined names (>= 65 given, >= 50 surnames) for each of the 211 countries', () => {
  const pools = Object.values(loadFromSeed());
  expect(pools).toHaveLength(211);
  for (const pool of pools) {
    expect(pool.firstNames.length, `${pool.countryId} firstNames`).toBeGreaterThanOrEqual(65);
    expect(pool.lastNames.length, `${pool.countryId} lastNames`).toBeGreaterThanOrEqual(50);
    expect(
      pool.firstNames.length + pool.lastNames.length,
      `${pool.countryId} combined names`,
    ).toBeGreaterThanOrEqual(150);

    const hasMiddle = (pool.middleNames?.length ?? 0) > 0;
    const maxFirstWords = Math.max(...pool.firstNames.map((n) => n.split(' ').length));
    const maxLastWords = Math.max(...pool.lastNames.map((n) => n.split(' ').length));
    expect(maxFirstWords + maxLastWords + (hasMiddle ? 1 : 0), `${pool.countryId} max words`)
      .toBeLessThanOrEqual(4);

    for (const [label, list] of [['firstName', pool.firstNames], ['lastName', pool.lastNames]] as const) {
      const seen = new Set<string>();
      for (const name of list) {
        expect(name.trim(), `${pool.countryId} blank ${label}`).toBe(name);
        expect(name.length, `${pool.countryId} empty ${label}`).toBeGreaterThan(0);
        expect(name, `${pool.countryId} whitespace ${label}: ${name}`).not.toMatch(/\s{2,}|[\t\r\n]/);
        expect(name).not.toMatch(/^[A-Z]\.$/);
        const key = name.toLowerCase();
        expect(seen.has(key), `${pool.countryId} duplicate ${label}: ${name}`).toBe(false);
        seen.add(key);
      }
    }
  }
});

it('records online non-football source provenance for the 150-name expansion', () => {
  expect(namePoolSources.targetMinimumCombinedNames).toBe(150);
  expect(namePoolSources.countries.length).toBeGreaterThanOrEqual(207);
  for (const entry of namePoolSources.countries) {
    expect(entry.sources.length, `${entry.countryId} sources`).toBeGreaterThan(0);
    for (const url of entry.sources) {
      expect(url, `${entry.countryId} source url`).toMatch(/^https:\/\//);
    }
  }
});
```

- [ ] **Step 2: Run test to verify RED**

Run: `npx vitest run src/data/namePools.test.ts`
Expected: FAIL (207 countries below 150 combined names and `targetMinimumCombinedNames` undefined).

---

### Task 2: Build deterministic merge/validation helper & expand UEFA (53) + CONMEBOL (8)

**Files:**
- Create (scratch): `<scratch>/apply_name_expansion.mjs`
- Modify: `src/data/seed/name-pools.json`
- Modify: `src/data/seed/name-pools.sources.json`

**Interfaces:**
- Consumes: `src/data/seed/name-pools.json`, `src/data/seed/countries.json`, online general male given-name & surname references (Behind the Name, Wikipedia/Wiktionary name/surname lists, national statistics, Forebears).
- Produces: Reusable merge/validator script `<scratch>/apply_name_expansion.mjs` (enforcing append-only preservation, formatting, uniqueness, word budget, and source provenance updates) + UEFA (55/55) and CONMEBOL (10/10) meeting all spec thresholds.

- [ ] **Step 1: Create `<scratch>/apply_name_expansion.mjs`**

Implement a deterministic ESM helper that takes batch JSON files (`{ countryId, sources, note, addFirstNames, addLastNames }[]`), validates every new name against Global Constraints, appends only non-duplicate entries without altering any existing element, updates `src/data/seed/name-pools.json` and `src/data/seed/name-pools.sources.json` (preserving prior `50`-name audit history in `previousExpansions` or merging cleanly while setting `targetMinimumCombinedNames: 150`), and reports remaining deficits by confederation.

- [ ] **Step 2: Research online general male given names & surnames for the 53 UEFA and 8 CONMEBOL countries**

Use `search_web` to verify general male given-name and surname references per language/country group (never football rosters), targeting ~75 first + ~75 last per country (total ≥ 150).

- [ ] **Step 3: Apply UEFA + CONMEBOL batch and verify confederation thresholds**

Run: `node <scratch>/apply_name_expansion.mjs <scratch>/batch_uefa_conmebol.json`
Expected: UEFA 55/55 and CONMEBOL 10/10 have `first >= 65`, `last >= 50`, `first + last >= 150`, and 0 validation errors.

---

### Task 3: Expand CONCACAF (35) + OFC (11) pools and provenance

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Modify: `src/data/seed/name-pools.sources.json`

**Interfaces:**
- Consumes: `<scratch>/apply_name_expansion.mjs` from Task 2.
- Produces: CONCACAF (35/35) and OFC (11/11) meeting all spec thresholds with documented online sources.

- [ ] **Step 1: Research online general male given names & surnames for all 35 CONCACAF and 11 OFC countries**

Use `search_web` to verify general male given-name and surname references across North America, Central America, Anglophone/Francophone/Dutch Caribbean, Melanesia, and Polynesia (allowing flexible ≥ 65 first / ≥ 50 last ratios for small Pacific/Caribbean territories where appropriate).

- [ ] **Step 2: Apply CONCACAF + OFC batch and verify confederation thresholds**

Run: `node <scratch>/apply_name_expansion.mjs <scratch>/batch_concacaf_ofc.json`
Expected: CONCACAF 35/35 and OFC 11/11 pass all thresholds with 0 validation errors.

---

### Task 4: Expand AFC (46) pools and provenance

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Modify: `src/data/seed/name-pools.sources.json`

**Interfaces:**
- Consumes: `<scratch>/apply_name_expansion.mjs` from Task 2.
- Produces: AFC (46/46) meeting all spec thresholds with documented online sources.

- [ ] **Step 1: Research online general male given names & surnames for all 46 AFC countries**

Use `search_web` to verify general male given-name and surname references across East Asia, Southeast Asia, South Asia, Central Asia, and West Asia. Respect surname-compact cultures (`country:vie`, `country:kor`, `country:prk`, `country:mya`, `country:tpe`, `country:hkg`, `country:mac`) using culturally authentic splits (e.g. 85–100 given + 50–65 surnames, strictly single-word for `middleNames` pools) and avoid famous real football mononyms in `country:idn`.

- [ ] **Step 2: Apply AFC batch and verify confederation thresholds**

Run: `node <scratch>/apply_name_expansion.mjs <scratch>/batch_afc.json`
Expected: AFC 46/46 pass all thresholds with 0 validation errors.

---

### Task 5: Expand CAF (54) pools and provenance (TDD Green)

**Files:**
- Modify: `src/data/seed/name-pools.json`
- Modify: `src/data/seed/name-pools.sources.json`

**Interfaces:**
- Consumes: `<scratch>/apply_name_expansion.mjs` from Task 2.
- Produces: CAF (54/54) meeting all spec thresholds — completing all 211/211 countries.

- [ ] **Step 1: Research online general male given names & surnames for all 54 CAF countries**

Use `search_web` to verify general male given-name and surname references across North Africa, West Africa, Central Africa, East Africa, Horn of Africa, Southern Africa, and Indian Ocean islands (Malagasy, Comorian, Mauritian, Seychellois, Lusophone Africa).

- [ ] **Step 2: Apply CAF batch and run `namePools.test.ts`**

Run: `node <scratch>/apply_name_expansion.mjs <scratch>/batch_caf.json`
Run: `npx vitest run src/data/namePools.test.ts`
Expected: PASS — all 211/211 countries and provenance checks green.

---

### Task 6: Full verification (real-name exclusion, world generation, build) & commit to `master`

**Files:**
- Verify: `src/data/namePools.test.ts`, `src/data/realFootballNames.test.ts`, `src/sim/generation/names.test.ts`, `src/sim/generation/world.test.ts`, `src/sim/generation/players.test.ts`, `src/sim/generation/staff.test.ts`, `src/sim/generation/referees.test.ts`
- Commit: `docs/superpowers/specs/2026-12-06-name-pools-150-per-country-design.md`, `docs/superpowers/plans/2026-12-06-name-pools-150-per-country.md`, `src/data/seed/name-pools.json`, `src/data/seed/name-pools.sources.json`, `src/data/namePools.test.ts`

**Interfaces:**
- Consumes: Completed `name-pools.json`, `name-pools.sources.json`, `namePools.test.ts` from Tasks 1–5.
- Produces: Verified commit on `master`.

- [ ] **Step 1: Verify zero regressions across name, real-name exclusion, player/staff/referee, and full-world tests**

Run: `npx vitest run src/data/namePools.test.ts src/data/realFootballNames.test.ts src/sim/generation/names.test.ts src/sim/generation/players.test.ts src/sim/generation/staff.test.ts src/sim/generation/referees.test.ts src/sim/generation/world.test.ts`
Expected: All test files PASS, including zero `isRealFootballName()` matches across all 160,279 players, 6,542+ staff, and 240 referees in `world.test.ts`.

- [ ] **Step 2: Verify existing-name preservation and TypeScript typecheck/build**

Run a quick check against `HEAD:src/data/seed/name-pools.json` confirming zero existing entries were removed or modified, plus `npx tsc --noEmit`.
Expected: 0 removed/modified existing names, `tsc --noEmit` exits 0.

- [ ] **Step 3: Check `git status` and commit cleanly on `master`**

Stage only the 5 task files (leaving `artifacts/performance/*` untracked), verify `git branch --show-current` is `master`, and commit with a conventional commit message (`feat(names): expand all 211 country pools to 150+ names`).
