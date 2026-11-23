# Match Timeline Redesign, Stoppage Time & Player Availability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add randomized stoppage time (up to 15' per half including extra time and VAR) to match simulation, redesign the match timeline into a two-sided chronological (~85% Sofascore, no video icon) dark-theme view, enforce and fix club/international injury & suspension eligibility, and surface availability badges across Players, Club, National Team, Player Profile, and Match Lineups (`Injuries & Suspensions`).

**Architecture:** Extend `Lineup`, `MatchEvent`, and `Match` with strictly optional fields (`absences`, `stoppageMinute`, `addedTime`) so existing saved worlds remain valid. Record matchday absences in `selectLineup`, decrement `internationalSuspensionMatches` in `advanceWeek`, and simulate stoppage-time minutes in `simulateMatch`. Build a reusable `PlayerAvailabilityBadge` component and redesign `MatchTimeline` + `MatchLineups` using the existing dark design tokens.

**Tech Stack:** TypeScript, React 19, Tailwind CSS, Zod, Vitest, React Testing Library.

**Spec:** [2026-11-23-match-timeline-and-player-availability-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-11-23-match-timeline-and-player-availability-design.md)

## Global Constraints

- All new fields on `Lineup`, `MatchEvent`, and `Match` MUST be optional in both `src/domain/types.ts` and `src/domain/schema.ts` for full backward compatibility with saved careers.
- Timeline order MUST be strictly chronological (`1' → FT`), never reversed.
- Timeline design MUST NOT include video highlight / play icons on goal score pills, and MUST preserve the app's dark theme tokens (`--surface`, `--surface-2`, `--border`, `--accent`, `--text`, `--muted`).
- Stoppage time MUST be randomized up to a maximum of `15` minutes per half (`1..15`), applying to 1st half (`45'+N`), 2nd half (`90'+N`), 1st extra-time half (`105'+N`), and 2nd extra-time half (`120'+N`), with full event simulation (goals, fouls/cards, injuries, VAR).
- Injured (`player.injury !== null`) or suspended (`suspensionMatches > 0` for club, `internationalSuspensionMatches > 0` for international) players MUST NEVER appear in `starters` or `bench`.
- Before any UI edits (Tasks 4 & 5), read `impeccable` `reference/craft-floor.md` per installed skill rules.

## Review Focus

1. **Legacy saved match without `addedTime`, `stoppageMinute`, or `absences`:** `MatchTimeline` and `MatchLineups` must render cleanly without crashing or showing empty/broken `Additional time` pills or bogus absences. (Pinned in Tasks 1, 4, 5)
2. **Stoppage-time event ordering vs period whistles:** A `45'+3` goal must appear *before* `HT` (minute 45, no stoppageMinute), and a `90'+5` card must appear *before* `FT` (minute 90) or `ET` start. (Pinned in Tasks 3, 4)
3. **Zero-event stoppage time:** Even when a half has 0 events during stoppage time, `Additional time X` must still appear right before `HT`/`FT`/`ET` when `match.addedTime` is defined. (Pinned in Task 4)
4. **Dual status (injured AND suspended simultaneously):** `PlayerAvailabilityBadge` and `Lineup.absences` must handle a player who is both injured and suspended without dropping status information or duplicating the player in `absences`. (Pinned in Tasks 2, 5)
5. **Regular-season international break suspension decrement:** A player with `internationalSuspensionMatches = 1` who sits out an international fixture during a regular-season break week must have it decremented to `0`, while a player whose national team did not play keeps `1`. (Pinned in Task 2)

---

### Task 1: Domain Types & Zod Schema Extensions

**Files:**
- Modify: `src/domain/types.ts:358-412`
- Modify: `src/domain/schema.ts:354-440`
- Test: `src/domain/schema.test.ts`

**Interfaces:**
- Produces:
  - `LineupAbsence`: `{ playerId: PlayerId; reason: 'injured' | 'suspended'; detail: string }`
  - `Lineup.absences?: LineupAbsence[]`
  - `MatchEvent.stoppageMinute?: number` (integer `1..15`)
  - `MatchAddedTime`: `{ firstHalf: number; secondHalf: number; extraFirstHalf?: number; extraSecondHalf?: number }`
  - `Match.addedTime?: MatchAddedTime`

- [ ] **Step 1: Write failing schema tests in `src/domain/schema.test.ts`**
  Add tests verifying:
  - A `Match` with `stoppageMinute` (1..15), `addedTime` (regular & extra time), and `homeLineup.absences` passes `gameStateSchema.safeParse`.
  - A `Match` with `stoppageMinute: 16` or `stoppageMinute: 0` fails validation.
  - A legacy `Match` without `stoppageMinute`, `addedTime`, or `absences` continues to pass validation.
