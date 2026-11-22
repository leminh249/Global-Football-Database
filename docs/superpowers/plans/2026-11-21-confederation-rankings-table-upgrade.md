# Confederation Rankings Table Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `ConfederationRankingsTable` in *Competitions → League rankings* to split League Phase (`LP`) and Qualification Phase (`QP`) into dedicated columns, display each confederation's real C1/C2/C3 competition names and logos, add a 3-card competition summary strip, per-league/footer totals, and Operate-mode visual polish.

**Architecture:** Extract a small pure view-model helper (`confederationRankingsModel.ts`) that resolves each confederation's C1/C2/C3 competition metadata (from `CONFEDERATION_PYRAMIDS` + `game.competitions`, with safe fallbacks) and computes per-row and confederation-wide slot totals. Keep `ConfederationRankingsTable.tsx` focused on accessible 2-tier grouped table rendering, sticky rank/league columns, muted zero-value display, and dark-theme-harmonized tier pills.

**Tech Stack:** React 19, TypeScript 6, Tailwind CSS v4, React Router v7, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-21-confederation-rankings-table-upgrade-design.md`

## Global Constraints

- Preserve `CompetitionsPage` tab structure (`Competitions` | `League rankings`); do not add a Sidebar item or `/rankings` route.
- Do not modify coefficient or qualification simulation logic in `src/sim/schedule/coefficients.ts` or `src/sim/schedule/continental.ts`.
- Support all 6 confederations (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) with graceful fallback to `C1` / `C2` / `C3` when a competition entry is missing in legacy/custom saves.
- Maintain WCAG AA contrast, semantic table headers (`scope="colgroup"`, `scope="col"`), `tabular-nums`, keyboard focus rings, and clean `impeccable detect` output.

## Review Focus

- Missing continental competition entry in `game.competitions` (legacy/custom save): falls back cleanly to `C1` / `C2` / `C3` label without crashing or rendering broken links.
- Confederation with zero active top-tier leagues: renders the empty state cleanly without rendering an empty/zeroed `tfoot` or crashing on `rows[0]`.
- Zero slot values (`0` LP or `0` QP): render as muted `—` (with accessible `aria-label` or screen-reader clarity) while non-zero values render with tier-specific tinted pills and `tabular-nums`.
- Switching across all 6 confederation tabs updates the 3-card competition summary strip, 2-tier grouped column headers, links, and footer totals in lockstep.
- Row total (`Tot`) equals `c1Direct + c1Qual + c2Direct + c2Qual + c3Direct + c3Qual`, and footer totals equal the exact sum of every column across all rows.

---

### Task 1: Confederation Rankings View-Model Helper

**Files:**
- Create: `src/features/competitions/confederationRankingsModel.ts`
- Test: `src/features/competitions/confederationRankingsModel.test.ts`

**Interfaces:**
- Consumes: `CONFEDERATION_PYRAMIDS` from `../../sim/schedule/continental`, `LeagueCoefficientRow` / `LeagueSlotAllocation` from `../../sim/schedule/coefficients`, `Competition` / `CompetitionId` / `Confederation` from `../../domain/types`
- Produces:
  - `ContinentalTierKey = 'c1' | 'c2' | 'c3'`
  - `ConfederationTierMeta { tier: ContinentalTierKey; code: 'C1' | 'C2' | 'C3'; competitionId: CompetitionId | null; name: string; shortName: string; competition: Competition | null; clubCount: number; qualifyingTies: number }`
  - `SlotTotals { c1Direct: number; c1Qual: number; c2Direct: number; c2Qual: number; c3Direct: number; c3Qual: number; total: number }`
  - `getConfederationTierMeta(confederation: Confederation, competitions: Record<CompetitionId, Competition>): ConfederationTierMeta[]`
  - `getRowSlotTotal(slots: LeagueSlotAllocation): number`
  - `computeSlotTotals(rows: readonly LeagueCoefficientRow[]): SlotTotals`

- [ ] **Step 1: Write the failing unit tests**

Create `src/features/competitions/confederationRankingsModel.test.ts` with tests covering:
- `getConfederationTierMeta('UEFA', competitions)` returns 3 entries (`c1`, `c2`, `c3`) populated with `name`, `shortName`, `competition`, `clubCount: 36`, `qualifyingTies` (`c1: 7`, `c2: 8`, `c3: 0`).
- `getConfederationTierMeta('CONMEBOL', {})` falls back to `name: 'C1'` / `'C2'` / `'C3'`, `shortName: 'C1'` / `'C2'` / `'C3'`, `competition: null`, `competitionId: null` when competitions are missing from a legacy/custom save.
- `getRowSlotTotal(slots)` sums all 6 direct/qualifying fields accurately.
- `computeSlotTotals(rows)` returns exact column sums and grand total across multiple rows, and all-zero totals for an empty row list.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/competitions/confederationRankingsModel.test.ts`
Expected: FAIL because `confederationRankingsModel.ts` does not exist yet.

- [ ] **Step 3: Implement `src/features/competitions/confederationRankingsModel.ts`**

