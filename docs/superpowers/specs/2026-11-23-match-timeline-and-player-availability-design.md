# Match Timeline Redesign, Stoppage Time & Player Availability

**Date:** 2026-11-23
**Status:** Draft (awaiting user approval)

## Intent & Why

1. **Match Timeline (~85% Sofascore-inspired, no video icons):** Replace the single-column verbose event list with a two-sided timeline (Home on the left, Away mirrored on the right) that matches the app's dark emerald theme, keeps chronological order (`1' → FT`), preserves VAR highlights, and renders stoppage-time minutes (`45'+2`, `90'+4`, `105'+1`, `120'+2`) with centered `Additional time X` markers.
2. **Stoppage Time Simulation:** Make match simulation feel authentic by generating randomized stoppage time (up to 15 minutes max) at the end of each half—including both extra-time halves (`105'` and `120'`)—during which goals, fouls/cards, injuries, VAR checks, and substitutions can occur.
3. **Injuries & Suspensions Enforcement & Visibility:** Guarantee injured or suspended players cannot play for their club or national team, fix regular-season international suspension decrements, record match-time absences on lineups for historical accuracy, and surface injury/suspension statuses consistently across Players, Club Squad, National Team Squad, Player Profile, and Match Lineups (`Injuries & Suspensions`).

## Goals, Non-Goals & Anti-Goals

### Goals
- Two-sided chronological (`1' → FT`) match timeline inspired (~85%) by Sofascore's clean layout while preserving the app's dark palette (`--surface`, `--surface-2`, `--border`, `--accent`).
- Randomized stoppage time up to 15 minutes per half (weighted realistically by stoppages in that half, with tail allowance up to 15' for heavy injury/VAR/card halves) across 1st half (`45'+N`), 2nd half (`90'+N`), 1st extra-time half (`105'+N`), and 2nd extra-time half (`120'+N`).
- Full match event simulation (goals, assists, fouls/cards, injuries, VAR, late substitutions) during stoppage-time minutes.
- Strict enforcement that injured or suspended players never appear in Starting XI or Bench for club or national team matches.
- Fix `internationalSuspensionMatches` decrement during regular-season international break weeks.
- Historical snapshot of unavailable players (`absences`) stored on `Lineup` so `MatchLineups` accurately shows `Injuries & Suspensions` for both current and past matches.
- Consistent injury & suspension indicators in:
  1. `PlayersPage` (Status column)
  2. `ClubPage` (Senior & U19 squad tables)
  3. `NationalTeamPage` (Squad table)
  4. `PlayerPage` (Header badges for Injury, Club Suspension, and International Suspension + existing Injury History card)
  5. `MatchLineups` (`Injuries & Suspensions` section per team)

### Non-Goals
- No video highlight buttons or play icons inside goal score pills.
- No reverse-chronological timeline toggle (fixed chronological `1' → FT` per user decision).
- No changes to match strength/xG balance beyond simulating stoppage-time minutes proportionally.

### Anti-Goals
- Breaking existing saved careers (all new `Match`, `MatchEvent`, and `Lineup` fields MUST be optional in TypeScript types and Zod schemas).
- Showing live/current injuries on old historical matches instead of who was actually absent on matchday.
- Introducing light-mode Sofascore colors that clash with the app's dark theme.

## Approaches Considered

- **Approach A (Selected): Full Match-Time Data + Backward-Compatible Schema**
  - Add optional `stoppageMinute?: number` on `MatchEvent`, optional `addedTime?: MatchAddedTime` on `Match`, and optional `absences?: LineupAbsence[]` on `Lineup`.
  - Pros: Accurate historical `Injuries & Suspensions` per match, `Additional time X` pill always renders even if stoppage time had 0 events, 100% compatible with existing saves.
  - Cons: Small schema additions + updating `simulationGolden.test.ts` snapshot.
- **Approach B (Rejected): Live-Derived Absences Without New Persistence Fields**
  - Derive absences from live `state.players` when viewing `MatchLineups`.
  - Rejected because past matches would show today's injuries instead of matchday absences, and `Additional time` pills would vanish when no event occurred in stoppage time.

## Detailed Design

### 1. Domain Types & Schema (`src/domain/types.ts`, `src/domain/schema.ts`)

All additions are optional for full save backward compatibility:

```ts
export interface LineupAbsence {
  playerId: PlayerId;
  reason: 'injured' | 'suspended';
  /** e.g., "Hamstring (3w)" or "Suspended (1m)" */
  detail: string;
}

export interface Lineup {
  formation: Formation;
  starters: PlayerId[];
  bench: PlayerId[];
  captainId: PlayerId;
  absences?: LineupAbsence[];
}

export interface MatchEvent {
  id: string;
  minute: number;
  /** Stoppage-time offset (1..15) for events at 45'+N, 90'+N, 105'+N, 120'+N. */
  stoppageMinute?: number;
  type: MatchEventType;
  clubId?: ClubId;
  playerId?: PlayerId;
  relatedPlayerId?: PlayerId;
  detail?: string;
  scoreAfter?: { home: number; away: number };
  shootoutKick?: number;
}

export interface MatchAddedTime {
  firstHalf: number;
  secondHalf: number;
  extraFirstHalf?: number;
  extraSecondHalf?: number;
}

export interface Match {
  // ...existing fields
  addedTime?: MatchAddedTime;
}
```

### 2. Stoppage Time Simulation (`src/sim/match/engine.ts`)

- Track stoppages during each half: goals, substitutions, injuries, VAR reviews, red cards.
- At the end of each half (`45`, `90`, and for extra time `105`, `120`), compute `addedMinutes` using a weighted formula from half stoppages + RNG variance, clamped to `[1, 15]` (with realistic distribution: typically 1–6' for H1, 2–8' for H2, 1–4' for ET halves, and spikes up to 15' when injuries/VAR/cards pile up or on rare long-stoppage rolls).
- Simulate each stoppage minute `s = 1..addedMinutes` by running the normal `simulateMinute(baseMinute, s)` loop (shots/goals, fouls/cards, injuries, VAR checks). Also support optional `half_time_extra` or `extra_time_half_time`? Keep existing neutral markers (`half_time`, `extra_time_start`, `extra_time_end`, `full_time`) and emit stoppage-time events BEFORE the half's whistle (`half_time` at `45`, `extra_time_end` at `120`, `full_time` at `duration`).
- Event ordering key: `(minute, stoppageMinute ?? 0, originalIndex)` — with neutral half-ending whistles (`half_time`, `extra_time_end`, `full_time`) always placed *after* that half's stoppage-time events!
- Note on extra time: split `91..120` into `91..105` (+ `extraFirstHalf` stoppage minutes at `105'+s`) and `106..120` (+ `extraSecondHalf` stoppage minutes at `120'+s`).

### 3. Injuries & Suspensions Enforcement (`src/sim/match/lineup.ts`, `src/sim/season/advance.ts`)

- **`selectLineup()`**:
  - Already excludes `player.injury !== null` and suspended players (`internationalSuspensionMatches > 0` for international, `suspensionMatches > 0` for club) from `starters` and `bench`.
  - Collect every excluded senior/called-up player whose exclusion reason is `injury !== null` or `suspended` into `absences: LineupAbsence[]` (sorted: injured first, then suspended, then by overall rating descending) and attach `absences` to the returned `Lineup`.
  - Ensure `detail` clearly describes the reason:
    - Injured: `${player.injury.type} · ${player.injury.weeksOut}w`
    - Suspended: `Suspended (${matches}m)` (or `Intl ban (${matches}m)` for international matches).
- **`advance.ts` (`recoverPlayers` & international breaks):**
  - Track `nationalTeamsWithFixture: Set<NationalTeamId>` in `advanceWeek`.
  - When a player has `(player.internationalSuspensionMatches ?? 0) > 0`, did NOT play (`!playedPlayerIds.has(player.id)`), and belongs to a national team in `nationalTeamsWithFixture` (or their `nationalityId` / `capTiedCountryId` senior/U20 team played an international fixture that week), decrement `internationalSuspensionMatches` by 1.
- **`squads.ts`:**
  - Verify emergency backfill in `refreshNationalTeamSquads` never lets an injured player take the pitch (already guaranteed by `selectLineup`), and keep suspended players visible in the squad so their suspension badge shows in NT Squad and Match Lineups.

### 4. Timeline UI (`src/features/matches/MatchTimeline.tsx`)

- **Chronological order (`1' → FT`)**, 2-sided layout:
  - **Home events (`event.clubId === match.homeClubId`)**: aligned to the left half (`w-full sm:w-1/2 sm:pr-4`), reading left-to-right:
    `[minute] [icon] [score pill (goals only, no video icon)] [Primary Player link] [Secondary muted text]`
  - **Away events (`event.clubId === match.awayClubId`)**: aligned to the right half (`w-full sm:w-1/2 sm:ml-auto sm:pl-4`), mirrored right-to-left:
    `[Secondary muted text] [Primary Player link] [score pill (goals only, no video icon)] [icon] [minute]`
  - **Format by event type:**
    - `goal` / `penalty_goal` / `own_goal`: score pill (`1 – 0`, clean bordered pill in accent/rose tone, NO play/video icon), scorer name (link to `/players/:id`), muted secondary text (assist player name, or `Pen`, or `OG`).
    - `substitution`: `SubstitutionIcon`, player coming ON in primary text, player going OFF in muted text.
    - `yellow_card` / `second_yellow` / `red_card`: card icon, player name, muted reason if present (`detail`, e.g. `Foul`, `2nd yellow`).
    - `injury`: `InjuryCrossIcon`, injured player name, muted injury type (`event.detail`, e.g. `Shoulder`).
    - `var_*`: retains the `VAR` tone-colored badge + `VarMonitorIcon` + subtle sky-tinted pill/row container on the team's side, with concise player + decision/reason.
    - `penalty_miss` / `penalty_shootout_*`: icon + player name + muted `Pen missed` / `Pen #K`.
  - **Centered markers:**
    - `Additional time X` pill inserted right before stoppage-time events (or right before `HT`/`FT`/`ET` if `addedTime` is present for that half, even with 0 stoppage events).
    - Period dividers (`HT 1 – 0`, `ET`, `AET 2 – 2`, `PEN 4 – 3`, `FT 2 – 1`) centered with horizontal hairlines.
  - **Minute formatting:** `event.stoppageMinute ? "${event.minute}'+${event.stoppageMinute}" : "${event.minute}'"`.

### 5. Player Availability UI Across 5 Surfaces

Create a shared, compact domain component `PlayerAvailabilityBadges` (`src/components/domain/PlayerAvailabilityBadge.tsx`) that renders crisp, accessible badges matching the app's dark palette:
- **Injured:** rose pill with `InjuryCrossIcon` (`Injured · Hamstring (2w)` in full mode, `Injured (2w)` or icon+tooltip in compact table mode).
- **Club Suspended:** amber/red card badge (`Suspended (1m)`).
- **Intl Suspended:** amber/red card badge (`Intl ban (1m)`).

Integrated into:
1. **`PlayersPage.tsx`**: Status column shows `Injured` / `Suspended` / `Intl ban` badges when applicable (instead of only `Active` / `Retired`).
2. **`ClubPage.tsx`**: Squad tables (Senior & U19) display injury and club suspension badges next to the player name (or in a dedicated Status cell).
3. **`NationalTeamPage.tsx`**: Squad table displays injury and international suspension badges so it's immediately clear who cannot play for the national team.
4. **`PlayerPage.tsx`**: Header displays `Injured` badge (with injury type & weeks out), `Suspended (Xm)` (club), and `Intl suspended (Xm)` (national team), in addition to the existing `InjuryHistoryCard`.
5. **`MatchLineups.tsx`**: Add an **Injuries & Suspensions** section inside each `TeamLineup` card (below Bench, above Coach) listing `lineup.absences`:
   - Shows position, flag, player link, and icon+reason badge (`InjuryCrossIcon` + injury type/weeks, or `RedCardIcon` + suspension detail).
   - If `lineup.absences` is empty (or absent on legacy saves), show a subtle muted line `None` (or omit for legacy saves where `absences === undefined`).

## What's Left to the Builder
- Exact CSS spacing, responsive breakpoints for narrow screens, and subtle hover/focus polish following the `impeccable` skill's craft floor.
- Updating unit tests (`lineup.test.ts`, `engine.test.ts`, `advance.test.ts`, `MatchPage.test.tsx`, `PlayerPage.test.tsx`, `PlayersPage.test.tsx`, `ClubPage.test.tsx`, `NationalTeamsPage.test.tsx`, `simulationGolden.test.ts`).