- [ ] **Step 2: Run schema tests to confirm failure**
  Run: `npx vitest run src/domain/schema.test.ts`
  Expected: FAIL on new fields/constraints.
- [ ] **Step 3: Update `src/domain/types.ts` and `src/domain/schema.ts`**
  - Add `LineupAbsence`, `MatchAddedTime`, and optional `absences`, `stoppageMinute`, `addedTime` fields in `src/domain/types.ts`.
  - Add `lineupAbsenceSchema`, `matchAddedTimeSchema`, optional `absences` on `lineupSchema`, optional `stoppageMinute: z.number().int().min(1).max(15).optional()` on `matchEventSchema`, and optional `addedTime` on `matchSchema` in `src/domain/schema.ts`.
- [ ] **Step 4: Run schema tests to confirm pass**
  Run: `npx vitest run src/domain/schema.test.ts`
  Expected: PASS.

---

### Task 2: Lineup Absences Snapshot & International Suspension Decrement Fix

**Files:**
- Modify: `src/sim/match/lineup.ts:76-234`
- Modify: `src/sim/season/advance.ts:224-320`
- Test: `src/sim/match/lineup.test.ts`
- Test: `src/sim/season/advance.test.ts`

**Interfaces:**
- Consumes: `LineupAbsence` from Task 1.
- Produces:
  - `selectLineup(input: LineupSelectionInput): Lineup` now populates `absences: LineupAbsence[]` with every excluded injured or suspended player from `input.players` (injured takes precedence if both, with combined detail e.g. `"Hamstring · 2w, Suspended (1m)"`), sorted injured-first then suspended then by overall descending.
  - `recoverPlayers` in `src/sim/season/advance.ts` decrements `internationalSuspensionMatches` for players who sat out when their national team had a fixture that week.

- [ ] **Step 1: Write failing tests in `src/sim/match/lineup.test.ts` and `src/sim/season/advance.test.ts`**
  - In `lineup.test.ts`:
    - Assert injured player and club-suspended player are excluded from `starters` & `bench` AND recorded in `lineup.absences` with accurate `reason` and `detail`.
    - Assert international-suspended player is excluded when `isInternational: true` AND recorded in `lineup.absences`, while club-only suspension does not exclude them from international matches.
    - Assert a player who is both injured and suspended appears once in `absences` with `reason: 'injured'` and detail mentioning both.
  - In `advance.test.ts`:
    - Assert that after an international break week where a player's national team plays, a player with `internationalSuspensionMatches: 1` did not play and has `internationalSuspensionMatches` decremented to `0`.
- [ ] **Step 2: Run tests to verify failure**
  Run: `npx vitest run src/sim/match/lineup.test.ts src/sim/season/advance.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement `absences` recording in `src/sim/match/lineup.ts` and NT suspension decrement in `src/sim/season/advance.ts`**
  - In `selectLineup`: build `absences` from `seniorUnavailable` where `player.injury !== null || suspended` (fitness-only exclusions are not injuries/suspensions).
  - In `advanceWeek` / `recoverPlayers`: collect `nationalTeamsWithFixture` from week fixtures where `isNationalTeamId(clubId)`, map to their `squadPlayerIds` (plus `nationalityId`/`capTiedCountryId` if senior/U20 team played), and decrement `internationalSuspensionMatches` when `!playedPlayerIds.has(player.id)`.
- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run src/sim/match/lineup.test.ts src/sim/season/advance.test.ts`
  Expected: PASS.

---

### Task 3: Stoppage Time Simulation in Match Engine

**Files:**
- Modify: `src/sim/match/engine.ts`
- Test: `src/sim/match/engine.test.ts`

**Interfaces:**
- Consumes: `MatchEvent.stoppageMinute`, `MatchAddedTime`, `Match.addedTime` from Task 1.
- Produces:
  - `simulateMatch(input: MatchSimulationInput): MatchSimulationResult` sets `match.addedTime` (`firstHalf`, `secondHalf`, plus `extraFirstHalf` and `extraSecondHalf` when `duration === 120`), simulates `1..15` stoppage minutes at the end of each half (45, 90, 105, 120) with full event simulation (goals, fouls/cards, injuries, VAR), and sorts `match.events` so stoppage-time events occur *before* their half's whistle (`half_time`, `extra_time_end`, `full_time`).