Implement `getConfederationTierMeta`, `getRowSlotTotal`, and `computeSlotTotals`:
- Look up `CONFEDERATION_PYRAMIDS.find((p) => p.confederation === confederation)`.
- Map `c1` (`qualifyingTies: config.qualifyingTies.c1`), `c2` (`qualifyingTies: config.qualifyingTies.c2`), `c3` (`qualifyingTies: 0`) to `ConfederationTierMeta`, using `competitions[compId]` when present and falling back to code `'C1' | 'C2' | 'C3'` with `competition: null, competitionId: null` when absent.
- Keep functions pure and side-effect free.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/features/competitions/confederationRankingsModel.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/features/competitions/confederationRankingsModel.ts src/features/competitions/confederationRankingsModel.test.ts
git commit -m "feat(competitions): add confederation rankings view-model helper"
```

---

### Task 2: Upgrade `ConfederationRankingsTable` UI & Add Component Tests

**Files:**
- Modify: `src/features/competitions/ConfederationRankingsTable.tsx`
- Create: `src/features/competitions/ConfederationRankingsTable.test.tsx`

**Interfaces:**
- Consumes: `getConfederationTierMeta`, `getRowSlotTotal`, `computeSlotTotals` from `./confederationRankingsModel`; `CompetitionLogo`, `Flag` from `../../components/domain`; `Card` from `../../components/ui`; `computeAllConfederationRankings` from `../../sim/schedule/coefficients`
- Produces: Upgraded `ConfederationRankingsTable({ game }: { game: GameState })` exported component (same props signature).

- [ ] **Step 1: Read `impeccable` craft floor before UI edit**

Read `C:\Users\Admin\.gemini\config\skills\impeccable\reference\craft-floor.md` to verify all visual quality rules prior to editing JSX/Tailwind.

- [ ] **Step 2: Write the failing component tests**

Create `src/features/competitions/ConfederationRankingsTable.test.tsx` (wrapped in `MemoryRouter`) covering:
- Renders UEFA by default with the 3-card competition summary strip showing actual UEFA competition names (`UEFA Champions League`, `UEFA Europa League`, `UEFA Conference League`) and links to `/competitions/:id`.
- Renders 2-tier grouped table headers with `LP` and `QP` sub-columns for each of C1, C2, C3, plus `Tot` column and `tfoot` totals row matching `computeSlotTotals`.
- Renders `—` for zero slot cells and numeric counts for non-zero slot cells.
- Switching tabs to `CONMEBOL` updates the summary strip and table headers to CONMEBOL competitions (`CONMEBOL Libertadores`, `CONMEBOL Sudamericana`, `Copa CONMEBOL`).
- Renders empty state without a `tfoot` when a confederation has no active top-tier leagues.
- Falls back cleanly to `C1` / `C2` / `C3` labels when continental competitions are absent in `game.competitions`.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/features/competitions/ConfederationRankingsTable.test.tsx`
Expected: FAIL against the old `Direct/Qual` table implementation.

- [ ] **Step 4: Upgrade `src/features/competitions/ConfederationRankingsTable.tsx`**

Implement the spec cleanly:
- **Confederation tablist**: 6 tabs (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) with keyboard-accessible `role="tab"` / `aria-selected`.
- **3-card competition summary strip**: compact 3-column responsive grid (`grid-cols-1 sm:grid-cols-3`) showing `CompetitionLogo` (when available), tier tag (`C1` / `C2` / `C3`), full competition name (linked to `/competitions/:id` when available), and club count + qualifying ties meta (e.g., `36 clubs · 7 qual. ties`, or `36 clubs · drop-down from C2` for C3).
- **2-tier grouped `<thead>`**:
  - Row 1: `#`, `League`, 5 season year columns, `Pts` (`rowSpan={2}`), then 3 `colSpan={2}` (`scope="colgroup"`) tier headers showing `CompetitionLogo` (size 16) + `shortName` (linked to `/competitions/:id` when available), plus `Tot` (`rowSpan={2}`).
  - Row 2: 6 sub-headers (`LP`, `QP` repeated for C1, C2, C3) with full `title` attributes (`League Phase (direct)` / `Qualification Phase`).
- **Sticky `#` and `League` columns** on horizontal overflow (`sticky left-0`, `sticky left-9`, matching opaque `bg-[var(--surface)]` + hover background so scrolled cells never bleed through).
- **Restrained Operate-mode tier pills**:
  - C1: `border-rose-500/30 bg-rose-500/15 text-rose-200` (LP) / `border-rose-500/20 bg-rose-500/5 text-rose-300/90` (QP)
  - C2: `border-amber-500/30 bg-amber-500/15 text-amber-200` (LP) / `border-amber-500/20 bg-amber-500/5 text-amber-300/90` (QP)
  - C3: `border-sky-500/30 bg-sky-500/15 text-sky-200` (LP) / `border-sky-500/20 bg-sky-500/5 text-sky-300/90` (QP)
  - Zero values: muted `—` (`text-[var(--muted)]/50`) with `aria-label="0"` so non-zero slots pop immediately.
- **`Tot` column & `tfoot` summary row**: per-league total slots + confederation-wide totals across all `LP`/`QP` columns and grand total.
- **Legend**: concise footer explaining `LP` (League Phase), `QP` (Qualification Phase), and qualifying drop-down (`C1 QP losers → C2 LP`, `C2 QP losers → C3 LP`).

- [ ] **Step 5: Run tests, typecheck, build, and `impeccable detect`**

Run:
- `npx vitest run src/features/competitions/ConfederationRankingsTable.test.tsx src/features/competitions/confederationRankingsModel.test.ts src/features/competitions/CompetitionsPage.test.tsx`
- `npm run typecheck`
- `C:\Users\Admin\.gemini\config\skills\impeccable\scripts\impeccable.cmd detect --json src/features/competitions/ConfederationRankingsTable.tsx`

Expected: All tests PASS, `typecheck` exits 0, and `impeccable detect` reports zero blocking issues (fix any legitimate findings and re-run).

- [ ] **Step 6: Commit**

```bash
git add docs/superpowers/specs/2026-11-21-confederation-rankings-table-upgrade-design.md docs/superpowers/plans/2026-11-21-confederation-rankings-table-upgrade.md src/features/competitions/ConfederationRankingsTable.tsx src/features/competitions/ConfederationRankingsTable.test.tsx
git commit -m "feat(competitions): split LP/QP columns and show real continental competition names"
```
