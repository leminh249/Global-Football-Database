# Confederation Rankings Table Upgrade — Design

**Date:** 2026-11-21  
**Scope:** Small UI refinement in `src/features/competitions/ConfederationRankingsTable.tsx` (+ unit tests)

## Intent & Why

Users checking how many clubs from each domestic league qualify for continental competitions across all 6 confederations currently see a single merged `Direct/Qual` cell (e.g., `3/0`) under generic `C1`, `C2`, `C3` headers. Splitting **League Phase (`LP`)** and **Qualification Phase (`QP`)** into dedicated columns and showing each confederation's actual competition names and logos makes the table immediately scannable and self-explanatory.

## Goals

1. **2-tier grouped table header** for C1, C2, and C3:
   - Top header row displays the confederation's actual competition logo and short name (linked to `/competitions/:competitionId`) sourced from `CONFEDERATION_PYRAMIDS` + `game.competitions`.
   - Second header row splits each tier into **`LP`** (League Phase / direct) and **`QP`** (Qualification Phase) columns with full accessible titles.
2. **Confederation competition summary strip** above the table showing the 3 continental competitions (logo, full name, club count, qualifying ties) for the active confederation tab.
3. **Totals & scanability**:
   - Add a **`Tot`** column per league (total continental slots across C1/C2/C3).
   - Add a **`tfoot` summary row** showing the confederation-wide totals for each `LP` / `QP` column and overall total.
   - Render `0` slot values as a muted `—` so non-zero allocations stand out immediately.
4. **Operate-mode visual polish**:
   - Replace harsh solid badges (`#dc2626`, `#facc15`, `#2563eb`) with restrained, high-contrast tinted pills aligned with the app's dark palette (`--surface`, `--border`, `--accent`), distinguishing C1 (rose/coral), C2 (amber), and C3 (sky) with subtle border + tinted background.
   - Make the `#` and `League` columns sticky on the left for horizontal scrolling on narrow viewports.
   - Keep a concise legend explaining `LP` (League Phase), `QP` (Qualification Phase), and the qualifying drop-down rule (C1 QP losers drop to C2 LP; C2 QP losers drop to C3 LP).

## Non-Goals & Anti-Goals

- Do **not** alter coefficient calculation or qualification scheduling logic in `src/sim/schedule/coefficients.ts` or `src/sim/schedule/continental.ts`.
- Do **not** add a new Sidebar navigation item or `/rankings` route.
- Do **not** clutter the table with extra modals, filters, or heavy chrome.

## Constraints

- Preserve existing `CompetitionsPage` tab integration (`Competitions` | `League rankings`).
- Support all 6 confederations (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) and fall back gracefully to `C1` / `C2` / `C3` labels if a competition ID is absent in a legacy/custom save.
- Maintain WCAG AA contrast, proper table semantics (`scope="colgroup"`, `scope="col"`), `tabular-nums`, and keyboard focus states.

## Approaches Considered

1. **Approach 1 (Selected): In-place upgrade of `ConfederationRankingsTable`** inside *Competitions → League rankings*. Keeps navigation unchanged while delivering separated `LP` / `QP` columns, real competition names/logos, summary strip, totals, and sticky columns.
2. **Approach 2 (Not selected): Standalone `/rankings` page on Sidebar.** Easier to spot from primary nav, but adds route/nav surface beyond what is needed for this refinement.

## Builder Decisions (Agent Calls)

- Include all 3 complementary enhancements (per-league `Tot` + footer totals row, 3-card confederation competition summary strip, and sticky `#`/`League` columns on mobile) since they directly serve scanability and responsive usability.
- Display short names (e.g., *Champions League*, *Libertadores*, *ACL Two*) in the compact table column headers and full names in the summary strip and `title` attributes.