- [ ] **Step 1: Write failing tests in `src/sim/match/engine.test.ts`**
  - Assert simulated 90-min matches populate `match.addedTime.firstHalf` and `match.addedTime.secondHalf` within `[1, 15]`.
  - Assert across a batch of seeded matches, stoppage-time events (`stoppageMinute >= 1 && stoppageMinute <= 15`) occur at minutes 45 and 90 (including goals/fouls/cards/VAR), and every `45'+N` event appears *before* `half_time` and every `90'+N` event appears *before* `full_time` / `extra_time_start`.
  - Assert a 120-min knockout match populates `extraFirstHalf` and `extraSecondHalf` within `[1, 15]` and places `120'+N` events before `extra_time_end` and `full_time`.
- [ ] **Step 2: Run engine tests to confirm failure**
  Run: `npx vitest run src/sim/match/engine.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement stoppage time in `src/sim/match/engine.ts`**
  - Add `computeAddedTime(halfStoppages: number, half: 'h1' | 'h2' | 'et1' | 'et2', rng: Rng): number` returning an integer in `[1, 15]` (weighted by half goals/subs/injuries/VAR/red cards plus RNG variance, allowing rare high-stoppage halves up to 15').
  - Thread optional `stoppageMinute?: number` through `pushEvent`, `simulateMinute`, `takeShot`, `commitFoul`, `injurePlayer`, `replacePlayer`, and VAR checks.
  - Run stoppage minutes `1..firstHalf` at `minute = 45` before pushing `half_time`; `1..secondHalf` at `minute = 90` before `full_time` (or `extra_time_start`); and for extra time split `91..105` + `extraFirstHalf` at `105` and `106..120` + `extraSecondHalf` at `120` before `extra_time_end` / `full_time`.
  - Preserve chronological event order without breaking whistle placement (events are already emitted in exact chronological order, so preserve insertion order by `(minute, isPeriodEndWhistle ? 1 : 0, stoppageMinute ?? 0, index)`).
- [ ] **Step 4: Run engine tests to confirm pass**
  Run: `npx vitest run src/sim/match/engine.test.ts src/sim/match/engine.edge.test.ts src/sim/match/internationalMatch.test.ts`
  Expected: PASS.

---

### Task 4: Two-Sided Chronological Match Timeline UI

**Files:**
- Modify: `src/features/matches/MatchTimeline.tsx`
- Modify: `src/features/matches/MatchPage.test.tsx`

**Interfaces:**
- Consumes: `Match.addedTime`, `MatchEvent.stoppageMinute`, `MatchEvent.clubId`, `MatchEvent.playerId`, `MatchEvent.relatedPlayerId`, `MatchEvent.detail`, `MatchEvent.scoreAfter`.
- Produces: Redesigned `MatchTimeline` component.

- [ ] **Step 1: Read `impeccable` craft-floor reference**
  Read `C:\Users\Admin\.gemini\config\skills\impeccable\reference\craft-floor.md` before editing UI.
- [ ] **Step 2: Write failing tests in `src/features/matches/MatchPage.test.tsx`**
  - Assert home events align left and away events align right in chronological order (`1' → FT`).
  - Assert stoppage-time events display formatted minutes (`45'+2`, `90'+4`) and centered `Additional time X` pills appear before `HT` and `FT` (even when a half had 0 stoppage events).
  - Assert goal rows show a score pill (e.g., `1 - 0`) with NO video/play icon, clickable player links, and muted assist/sub/reason text.
  - Assert VAR events render with the `VAR` badge on the team's side.
  - Assert legacy matches without `addedTime`/`stoppageMinute` render cleanly without `Additional time` pills.
- [ ] **Step 3: Run MatchPage tests to verify failure**
  Run: `npx vitest run src/features/matches/MatchPage.test.tsx`
  Expected: FAIL.
- [ ] **Step 4: Implement two-sided chronological `MatchTimeline` in `src/features/matches/MatchTimeline.tsx`**
  - Build structured chronological timeline items inserting centered `Additional time X` pills before each half's stoppage events (or before the half whistle if 0 stoppage events occurred) when `match.addedTime` is present.
  - Render Home events left-aligned (`minute | icon | [score pill] | Primary player link | muted secondary`) and Away events right-aligned mirrored (`muted secondary | Primary player link | [score pill] | icon | minute`).
  - Render centered neutral dividers (`HT 1–0`, `ET`, `AET`, `PEN`, `FT 2–1`) with subtle horizontal hairlines matching `--border`.
  - Keep VAR events accented with `VAR` badge and subtle sky tint on the relevant team's side.
- [ ] **Step 5: Run MatchPage tests to verify pass**
  Run: `npx vitest run src/features/matches/MatchPage.test.tsx`
  Expected: PASS.

---

### Task 5: Player Availability Badges & Match Lineups `Injuries & Suspensions`

