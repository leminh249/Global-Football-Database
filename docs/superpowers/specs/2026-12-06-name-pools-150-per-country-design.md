# Design: Expand Name Pools to 150 Combined Names per Country

**Date:** 2026-12-06  
**Scope:** Small change (seed data expansion + source provenance + unit test thresholds)

## Intent & Why
Across the 211 FIFA countries in `src/data/seed/name-pools.json`, 207 countries currently have fewer than 150 combined given names and surnames (`firstNames.length + lastNames.length` ranges from 93 to 148). Expanding all 211 countries to at least 150 combined entries increases name variety across every confederation (UEFA, CONMEBOL, CONCACAF, AFC, CAF, OFC) while keeping generated players, staff, and referees culturally authentic and strictly fictional.

## Goals
- Reach `firstNames.length + lastNames.length >= 150` for all **211** countries.
- Enforce per-country floors of `firstNames.length >= 65` and `lastNames.length >= 50` (yielding at least ~5,000+ first×last combinations per country).
- Default to a balanced ~75 given names + ~75 surnames for standard naming traditions, and lean toward more given names (e.g., 85–100 given + 50–65 surnames) for naturally surname-compact cultures (such as Vietnam, Korea, North Korea, Myanmar, Chinese Taipei/Hong Kong/Macau, and small island states).
- Source additions strictly from online general male given-name and surname references (e.g., Behind the Name, Wikipedia/Wiktionary name & surname lists, national statistics, Forebears), never from football rosters, and record provenance in `src/data/seed/name-pools.sources.json`.
- Preserve 100% of existing `firstNames`, `lastNames`, `middleNames`, and `nameOrder` values, keeping formatting rules intact (trimmed, non-empty, starts with uppercase `\p{Lu}`, no single-letter initials, case-insensitive uniqueness per list).
- Preserve the real football person exclusion guarantee (`isRealFootballName()` in `src/sim/generation/names.ts` backed by `src/data/seed/real-football-names.json`) across players, managers/staff, and referees, verified via `world.test.ts` and `names.test.ts`.
- Commit the completed, verified changes to `master`.

## Non-Goals
- Changing `NamePool` TypeScript interfaces, `generatePersonName()` logic, hyphenation rules, or UI components.
- Modifying existing saved worlds.
- Adding or removing entries from `real-football-names.json` unless verification reveals a real-name leak.

## Anti-Goals
- Generating any real football player, manager, or referee name.
- Adding female-only given names, initials, duplicates, lowercase entries, or culturally mismatched filler.
- Deleting or renaming existing name pool entries.

## Constraints
- All 211 countries in `src/data/seed/countries.json` must remain aligned 1:1 with `src/data/seed/name-pools.json`.
- Existing tests (`namePools.test.ts`, `realFootballNames.test.ts`, `names.test.ts`, `world.test.ts`, and full test suite / build) must pass.
- Untracked files outside this task (e.g. `artifacts/performance/*`) must stay untouched and uncommitted.

## Approaches Considered
1. **Flexible ≥ 150 combined per country (`firstNames >= 65`, `lastNames >= 50`) — Chosen:** Balances ~75/75 by default while respecting surname-compact cultures and microstates. Gives full 211-country coverage, realistic generated names, and high combinatorial diversity (~5,000+ pairs/country) with modest bundle growth (~445 KB → ~620 KB).
2. **Rigid ≥ 75 given + ≥ 75 surnames for all 211 countries — Rejected:** Uniform test rule, but forces obscure or borrowed surnames into surname-compact cultures (Vietnam, Korea, Myanmar, microstates).
3. **Partial expansion for only the smallest countries — Rejected:** Leaves confederations uneven and does not meet the 211-country coverage goal.

## Implementation Decisions & Builder Scope
- **Decided:** Approach 1 thresholds (`firstNames + lastNames >= 150`, `firstNames >= 65`, `lastNames >= 50`), general male name & surname sources only, existing `isRealFootballName` blocklist kept active, commit directly on `master`.
- **Left to implementation:** Grouping the 207 countries by language/naming tradition to research and verify general online name/surname lists efficiently, writing deterministic validation/merge scripts in scratch space, updating `src/data/seed/name-pools.json`, `src/data/seed/name-pools.sources.json`, and `src/data/namePools.test.ts`, and running full verification before committing.
