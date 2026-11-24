# International Knockout Bracket Seeding (Avoid Early Same-Group Rematches)

**Date:** 2026-11-24  
**Size:** Small change (1 new pure module `src/sim/international/knockoutBracket.ts` + unit tests + wiring in `src/sim/international/tournaments.ts`).

## Intent & Why

Currently in `advanceSummerTournamentStages` (`src/sim/international/tournaments.ts`), knockout pairs for 8-group (32-team World Cup), 6-group (24-team Euro / Asian Cup / AFCON / U-20 WC), 4-group (16-team Gold Cup / U-20 AFC), and 3-group (12-team WAFF / U-20 CAF & CONCACAF) tournaments place teams from the same group into adjacent ties or the same bracket half. Because subsequent rounds pair adjacent tie winners (`results[0] vs results[1]`, `results[2] vs results[3]`, ...), teams from the same group meet as early as Round 1 (3-group SF) or Round 2 (World Cup/Euro QF, Gold Cup SF).

This change aligns all international tournament knockout brackets with official FIFA World Cup and UEFA Euro bracket seeding so teams from the same group are separated onto opposite halves wherever structurally possible.

## Scope, Goals & Non-Goals

### Goals
- Apply separated knockout bracket seeding to **all international tournaments** that use `advanceSummerTournamentStages` (World Cup, all 6 senior continental cups, U-20 World Cup, continental U-19/U-20 championships, and regional cups).
- **8 groups (32-team World Cup → R16)**: FIFA standard opposite-half bracket:
  - Top half (SF1): `1A vs 2B`, `1C vs 2D` (QF1); `1E vs 2F`, `1G vs 2H` (QF2)
  - Bottom half (SF2): `1B vs 2A`, `1D vs 2C` (QF3); `1F vs 2E`, `1H vs 2G` (QF4)
  - Same-group 1st & 2nd cannot meet until the Final (or 3rd-place match).
- **6 groups (24-team Euro, Asian Cup, AFCON, U-20 WC → R16)**: Official UEFA Euro 2024 bracket:
  - Top half (SF1): `1B vs 3rd(B)`, `1A vs 2C` (QF1); `1F vs 3rd(F)`, `2D vs 2E` (QF2)
  - Bottom half (SF2): `1E vs 3rd(E)`, `1D vs 2F` (QF3); `1C vs 3rd(C)`, `2A vs 2B` (QF4)
  - All 6 groups' 1st & 2nd place teams sit on opposite halves (cannot meet until Final).
  - Official 15-combination UEFA third-place lookup table guarantees 0 same-group R16 rematches and standard tournament progression.
- **4 groups (16-team Gold Cup, U-20 AFC → QF)**: Standard opposite-half bracket:
  - Top half (SF1): `1A vs 2B`, `1C vs 2D`
  - Bottom half (SF2): `1B vs 2A`, `1D vs 2C`
  - Same-group 1st & 2nd cannot meet until the Final.
- **3 groups (12-team WAFF, U-20 CAF/CONCACAF → SF)**:
  - Pair `bestRunner` against a group winner from a **different** group (if `bestRunner` is from Group A: `1B vs 2A` and `1A vs 1C`; if from Group B or C: `1A vs bestRunner` and `1B vs 1C`), guaranteeing 0 same-group Semi-Finals.
- **2 groups (Copa América, OFC, AFF, SAFF, U-19 → SF)**: Preserve `1A vs 2B`, `1B vs 2A` (opposite halves).

### Non-Goals
- Do not change group-stage scheduling, qualification rules, third-place tiebreakers (`getBestRankedTierRows`), or `KnockoutBracket.tsx` UI (which already renders ties in `round` order matching adjacent-pair progression).

### Constraints
- Keep `knockoutBracket.ts` pure (no `GameState`/`Season` mutation, deterministic output).
- Keep a safe fallback for any unexpected/sparse third-place input so exotic custom worlds never crash.

## Approaches Considered

1. **Approach A (Chosen) — Dedicated pure module `src/sim/international/knockoutBracket.ts` with official UEFA 15-combination table**
   - Encapsulates all 8/6/4/3/2-group bracket builders as pure functions consumed by `advanceSummerTournamentStages`.
   - *Tradeoff*: Adds 1 small source file + 1 dedicated unit test file, keeps `tournaments.ts` lean, and enables exhaustive unit tests across all 15 third-place combinations and all bracket sizes.
2. **Approach B (Rejected) — Inline edits in `tournaments.ts` with backtracking for 3rd-place assignment**
   - Avoids adding a file, but grows `tournaments.ts` further and does not guarantee exact parity with UEFA's official 15-combination table.

## Decisions & What's Left to the Builder

- Export pure builders (`buildWorldCup32Bracket`, `build24TeamBracket`, `build16TeamBracket`, `build12TeamBracket`, `build2GroupBracket`) from `src/sim/international/knockoutBracket.ts`.
- Wire `advanceSummerTournamentStages` in `src/sim/international/tournaments.ts` to call these builders.
- Unit-test all 15 UEFA third-place combinations, opposite-half separation for 8/6/4/2-group brackets, and same-group avoidance for all 3 possible `bestRunner` groups in 3-group brackets.
