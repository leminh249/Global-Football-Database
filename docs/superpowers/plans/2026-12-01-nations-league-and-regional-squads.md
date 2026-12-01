# 6-Confederation Biennial Nations League & Regional Alternate Squads Plan

**Goal:** Add a UEFA-style biennial Nations League across all 6 confederations (including Russia) running fully in-season alongside friendlies, and keep World Cup nations in overlapping summer regional cups using separate non-World-Cup squads while prioritizing the World Cup squad on the National Team roster.

**Architecture:**
- Add `international_nations_league` competition type and `nations_league` format for all 6 confederations (`UEFA`, `AFC`, `CAF`, `CONCACAF`, `CONMEBOL`, `OFC`), persisted with promotion/relegation tiers in `internationalCycle.nationsLeagueTiers`.
- Run Nations League on even-start seasons (`season.year % 2 === 0`: 2026-27, 2028-29, 2030-31...) entirely inside the 34-week regular season: FIFA break weeks `[4, 8, 14]` in non-WCQ seasons (`year % 4 === 2`, leaving Week 25 + 3-team byes for friendlies) and non-WCQ in-season weeks `[6, 10, 12, 16, 20, 26]` in WCQ-overlapping seasons (`year % 4 === 0`), with League A Finals in Weeks 29 (SF) and 31 (Final + 3rd place).
- Remove World Cup exclusion from regional cups (`AFF`, `WAFF`, `SAFF`, `EAFF`, `CAFA`), keep `nt.squadPlayerIds` as the 26-man World Cup squad, and persist separate 23-man non-WC squads in `season.regionalAlternateSquads` used exclusively when simulating `international_regional` fixtures.

## Review Focus
- `2025-26` (odd year) must not schedule Nations League fixtures so existing inaugural golden snapshot stays unchanged.
- Russia (`country:rus`) must participate in `competition:uefa-nations-league` automatically.
- No team may be double-booked on the same date across WCQ, Nations League, and Friendlies.
- World Cup teams playing regional cups must have zero player overlap between `nt.squadPlayerIds` (World Cup) and `season.regionalAlternateSquads[ntId]` (regional cup), even under emergency backfill.
- Save/load validation (`gameStateSchema` and `parseGameStateFast`) must accept `international_nations_league`, `nations_league`, `nationsLeagueTiers`, and `regionalAlternateSquads`.

## Tasks
1. **Domain types, schema, competitions, and ranking weights**: Add `international_nations_league`, `nations_league`, `nationsLeagueTiers`, `regionalAlternateSquads`, 6 confederation competition entries, and FIFA ranking importance weights (15 group / 25 knockout).
2. **Nations League engine (`src/sim/international/nationsLeague.ts`)**: League A–D partitioning, seeded groups of 3–4, in-season double round-robin scheduling (conflict-free with WCQ & friendlies), promotion/relegation persistence, and in-season Finals (Week 29 SF, Week 31 Final & 3rd place) with honors.
3. **Regional alternate squads (`src/sim/international/tournaments.ts`, `participants.ts`, `advance.ts`)**: Keep World Cup teams in regional cups, build disjoint `season.regionalAlternateSquads` (falling back to U-20 eligible players if needed while never touching the WC squad), and keep `nt.squadPlayerIds` prioritized for World Cup.
4. **Season lifecycle wiring (`advance.ts`, `offseason.ts`, `international/index.ts`)**: Initialize Nations League on even seasons, refresh squads on Nations League weeks, advance Nations League stages in-season, and keep friendlies running normally.
5. **UI & filters (`competitionFilters.ts`, `CompetitionPage.tsx`, `KnockoutBracket.tsx`)**: Show Nations League under International filter, label `League A · Group 1` with Finals/Promotion/Relegation badges, and support single-leg Nations League Finals bracket.
6. **Verification & commit**: Run targeted tests, full `vitest` suite, `tsc`/build, verify clean diff, and commit to `master`.
