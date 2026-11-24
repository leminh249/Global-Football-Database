# International Tournaments: Hosts, Multi-Stadium Venues, Pot Draw & Slot Schedule

**Date:** 2026-11-24  
**Size:** Small change (focused updates to `src/sim/international/`, `src/domain/`, and `src/features/competitions/`).

## Intent & Why

Currently, only the FIFA World Cup and UEFA Euro have pre-tournament draws, host nations, and fixture venue labels; every fixture at a host nation resolves to a single stadium (`host.stadium`); group draws place Pot 2/3/4 into fixed positions 2/3/4; group stage fixtures use a shuffled round-robin; and Copa América pulls in CONCACAF guest teams.

This change brings consistent, realistic major-tournament behavior to all 7 senior international tournaments (`international_tournament`): multiple host stadiums, pot-based draws with randomized non-Pot-1 group slots, fixed slot-based group schedules, and strictly continental rosters (no guest nations).

## Scope, Goals & Non-Goals

### Goals
- **7 senior tournaments covered**: FIFA World Cup, UEFA Euro, AFC Asian Cup, CONMEBOL Copa América, CAF AFCON, CONCACAF Gold Cup, OFC Nations Cup.
- **No guest teams**: Remove `allowGuestsFrom` from Copa América. Copa América runs with the 10 CONMEBOL nations split into **2 groups of 5 teams** (top 2 per group advance to Semi-Finals → Final + 3rd place).
- **1–4 Hosts & Multi-Stadium Venues**: All 7 tournaments select 1–4 hosts (`pickHostCount`) and assign matches across multiple stadiums belonging to the host nation(s), not a single fixed stadium per host.
- **Pot Draw with Randomized Group Slots (`X1..XN`)**:
  - Pot 1 teams are placed in slot `1` of each group (`A1`, `B1`, ...), with hosts seeded into separate Pot 1 slots first (any co-hosts beyond `groupCount` enter the remaining pots normally while remaining official hosts).
  - Teams from Pots 2..N drawn into group `X` are assigned **randomly** to unoccupied slots `X2..XN` (e.g., a Pot 2 team drawn into Group B can land in `B2`, `B3`, or `B4`).
  - Save the drawn `pots` in `TournamentDraw` so the UI displays both Pots and Groups with slot labels (`A1`, `A2`, ...).
- **Fixed Slot-Based Group Stage Schedule** (for the 7 drawn tournaments):
  - **4-team groups (`[1, 2, 3, 4]`)**:
    - MD1: `1 vs 2`, `3 vs 4`
    - MD2: `1 vs 3`, `2 vs 4`
    - MD3: `4 vs 1`, `2 vs 3`
  - **5-team groups (`[1, 2, 3, 4, 5]`, Copa América)**:
    - MD1: `1 vs 2`, `3 vs 4` (5 bye)
    - MD2: `1 vs 3`, `2 vs 5` (4 bye)
    - MD3: `4 vs 1`, `3 vs 5` (2 bye)
    - MD4: `1 vs 5`, `2 vs 4` (3 bye)
    - MD5: `2 vs 3`, `4 vs 5` (1 bye)
    - Compacted into 3 offseason weeks via existing `compactIntoThreeWeeks`.

### Non-Goals
- Do not change U-20 / U-19 youth tournaments, regional sub-confederation cups (AFF, WAFF, SAFF, EAFF, CAFA), World Cup Qualifiers, or friendlies.
- Do not change knockout bracket progression rules or match simulation physics.

### Constraints
- **Backward compatibility**: New fields (`Fixture.venueStadium`, `Fixture.venueCity`, `TournamentDraw.pots`) must be optional in TypeScript types, Zod schema (`src/domain/schema.ts`), and `getFixtureVenueLabel` so existing saves load and render cleanly.
- **Determinism**: All host selection, stadium picking, pot draws, and slot shuffling must use the seeded `Rng`.
- **World Cup draw rules**: Preserve FIFA confederation constraints (max 2 UEFA, max 1 other confederation per group) while still randomizing slots `X2..X4` for Pots 2–4.

## Approaches Considered

1. **Approach A (Chosen) — Persist per-fixture venue fields & drawn pots**
   - Add optional `venueStadium?: string` and `venueCity?: string` to `Fixture`, and `pots?: NationalTeamId[][]` to `TournamentDraw`.
   - Pick a stadium from the host nation's multi-stadium pool when creating each group-stage and knockout fixture.
   - *Tradeoff*: Small schema/type update, but preserves exact drawn pots (cannot be reconstructed after slot randomization) and freezes each match's stadium cleanly.
2. **Approach B (Rejected) — Keep schema unchanged, derive stadium dynamically on render**
   - Hash `fixture.id` inside `getFixtureVenueLabel` to pick a club stadium, and omit Pots from `TournamentDrawPanel`.
   - *Tradeoff*: Fewer schema edits, but loses Pot history on the Draw tab and makes match venues dependent on mutable club state at render time.

## Decisions & What's Left to the Builder

- **Shared drawn-tournament check**: Export `DRAWN_TOURNAMENT_IDS` / `isDrawnTournament(competitionId)` from `src/sim/international/` and reuse it in both `tournaments.ts` and `CompetitionPage.tsx`.
- **Multi-stadium pool (`src/sim/international/venues.ts`)**: Collect distinct `{ stadium, city }` entries from clubs in each host country sorted by `capacity` descending (capped at e.g. 10 per host). If a host country has fewer than 2 club stadiums (e.g. small OFC nations), fall back cleanly to available club stadiums plus a deterministic national venue fallback so every match gets a valid venue label.
- **UI (`TournamentDrawPanel.tsx`)**: Render Hosts, Pots (when `draw.pots` exists), and Groups with slot badges (`A1`, `A2`, `A3`, `A4`...).
- **Builder's call**: Exact styling of the Pots section and slot badges in `TournamentDrawPanel.tsx`, and exact stadium pool cap per host country.
