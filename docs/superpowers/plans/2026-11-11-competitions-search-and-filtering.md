# Competitions Search & Filtering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide an instant, intuitive search and multi-dimensional filter bar (text, confederation, country, category) on the Competitions page with active filter tags, result counts, adaptive grouping, and an accessible empty state.

**Architecture:** Add a filter toolbar card above the competition listings in `CompetitionsPage.tsx`. Use token-based text search (`normalizeText`) across competition name, short name, and host country, paired with confederation, country, and category dropdowns. Maintain the 6 hierarchical groups adaptively, showing matching counts per group and hiding empty groups, falling back to `EmptyState` when zero competitions match.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Lucide icons, Vitest, React Testing Library.

**Spec:** [docs/superpowers/specs/2026-11-11-competitions-search-and-filtering-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-11-11-competitions-search-and-filtering-design.md)

## Global Constraints

- Use existing CSS variables (`--surface`, `--surface-2`, `--border`, `--text`, `--muted`, `--accent`, `--danger`) and UI components (`Card`, `Input`, `Combobox`, `Select`, `Button`, `EmptyState`, `Badge`).
- Text search must be accent-insensitive and case-insensitive using `normalizeText`.
- Preserve existing competition routing (`/competitions/:id`) and card links.
- No changes to underlying domain types or simulation data structures.

## Review Focus

- Search query matching by country name (e.g. searching "Vietnam" matches V-League 1 and Vietnamese Cup even if "Vietnam" is not in the competition name).
- Continental and youth competitions mapped to their respective confederations (UEFA, CONMEBOL, CONCACAF, AFC, CAF, OFC).
- Country dropdown filtered dynamically when a confederation is chosen.
- Active filter pills display properly and can be removed individually or via "Clear all".
- Empty state with reset button displays when no competitions match, and clicking it restores the full view.

---

### Task 1: Continental Confederation Mapping & Filter Helper

**Files:**
- Create: `src/features/competitions/competitionFilters.ts`
- Test: `src/features/competitions/competitionFilters.test.ts`

**Interfaces:**
- Consumes:
  - `Competition`, `Country`, `CountryId`, `Confederation`, `GameState` from `src/domain/types`
  - `normalizeText` from `src/lib/normalize`
- Produces:
  - `getCompetitionConfederation(competition: Competition, countries: Record<CountryId, Country>): Confederation | null`
  - `filterCompetitions(competitions: Competition[], countries: Record<CountryId, Country>, criteria: CompetitionFilterCriteria): Competition[]`
  - `type CompetitionCategory = 'all' | 'top' | 'second' | 'domestic_cups' | 'super_cups' | 'continental' | 'youth'`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { getCompetitionConfederation, filterCompetitions } from './competitionFilters';
import { makeCompetition, makeCountry } from '../../test/fixtures';

