# Competitions Search & Filtering Design

**Date:** 2026-11-11  
**Status:** Proposed for approval  

## Intent

The database features over 270 competitions across 63 nations and 6 confederations. Currently, users must manually scroll down through 6 large grids to find a tournament. This feature introduces a fast, comprehensive search and filtering toolbar on the Competitions page to find any league, cup, continental tournament, or youth competition immediately.

## Current Behavior

- `CompetitionsPage` renders 6 fixed groups:
  1. Top divisions (`type === 'league' && tier === 1`)
  2. Second divisions (`type === 'league' && tier === 2`)
  3. Domestic cups (`type === 'domestic_cup' || type === 'cup'`)
  4. Super cups (`type === 'domestic_super_cup' || type === 'continental_super_cup'`)
  5. Continental (`type === 'continental'`)
  6. Youth competitions (`type === 'youth'`)
- There are no search or filtering controls. Users must scan hundreds of cards manually.

## Goals

1. **Fast Text Search:**
   - Search input (`type="search"`) with placeholder `"Search by competition, short name, or country..."`.
   - Matching uses `normalizeText` (case-insensitive, diacritic/accent-agnostic) across `competition.name`, `competition.shortName`, and `country.name` (for domestic competitions).
2. **Confederation & Country Filtering:**
   - Confederation dropdown: `All confederations`, `UEFA`, `CONMEBOL`, `CONCACAF`, `CAF`, `AFC`, `OFC`.
   - Country dropdown / combobox: Dynamically filtered by the chosen confederation (or showing all countries if no confederation selected).
   - Continental & youth competitions correctly match their host confederation.
3. **Competition Category / Type Filtering:**
   - Category selector: `All categories`, `Top divisions`, `Second divisions`, `Domestic cups`, `Super cups`, `Continental`, `Youth competitions`.
4. **Result Count & Active Filter Tags:**
   - Display summary: `"Showing X of Y competitions"`.
   - Display removable pill tags for active filters (query, confederation, country, category) plus a `"Clear all"` button.
5. **Adaptive Grouped Presentation (Approach 1):**
   - Keeps the familiar 6-group layout.
   - Each visible group header displays its count (e.g. `Top divisions (4)`).
   - Groups with 0 matching competitions are hidden.
6. **Empty State:**
   - If no competition matches the query and filters, display `EmptyState` with a clear explanation and a `"Clear filters"` action button.
7. **Accessibility & Design System:**
   - Follow existing CSS variables (`--surface`, `--surface-2`, `--border`, `--text`, `--muted`, `--accent`).
   - Accessible labels, ARIA attributes, keyboard support.

## Non-Goals

- Modifying underlying competition rules, schedules, or seed data.
- Changing individual competition detail views (`/competitions/:id`).
- Altering the global top bar search.

## Approaches Considered

- **Approach 1 (Chosen): Card Filter Toolbar + Adaptive Grouped Grid + EmptyState.**  
  Preserves the recognizable hierarchical structure of football tournaments (leagues vs cups vs continental), shows section counts, hides empty groups, and renders a dedicated `EmptyState` when nothing matches.
- **Approach 2: Flat Results Grid when searching.**  
  Collapses all categories into a single flat list when filtering. Loses context of whether a competition is a cup, super cup, or league.
- **Approach 3: Tabbed navigation.**  
  Requires switching tabs to inspect different tournament tiers, preventing cross-category searching for a nation (e.g. finding both Premier League and FA Cup simultaneously).

## Detailed Design

### 1. Data Mapping

- **Confederation Mapping for Continental Competitions:**
  Continental competitions (`uefa-champions-league`, `conmebol-libertadores`, etc.) don't have `countryId`. Their confederation is derived from their ID prefix or mapped via `CONFEDERATION_PYRAMIDS` (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`).
- **Domestic Competitions:**
  Linked to `game.countries[competition.countryId]`, inheriting `country.confederation`.

### 2. State & Filtering Pipeline

```ts
const [search, setSearch] = useState('');
const [confederation, setConfederation] = useState<string>('all');
const [countryId, setCountryId] = useState<string>('all');
const [category, setCategory] = useState<string>('all');
```

Filtering steps:
1. Category filter: matches group criteria if specified.
2. Confederation filter: matches `country.confederation` or continental confederation.
3. Country filter: matches `competition.countryId`.
4. Text query: tokenized query matching against `name`, `shortName`, and `country.name`.

### 3. UI Structure in `CompetitionsPage.tsx`

```tsx
<PageHeader ... />

{/* Filter Card */}
<Card>
  <div className="grid gap-4 md:grid-cols-4">
    <Input label="Search competitions" type="search" ... />
    <Select label="Confederation" ... />
    <Combobox label="Country" ... />
    <Select label="Category" ... />
  </div>

  {/* Active Filters Bar */}
  {hasActiveFilters && (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t ...">
      {/* Pills and Clear all */}
    </div>
  )}

  <p className="mt-4 text-xs text-[var(--muted)]">
    Showing {totalFiltered} of {totalCompetitions} competitions
  </p>
</Card>

{/* Results */}
{totalFiltered === 0 ? (
  <EmptyState
    title="No competitions match your search"
    description="Try adjusting your keyword, confederation, or category filter."
    action={<Button onClick={resetFilters}>Clear filters</Button>}
  />
) : (
  <div className="space-y-8">
    {/* Adaptive Groups with counts */}
  </div>
)}
```

## Testing Plan

1. **Unit / Integration Tests (`CompetitionsPage.test.tsx`):**
   - Render page with search toolbar and all controls.
   - Text search filters competition cards (e.g., searching "Premier" shows Premier League and hides others).
   - Search by country name (e.g. "England") matches English competitions.
   - Filter by Confederation (e.g., "UEFA") filters out non-UEFA competitions.
   - Filter by Country narrows down to that specific nation's tournaments.
   - Filter by Category (e.g., "Domestic cups") only displays national cups.
   - Displays correct count ("Showing X of Y competitions").
   - Empty state is displayed with a reset button when no competitions match.
   - Clicking "Clear filters" restores the full list.