**Files:**
- Create: `src/components/domain/PlayerAvailabilityBadge.tsx`
- Modify: `src/components/domain/index.ts`
- Modify: `src/features/players/PlayersPage.tsx`
- Modify: `src/features/clubs/ClubPage.tsx`
- Modify: `src/features/nationalTeams/NationalTeamPage.tsx`
- Modify: `src/features/players/PlayerPage.tsx`
- Modify: `src/features/matches/MatchLineups.tsx`
- Test: `src/features/matches/MatchPage.test.tsx`, `src/features/players/PlayerPage.test.tsx`, `src/features/players/PlayersPage.test.tsx`, `src/features/clubs/ClubPage.test.tsx`, `src/features/nationalTeams/NationalTeamsPage.test.tsx`

**Interfaces:**
- Consumes: `Player.injury`, `Player.suspensionMatches`, `Player.internationalSuspensionMatches`, `Lineup.absences`.
- Produces:
  - `PlayerAvailabilityBadges({ player, scope?: 'all' | 'club' | 'international', compact?: boolean })` exported from `src/components/domain`.
  - `Injuries & Suspensions` section in `TeamLineup` (`MatchLineups.tsx`).

- [ ] **Step 1: Write failing tests across the 5 UI test files**
  - `MatchPage.test.tsx`: assert `Injuries & Suspensions` section renders `lineup.absences` with player link, injury/suspension icon & detail, and handles legacy matches (`absences === undefined`) gracefully.
  - `PlayersPage.test.tsx`: assert injured/suspended players display injury/suspension badges in Status column instead of plain `Active`.
  - `ClubPage.test.tsx`: assert club squad table shows injury/club-suspension badges for unavailable players.
  - `NationalTeamsPage.test.tsx` (or `InternationalViews.test.tsx`): assert NT squad table shows injury and international suspension badges.
  - `PlayerPage.test.tsx`: assert Player Profile header shows `Injured` badge (with type/weeks), `Suspended (Xm)` for club, and `Intl suspended (Xm)` for national team.
- [ ] **Step 2: Run UI tests to verify failure**
  Run: `npx vitest run src/features/matches/MatchPage.test.tsx src/features/players/PlayerPage.test.tsx src/features/players/PlayersPage.test.tsx src/features/clubs/ClubPage.test.tsx src/features/matches/InternationalViews.test.tsx`
  Expected: FAIL.
- [ ] **Step 3: Create `src/components/domain/PlayerAvailabilityBadge.tsx` and export from `src/components/domain/index.ts`**
  - Render rose injury pill (`InjuryCrossIcon` + type/weeks) and red/amber suspension pill (`RedCardIcon` + `Suspended (Xm)` / `Intl ban (Xm)`), supporting `scope: 'all' | 'club' | 'international'` and `compact` mode for dense tables.
- [ ] **Step 4: Integrate across all 5 surfaces**
  - `PlayersPage.tsx`: show `PlayerAvailabilityBadges` in Status column when injured/suspended (fall back to `Active` / `Retired`).
  - `ClubPage.tsx`: show `PlayerAvailabilityBadges` (`scope="club"`, `compact`) in Senior & U19 squad tables next to player name.
  - `NationalTeamPage.tsx`: show `PlayerAvailabilityBadges` (`scope="international"`, `compact`) in NT squad table next to player name.
  - `PlayerPage.tsx`: show `PlayerAvailabilityBadges` (`scope="all"`) in the profile header so injury, club suspension, and international suspension are all immediately visible.
  - `MatchLineups.tsx`: add `Injuries & Suspensions` section inside `TeamLineup` rendering `lineup.absences` (when defined) with position, flag, player link, and injury/suspension icon + detail.
- [ ] **Step 5: Run UI tests to verify pass**
  Run: `npx vitest run src/features/matches/MatchPage.test.tsx src/features/players/PlayerPage.test.tsx src/features/players/PlayersPage.test.tsx src/features/clubs/ClubPage.test.tsx src/features/matches/InternationalViews.test.tsx`
  Expected: PASS.

---

### Task 6: Golden Snapshot Update & Full Verification

**Files:**
- Modify: `src/test/simulationGolden.test.ts` (update expected `GOLDEN_HASH` and `GOLDEN_BYTES` for stoppage time + lineup absences)

- [ ] **Step 1: Run full test suite & typecheck**
  Run: `npx tsc --noEmit && npx vitest run`
- [ ] **Step 2: Update `simulationGolden.test.ts` hash/bytes if only golden snapshot differs, then re-run**
  Run: `npx vitest run src/test/simulationGolden.test.ts`
  Expected: PASS.
- [ ] **Step 3: Run production build check**
  Run: `npm run build`
  Expected: Build succeeds cleanly with 0 errors.