describe('competitionFilters', () => {
  const eng = makeCountry({ id: 'country:eng', name: 'England', confederation: 'UEFA' });
  const esp = makeCountry({ id: 'country:esp', name: 'Spain', confederation: 'UEFA' });
  const bra = makeCountry({ id: 'country:bra', name: 'Brazil', confederation: 'CONMEBOL' });
  const countries = { [eng.id]: eng, [esp.id]: esp, [bra.id]: bra };

  const pl = makeCompetition({ id: 'competition:eng-premier-league', name: 'Premier League', shortName: 'Premier League', type: 'league', tier: 1, countryId: eng.id });
  const faCup = makeCompetition({ id: 'competition:eng-fa-cup', name: 'FA Cup', shortName: 'FA Cup', type: 'cup', countryId: eng.id });
  const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'UEFA Champions League', shortName: 'Champions League', type: 'continental', countryId: null });
  const libertadores = makeCompetition({ id: 'competition:conmebol-libertadores', name: 'Copa Libertadores', shortName: 'Libertadores', type: 'continental', countryId: null });
  const allComps = [pl, faCup, ucl, libertadores];

  it('resolves confederation for domestic and continental competitions', () => {
    expect(getCompetitionConfederation(pl, countries)).toBe('UEFA');
    expect(getCompetitionConfederation(ucl, countries)).toBe('UEFA');
    expect(getCompetitionConfederation(libertadores, countries)).toBe('CONMEBOL');
  });

  it('filters by search keyword matching competition name, shortName, or country name', () => {
    expect(filterCompetitions(allComps, countries, { search: 'champions' })).toEqual([ucl]);
    expect(filterCompetitions(allComps, countries, { search: 'England' })).toEqual([pl, faCup]);
  });

  it('filters by confederation, country, and category', () => {
    expect(filterCompetitions(allComps, countries, { confederation: 'CONMEBOL' })).toEqual([libertadores]);
    expect(filterCompetitions(allComps, countries, { countryId: 'country:eng', category: 'domestic_cups' })).toEqual([faCup]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test src/features/competitions/competitionFilters.test.ts`
Expected: FAIL with "Cannot find module './competitionFilters'"

- [ ] **Step 3: Implement `competitionFilters.ts`**

Implement helper functions:
- `getCompetitionConfederation`: Inspects `competition.countryId` first. If null, matches prefix or pattern against UEFA (`uefa`), CONMEBOL (`conmebol`), CONCACAF (`concacaf`), AFC (`afc`), CAF (`caf`), OFC (`ofc`).
- `matchesCategory(comp: Competition, category: CompetitionCategory): boolean`
- `filterCompetitions`: Tokenizes search with `normalizeText`, filters by category, confederation, country, and query tokens against `name`, `shortName`, and `country?.name`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test src/features/competitions/competitionFilters.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/competitions/competitionFilters.ts src/features/competitions/competitionFilters.test.ts
git commit -m "feat(competitions): add competition filtering helper and confederation resolution"
```

---

### Task 2: Build Search & Filtering UI in `CompetitionsPage.tsx`

**Files:**
- Modify: `src/features/competitions/CompetitionsPage.tsx`
- Test: `src/features/competitions/CompetitionsPage.test.tsx`

**Interfaces:**
- Consumes:
  - `filterCompetitions`, `CompetitionCategory` from `./competitionFilters`
  - `Card`, `Input`, `Combobox`, `Select`, `Button`, `EmptyState`, `Badge` from `../../components/ui`
  - `Flag` from `../../components/domain`
  - `normalizeText` from `../../lib/normalize`
- Produces:
  - Updated `CompetitionsPage` with search toolbar, active filters list, adaptive groups with counts, and empty state.

- [ ] **Step 1: Write integration tests in `CompetitionsPage.test.tsx`**

Add tests covering:
- Search input typing filters the visible competitions.
- Search by country name (e.g. "England") shows English competitions.
- Confederation filter dropdown shows only competitions of the selected confederation.
- Category filter displays only matching tournament types.
- Displays result count "Showing X of Y competitions".
- Displays `EmptyState` when query matches nothing.
- "Clear filters" button resets search and filters.

- [ ] **Step 2: Run test to verify new tests fail**

Run: `npm test src/features/competitions/CompetitionsPage.test.tsx`
Expected: FAIL because search controls are not yet present in `CompetitionsPage`.

- [ ] **Step 3: Implement search and filter controls in `CompetitionsPage.tsx`**

1. Maintain states: `search`, `confederation`, `countryId`, `category`.
2. Compute `countryOptions` using `Combobox` format, with `Flag` component, sorted by name and filtered by selected confederation.
3. Compute `activeFilters` array with individual `onRemove` callbacks.
4. Render `Card` with 4-column responsive grid:
   - `Input` for search query.
   - `Select` for Confederation (`All`, `UEFA`, `CONMEBOL`, `CONCACAF`, `CAF`, `AFC`, `OFC`).
   - `Combobox` for Country (`All countries`).
   - `Select` for Category (`All categories`, `Top divisions`, `Second divisions`, `Domestic cups`, `Super cups`, `Continental`, `Youth competitions`).
5. Render active filter pill tags and "Clear all" button.
6. Render "Showing X of Y competitions" summary text.
7. Render adaptive groups with count badges (e.g., `Top divisions (${topDivisions.length})`), hiding empty groups.
8. Render `EmptyState` when total filtered competitions is 0 with a reset button.

- [ ] **Step 4: Run tests to verify all tests pass**

Run: `npm test src/features/competitions/CompetitionsPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Run full project tests and lint**

Run: `npm test` and `npm run lint`
Expected: All tests pass, 0 lint errors.

- [ ] **Step 6: Commit**

```bash
git add src/features/competitions/CompetitionsPage.tsx src/features/competitions/CompetitionsPage.test.tsx
git commit -m "feat(competitions): add search, confederation, country, and category filters"
```

---

### Task 3: Mechanical Design Detector & UX Polish

**Files:**
- Modify: `src/features/competitions/CompetitionsPage.tsx` (if detector reports any adjustments)

- [ ] **Step 1: Run Impeccable Mechanical Detector**

Run: `C:\Users\Admin\.gemini\config\skills\impeccable\scripts\impeccable.cmd detect --json src/features/competitions/CompetitionsPage.tsx`
Expected: Check for contrast, layout shifts, accessible attributes, or anti-patterns.

- [ ] **Step 2: Address any findings and verify build**

Run: `npm run build`
Expected: Build succeeds with 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/features/competitions/CompetitionsPage.tsx
git commit -m "style(competitions): polish search controls and UX craft"
```
