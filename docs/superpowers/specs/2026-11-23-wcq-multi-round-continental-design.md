# Multi-Round World Cup Qualification, Continental Cup Qualification & Best-Ranked Cross-Group Tables

## Intent & Why

World Cup qualification (WCQ) in the current simulation runs only a single group stage per confederation (groups of 4 for everyone except CONMEBOL) and is completely disconnected from continental championships (Euro, Asian Cup, AFCON, Gold Cup, OFC Nations Cup), which currently just pick the top N teams by FIFA rank. In addition, cross-group comparisons currently compare raw points across uneven group sizes (e.g. 3-team vs 4-team groups), World Cup hosts are excluded from WCQ entirely, and 24-team tournaments (including FIFA U-20 World Cup) advance 4 best 3rd-place teams in the backend without displaying a Best Third-Placed Teams table or marking those 4 teams as qualified in the UI.

This design upgrades WCQ to a realistic 2-round structure modeled on the 2022 FIFA World Cup qualification format, links WCQ directly to continental cup qualification, fixes all cross-group and host-slot logic flaws, and surfaces dedicated best-ranked cross-group tables (best runners-up / best 3rd-placed teams) across WCQ and 24-team tournaments.

## Goals

- **2-round WCQ for large confederations (full 3-season cycles, 2030+)** fitting cleanly within the 22 FIFA break matchdays (8 + 8 + 6 before Season 2 Week 25 intercontinental play-offs):
  - **AFC**: Round 1 (8 groups of 5–6, double RR) → Round 2 (2 groups of 6, double RR, 12 teams: 8 winners + 4 best runners-up) → AFC Play-off (single leg between the two 3rd-place teams for the Intercontinental Play-off berth).
  - **UEFA**: Round 1 (10 groups of 5–6, double RR; 10 group winners qualify directly) → Round 2 Play-offs (12 teams: 10 runners-up + 2 best 3rd-place teams in 3 single-leg SF+Final paths for the remaining 3 direct berths).
  - **CAF**: Round 1 (10 groups of 5–6, double RR; 10 group winners advance) → Round 2 Play-offs (5 two-legged home-and-away ties for 5 direct berths).
  - **CONCACAF**: Round 1 (6 groups of 5–6, single RR; 6 winners + 2 best runners-up advance) → Round 2 Octagonal (1 group of 8, double RR; top 3 direct, 4th to Intercontinental Play-off).
  - **CONMEBOL**: Single 10-team double round-robin league (18 matchdays; top 4 direct, 5th to Intercontinental Play-off).
  - **OFC**: Round 1 (2 groups of 5–6, double RR; top 2 per group advance) → Round 2 Knockout (single-leg SF + Final for 1 Intercontinental Play-off berth).
