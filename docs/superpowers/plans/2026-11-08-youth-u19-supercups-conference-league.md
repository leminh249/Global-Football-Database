# U19 Youth System, Domestic & European Super Cups, Conference League, and Youth League Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement real SVG logos for 13 cup and supercup competitions, add UEFA Conference League, 5 Domestic Super Cups, UEFA Super Cup, and UEFA Youth League, along with a full 23-player U19 squad per club featuring dynamic injury call-ups to the senior team.

**Architecture:** Extend the Player entity with `squad: 'senior' | 'u19'` flag; extend world generation with 23 U19 players per club; adapt lineup selection with dynamic youth call-up on senior injury; schedule Week 1 single-leg Super Cup finals and Youth League knockout rounds with U19-only lineups; update UI with Club U19 tabs and Competitions grouping; provide real official-style SVG logos for all new competitions.

**Tech Stack:** TypeScript, React, Tailwind CSS, Zod, Vitest, SVG Vector Graphics.

**Spec:** [`docs/superpowers/specs/2026-11-08-youth-u19-supercups-conference-league-design.md`](file:///d:/global-football-database/docs/superpowers/specs/2026-11-08-youth-u19-supercups-conference-league-design.md)

## Global Constraints
- Preserve 100% backward compatibility for existing careers and test fixtures (players without `squad` default to `'senior'`).
- Super Cup matches are strictly 1 single-leg final in Week 1 with extra time & penalty shootouts on draw.
- Youth League fixtures strictly field players with `squad === 'u19'`.
- All 13 competitions must have realistic, high-resolution SVG logos registered in `assets-manifest.json`.
- Maintain full referential integrity and pass all 194+ existing test suites.

## Review Focus
1. Backward compatibility: Existing JSON saves where `squad` is undefined must parse safely as `'senior'`.
2. Injury call-up safety: U19 call-ups must only occur when senior players in that position group are unavailable, and cannot exceed matchday squad limits.
3. Youth League eligibility: No senior player may ever appear in a Youth League match lineup or stats.
4. Super Cup honors: Winners of domestic supercups and UEFA Super Cup must have their trophy recorded in club honors.
5. Determinism: World generation with U19 players must remain deterministic for identical seeds.

---

### Task 1: Real Logos for 13 Competitions

**Files:**
- Create/Overwrite: `public/assets/competitions/eng-fa-cup.svg`
- Create/Overwrite: `public/assets/competitions/esp-copa-del-rey.svg`
- Create/Overwrite: `public/assets/competitions/fra-coupe-de-france.svg`
- Create/Overwrite: `public/assets/competitions/ger-dfb-pokal.svg`
- Create/Overwrite: `public/assets/competitions/ita-coppa-italia.svg`
- Create: `public/assets/competitions/eng-community-shield.svg`
- Create: `public/assets/competitions/esp-supercopa.svg`
- Create: `public/assets/competitions/ger-supercup.svg`
- Create: `public/assets/competitions/ita-supercoppa.svg`
- Create: `public/assets/competitions/fra-trophee-des-champions.svg`
- Create: `public/assets/competitions/uefa-conference-league.svg`
- Create: `public/assets/competitions/uefa-super-cup.svg`
- Create: `public/assets/competitions/uefa-youth-league.svg`
- Modify: `src/data/assets-manifest.json`
- Test: `src/lib/assets.test.ts`

- [ ] Write failing test in `src/lib/assets.test.ts` asserting the presence and non-empty size of all 13 SVG competition assets.
- [ ] Run test to verify it fails (RED).
- [ ] Implement high quality, official-style SVG vector graphics for all 13 competitions.
- [ ] Register all 13 logos into `src/data/assets-manifest.json`.
- [ ] Run test to verify it passes (GREEN).

---

### Task 2: Competitions Schema & Seed Data Expansion

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/schema.ts`
- Modify: `src/data/seed/competitions.json`
- Test: `src/domain/schema.test.ts`
- Test: `src/data/clubs.test.ts`

- [ ] Write failing test in `src/domain/schema.test.ts` validating new `CompetitionType` values (`'domestic_super_cup'`, `'continental_super_cup'`, `'youth'`) and `CompetitionFormat` values (`'single_match_final'`, `'youth_knockout'`).
- [ ] Run test to verify it fails (RED).
- [ ] Update `src/domain/types.ts` and `src/domain/schema.ts` with new competition types, formats, and Zod schemas.
- [ ] Add the 8 new competitions (`uefa-conference-league`, `uefa-super-cup`, `eng-community-shield`, `esp-supercopa`, `ger-supercup`, `ita-supercoppa`, `fra-trophee-des-champions`, `uefa-youth-league`) into `src/data/seed/competitions.json`.
- [ ] Run tests in `src/domain/schema.test.ts` and `src/data/clubs.test.ts` to verify they pass (GREEN).

---

### Task 3: U19 Squad Model, Generator & Selector Integration

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/schema.ts`
- Modify: `src/domain/selectors.ts`
- Modify: `src/sim/generation/players.ts`
- Modify: `src/sim/generation/world.ts`
- Test: `src/domain/selectors.test.ts`
- Test: `src/sim/generation/world.test.ts`

- [ ] Write failing test in `src/sim/generation/world.test.ts` asserting each club has 26 senior players and 23 U19 players (ages $\le 19$, positions 3 GK, 7 DEF, 7 MID, 6 FWD).
- [ ] Write failing test in `src/domain/selectors.test.ts` for `getClubPlayers(players, clubId, squad)` and `getClubYouthPlayers(players, clubId)`.
- [ ] Run tests to verify they fail (RED).
- [ ] Update `Player` schema with optional `squad: 'senior' | 'u19'` (default `'senior'`).
- [ ] Update `src/domain/selectors.ts` with squad-aware `getClubPlayers` and `getClubYouthPlayers`.
- [ ] Update `src/sim/generation/players.ts` and `src/sim/generation/world.ts` to generate 23 U19 players per club with realistic youth age distribution (15–19) and high potential.
- [ ] Run tests to verify they pass (GREEN).

---

### Task 4: Dynamic U19 Call-up Engine on Senior Injury

**Files:**
- Modify: `src/sim/match/lineup.ts`
- Test: `src/sim/match/lineup.test.ts`

- [ ] Write failing test in `src/sim/match/lineup.test.ts` verifying that when senior squad has injured players in a position, an available U19 player from that position is called up to the matchday squad.
- [ ] Run test to verify it fails (RED).
- [ ] Implement youth call-up logic in `src/sim/match/lineup.ts` when senior squad depth is compromised by injury or suspension.
- [ ] Run test to verify it passes (GREEN).

---

### Task 5: Super Cups & Youth League Scheduling, Match Sim & Offseason

**Files:**
- Create: `src/sim/schedule/supercup.ts`
- Create: `src/sim/schedule/youth.ts`
- Modify: `src/sim/schedule/calendar.ts`
- Modify: `src/sim/season/advance.ts`
- Modify: `src/sim/season/offseason.ts`
- Test: `src/sim/schedule/supercup.test.ts`
- Test: `src/sim/schedule/youth.test.ts`
- Test: `src/sim/season/lifecycle.test.ts`

- [ ] Write failing tests in `src/sim/schedule/supercup.test.ts` and `src/sim/schedule/youth.test.ts`.
- [ ] Run tests to verify they fail (RED).
- [ ] Implement `generateSuperCupFixtures` for Week 1 (5 domestic supercups + 1 UEFA Super Cup).
- [ ] Implement `generateYouthLeagueFixtures` for the 32 qualified U19 teams.
- [ ] In `src/sim/season/advance.ts`, ensure Youth League matches field U19 players exclusively, and award trophies to club honors for Super Cups and Youth League.
- [ ] In `src/sim/season/offseason.ts`, update qualifications for next season's Super Cups and Youth League.
- [ ] Run tests to verify they pass (GREEN).

---

### Task 6: UI Presentation: Club Page U19 Tabs & Competitions Grouping

**Files:**
- Modify: `src/features/clubs/ClubPage.tsx`
- Modify: `src/features/competitions/CompetitionsPage.tsx`
- Test: `src/features/clubs/ClubPage.test.tsx`
- Test: `src/features/competitions/CompetitionPage.test.tsx`

- [ ] Write failing component test in `src/features/clubs/ClubPage.test.tsx` testing the "Đội một (26)" and "Học viện U19 (23)" tab switching.
- [ ] Run test to verify it fails (RED).
- [ ] Update `ClubPage.tsx` with a sub-navigation tab for Senior Squad vs. U19 Academy, showing player age, potential, rating, and flags.
- [ ] Update `CompetitionsPage.tsx` to group domestic leagues, domestic cups, super cups, continental tournaments, and youth competitions.
- [ ] Run tests to verify they pass (GREEN).

---

### Task 7: Full Suite Verification & Build

**Files:**
- All modified and created files.

- [ ] Run `npm test` across all Vitest suites to verify 0 regressions.
- [ ] Run `npm run lint` to ensure zero ESLint warnings or errors.
- [ ] Run `npm run build` to confirm clean TypeScript check and Vite production build.