- **WCQ doubles as Continental Cup qualification**:
  - Round 1 / overall WCQ rankings determine participants for **AFC Asian Cup (24)**, **UEFA Euro (24)**, **AFCON (24)**, **CONCACAF Gold Cup (16)**, and **OFC Nations Cup (8)** (and CONCACAF guests for **Copa América**).
  - Biennial tournaments (**AFCON** and **Gold Cup**) both draw from the most recent completed WCQ cycle until the next cycle completes.
  - **World Cup hosts still play WCQ Round 1** to earn their continental cup berth on the pitch (since continental cup hosts differ from WC hosts). For World Cup advancement (Round 2 / direct slots / play-offs), WC hosts are skipped because they are auto-qualified for the World Cup, passing their WCQ berth to the next eligible team (matching Qatar's 2022 AFC rule).
  - Eligibility remains unchanged: all active senior national teams (those with enough players to call up) participate, excluding `SANCTIONED_COUNTRIES` (Russia).
- **Fair cross-group ranking**: When comparing teams across groups of unequal size (e.g. 5-team vs 6-team groups), rank by **points per game (PPG)**, then **goal difference per game**, then **goals for per game**, then raw points/GD/GF, then `clubId`. When all groups have equal size (e.g. 6 groups of 4 in U-20 World Cup / Euro / Asian Cup / AFCON), PPG reduces identically to raw points/GD/GF.
- **Best-ranked cross-group tables in UI**:
  - Dedicated **Best Third-Placed Teams** table on **FIFA U-20 World Cup**, **UEFA Euro**, **AFC Asian Cup**, and **AFCON** (any 6-group tournament advancing 4 best 3rd-place teams), plus accurate `Qualified` badges on those 4 teams inside their group tables.
  - Dedicated **Best Runners-Up** / **Best Third-Placed Teams** tables on **WCQ** pages wherever cross-group comparison decides Round 2 or Continental Cup advancement, plus clear Round 1 / Round 2 views and knockout play-off brackets.

## Non-Goals

- Changing FIFA World Cup finals from 32 teams or changing U-20 World Cup from 24 teams.
- Adding separate standalone continental-only qualifier competitions outside WCQ.
- Changing domestic league calendars or `INTERNATIONAL_BREAK_WEEKS` (`[4, 8, 14, 25]`).

## Approaches Considered

### Approach A (Selected): Unified Multi-Stage WCQ inside the existing 6 `wcq-*` competitions
- Keeps the existing 6 confederation competition IDs (`competition:wcq-uefa`, `wcq-afc`, `wcq-caf`, `wcq-concacaf`, `wcq-conmebol`, `wcq-ofc`) and `competition:wcq-intercontinental-playoff`.
- Adds optional, backward-compatible multi-round state to `InternationalCycleState` (`qualifierStageByComp`, `qualifierRound1Groups`, `qualifierRound1Standings`, `qualifierRound2Groups`, `qualifierRound2Standings`, `continentalQualifiers`).
- Trade-offs: Slightly richer stage handling in `qualifiers.ts`, `apply.ts`, and `CompetitionPage.tsx`, in exchange for zero competition-list bloat, unified WCQ history per confederation, and full compatibility with existing saves and competition links.

### Approach B (Rejected): Separate Competition IDs per WCQ Round
- Creates 10+ extra competitions (`wcq-afc-r1`, `wcq-afc-r2`, `wcq-uefa-playoff`, etc.).
- Rejected because it clutters the Competitions UI, fragments national team qualification history, and breaks save/test assumptions expecting the 6 `wcq-*` IDs.

## Key Technical Design Details

### 1. Data Model (`src/domain/types.ts`)
Extend `InternationalCycleState` with optional backward-compatible fields:
- `qualifierStage?: Record<CompetitionId, 'round1' | 'round2' | 'playoff' | 'complete'>`
- `qualifierRound1Groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>`
- `qualifierRound1Standings?: Record<CompetitionId, Standing[]>`
- `qualifierRound2Groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>`
- `qualifierRound2Standings?: Record<CompetitionId, Standing[]>`
- `qualifierDirectQualified?: Record<Confederation, NationalTeamId[]>`
- `qualifierPlayoffCandidate?: Partial<Record<Confederation, NationalTeamId>>`
- `continentalQualifiers?: Partial<Record<Confederation, NationalTeamId[]>>`

Add optional `wcqRound?: 1 | 2` on `Fixture` (or infer from `stage`: `group_stage` in Round 1 vs Round 2; explicit `wcqRound?: 1 | 2` makes `applyMatchResult` and UI filtering 100% unambiguous!).

### 2. Standings Isolation (`src/sim/season/apply.ts` & `src/sim/international/qualifiers.ts`)
- When a WCQ confederation transitions from Round 1 group stage to Round 2 group stage (AFC, CONCACAF), Round 1 standings are archived in `cycle.qualifierRound1Standings[compId]`, and `season.standings[compId]` / `cycle.qualifierRound2Standings[compId]` hold fresh Round 2 group standings.
- `applyMatchResult` only updates `season.standings[fixture.competitionId]` for `stage === 'group_stage'` (or `null` / `league_phase`), and if `fixture.wcqRound` is present and matches an archived Round 1 while `season.standings` is on Round 2, it never corrupts Round 2 tables.
- Knockout Round 2 fixtures (UEFA 3-path play-offs, CAF 5 two-legged ties, AFC 4th-round play-off, OFC SF/Final) use `stage: 'semi_final' | 'final' | 'playoff'` (with `leg: 1 | 2 | null`), so `knockoutContext` in `advance.ts` automatically enforces extra time + penalties!

### 3. Progression & Timing (`src/sim/international/qualifiers.ts` & `src/sim/season/advance.ts`)
- At the start of each qualifying season (`initializeWorldCupQualifiersForSeason`), schedule Round 1 (or remaining Round 1 / Round 2 group matchdays) into the season's FIFA break slots.
- After each FIFA break week completes in `advanceWeek`, call `advanceWorldCupQualifiers(state, season, week, rng)`:
  - Syncs standings to `cycle`.
  - When a confederation finishes Round 1:
    1. Records `cycle.continentalQualifiers[conf]` (ordered list of all Round 1 teams ranked by group tier with PPG normalization — top 24/16/8 qualify for the continental cup).
    2. Archives Round 1 standings and advances eligible non-host teams to Round 2 (either scheduling Round 2 group fixtures into remaining break slots of the current/future seasons, or scheduling Round 2 knockout ties in the next available FIFA break week ≤ Season 2 Week 14).
  - When a confederation finishes Round 2 (or its knockout SF → Final / AFC 3rd-place play-off):
    - Records `cycle.qualifierDirectQualified[conf]` and `cycle.qualifierPlayoffCandidate[conf]`, marking the confederation `'complete'`.
- **Compressed 2025/26 inaugural cycle** (`targetYear <= 2026`): Runs 1 group round (6 matchdays across Weeks 4, 8, 14) with WC hosts included in Round 1 (for continental qualification) and skipped for WC slots; records `continentalQualifiers` and WC direct/play-off slots directly from Round 1 using fair PPG cross-group ranking.
- **Sparse custom/test worlds**: If a confederation has too few active teams for a meaningful 2nd round (e.g., fewer than 12 in AFC or 8 in CONCACAF), it gracefully falls back to single-round group qualification so tests with 60 active nations work without deadlocks.

### 4. Continental Cup Participant Selection (`src/sim/international/tournaments.ts`)
- For `spec.kind === 'continental'`:
  - First pull active eligible teams from `state.internationalCycle?.continentalQualifiers?.[spec.confederation]` up to `scaled` (24 for Euro/Asian Cup/AFCON, 16 for Gold Cup, 8 for OFC Nations Cup, 10 for Copa América).
  - For Copa América guests (`allowGuestsFrom: 'CONCACAF'`), pull from `continentalQualifiers.CONCACAF` first, then fall back to FIFA rank.
  - Fall back to FIFA rank for any unfilled slots (e.g., before the first WCQ Round 1 finishes, or if a qualified team later deactivates).
- Because `cycle.continentalQualifiers` is preserved across cycle resets (just like `u20Qualifiers`), both biennial editions of AFCON and Gold Cup use the latest completed WCQ cycle's rankings.

### 5. Cross-Group Best-Ranked Tables & UI (`src/sim/international/crossGroup.ts` & `src/features/competitions/CompetitionPage.tsx`)
- New pure helper module `src/sim/international/crossGroup.ts`:
  - `sortCrossGroupStandings(rows)`: PPG → GD/game → GF/game → Pts → GD → GF → `clubId`.
  - `getBestRankedTierRows(standings, tierIndex, qualifyingCount, excludedTeamIds?)`: extracts the `tierIndex`-th team from each group (e.g. `tierIndex = 1` for runners-up, `tierIndex = 2` for 3rd-place teams), sorts fairly, and marks the top `qualifyingCount` eligible teams as advancing.
- In `CompetitionPage.tsx`:
  - **24-team 6-group tournaments (FIFA U-20 World Cup, Euro, Asian Cup, AFCON)**:
    - Compute the 4 advancing 3rd-place teams via `getBestRankedTierRows(allStandings, 2, 4)`.
    - Show `Qualified` badge in group tables for top 2 **and** the 4 advancing 3rd-place teams.
    - Render a **"Best Third-Placed Teams"** `Card` with `DataTable` (Pos, Nation, Group, P, W, D, L, GD, Pts, Status) right below the group tables.
  - **WCQ pages**:
    - Display Round 1 and Round 2 sections (with a clean round toggle when both rounds exist).
    - Render the relevant cross-group ranking card (e.g. **Best Runners-Up** for AFC/CONCACAF Round 1, **Best Third-Placed Teams** for UEFA/CAF/CONCACAF continental qualification).
    - Render `KnockoutBracket` for WCQ confederations that have Round 2 knockout/play-off ties (UEFA, CAF, AFC 4th round, OFC).
    - Show clear status badges distinguishing World Cup qualification (`World Cup`, `Round 2`, `Play-off`, `Host`) and Continental Cup qualification (`Asian Cup`, `Euro`, `AFCON`, `Gold Cup`, `OFC Cup`).

## Verification Strategy

- Unit tests (TDD) for:
  - Cross-group PPG normalization (unequal group sizes: 5-team vs 6-team groups).
  - Multi-round WCQ progression across a full 3-season cycle (2027/28 → 2029/30) for all 6 confederations: exact 32 unique WC teams, WC host plays Round 1 for continental cup and passes WC slot to next team, Russia excluded.
  - Continental Cup selection reading from `continentalQualifiers` (including biennial AFCON/Gold Cup reuse across 2 odd years).
  - UI tests in `CompetitionPage.test.tsx` verifying Best Third-Placed Teams table on FIFA U-20 World Cup (and 24-team tournaments) and Round 1 / Round 2 + Best Runners-Up / Continental badges on WCQ pages.
- Full test suite (`npm test`) and production build (`npm run build`) must pass cleanly.
