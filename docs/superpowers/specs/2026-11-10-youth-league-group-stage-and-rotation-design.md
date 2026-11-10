# Youth League 8-Group Stage, 2-Legged Knockout, and Dynamic Seasonal Rotation Design

## 1. Overview
This specification defines the redesign of the youth continental competitions across all six confederations (UEFA, CONMEBOL, CONCACAF, AFC, CAF, OFC).

Key changes:
1. **Tournament Format**:
   - 5 confederations (UEFA, CONMEBOL, CONCACAF, AFC, CAF): 32 teams divided into 8 groups of 4 (Groups A–H).
   - 1 confederation (OFC): 16 teams divided into 4 groups of 4 (Groups A–D).
   - Group stage matches are played double round-robin (Home & Away, 6 matchdays).
   - Knockout stages are played over 2 legs (Home & Away), except for the Final which is a single match.
2. **Dynamic Seasonal Rotation (Qualification)**:
   - Participating clubs change every season based on domestic league performance from the previous season, plus automatic qualification for the defending youth league champion.
   - Clubs with consistently strong domestic league finishes will return, while clubs whose form drops will lose their youth league berths to emerging domestic top-finishers.

---

## 2. Pyramid & Competition Configurations

### 2.1 Youth League Club Counts
- `competition:uefa-youth-league`: 32 clubs (8 groups of 4)
- `competition:conmebol-youth-league`: 32 clubs (8 groups of 4)
- `competition:concacaf-youth-league`: 32 clubs (8 groups of 4)
- `competition:afc-youth-league`: 32 clubs (8 groups of 4)
- `competition:caf-youth-league`: 32 clubs (8 groups of 4)
- `competition:ofc-youth-league`: 16 clubs (4 groups of 4)

### 2.2 Domestic Slot Allocation
Each confederation allocates its youth berths to domestic Tier-1 leagues:
- **UEFA (32 slots)**:
  - ENG Premier League: 4
  - ESP La Liga: 4
  - ITA Serie A: 4
  - GER Bundesliga: 4
  - FRA Ligue 1: 4
  - POR Primeira Liga: 3
  - NED Eredivisie: 3
  - BEL Pro League: 3
  - TUR Süper Lig: 2
  - SCO Premiership: 1
- **CONMEBOL (32 slots)**:
  - BRA Série A: 8
  - ARG Primera División: 8
  - COL Primera A: 6
  - CHI Primera División: 5
  - URU Primera División: 5
- **CONCACAF (32 slots)**:
  - USA MLS: 12
  - MEX Liga MX: 12
  - CRC Liga FPD: 8
- **AFC (32 slots)**:
  - JPN J1 League: 8
  - KSA Pro League: 8
  - KOR K League 1: 6
  - AUS A-League: 5
  - VIE V.League 1: 5
- **CAF (32 slots)**:
  - EGY Premier League: 9
  - MAR Botola Pro: 9
  - RSA Premiership: 7
  - ALG Ligue 1: 7
- **OFC (16 slots)**:
  - NZL National League: 8
  - FIJ Premier League: 8

---

## 3. Data Model Changes

### 3.1 `src/domain/types.ts`
- Extend `FixtureStage` to include `'group_stage'`.
- Extend `Fixture` with optional `group?: string` (e.g. `'A'`, `'B'`, ..., `'H'`).
- Extend `Standing` with optional `group?: string`.

---

## 4. Scheduling & Progression

### 4.1 Group Stage Calendar
- Matchdays 1 to 6 take place in Midweek slots on weeks: `[3, 5, 7, 9, 11, 13]`.
- 4 clubs per group:
  - MD1: 1 v 2, 3 v 4
  - MD2: 2 v 3, 4 v 1
  - MD3: 1 v 3, 4 v 2
  - MD4: 2 v 1, 4 v 3
  - MD5: 3 v 2, 1 v 4
  - MD6: 3 v 1, 2 v 4

### 4.2 Standings
- Group stage standings are stored in `season.standings[competitionId]` with `group: 'A' | 'B' | ...`.
- Sorted by: Points DESC, Goal Difference DESC, Goals For DESC, Club ID ASC.
- `applyMatchResult` updates group stage standings when `fixture.stage === 'group_stage'`.

### 4.3 Knockout Progression
- **8-group leagues (UEFA, CONMEBOL, CONCACAF, AFC, CAF)**:
  - Week 13 completion: Top 2 from each group advance (16 clubs).
  - **Round of 16 (2 legs)**:
    - Draw: Group winners vs Group runners-up (avoiding same group). Runner-up hosts Leg 1.
    - Leg 1: Week 16, Leg 2: Week 18.
  - **Quarter-finals (2 legs)**:
    - Leg 1: Week 21, Leg 2: Week 23.
  - **Semi-finals (2 legs)**:
    - Leg 1: Week 26, Leg 2: Week 28.
  - **Final (1 leg)**:
    - Week 32.
- **4-group league (OFC)**:
  - Week 13 completion: Top 2 from each group advance (8 clubs).
  - **Quarter-finals (2 legs)**:
    - Draw: Group winners vs Group runners-up (avoiding same group). Runner-up hosts Leg 1.
    - Leg 1: Week 21, Leg 2: Week 23.
  - **Semi-finals (2 legs)**:
    - Leg 1: Week 26, Leg 2: Week 28.
  - **Final (1 leg)**:
    - Week 32.

### 4.4 Aggregate Score & Penalty Shootout
- At the end of Leg 2:
  - `aggregateHome = leg1Away + leg2Home`
  - `aggregateAway = leg1Home + leg2Away`
  - If `aggregateHome !== aggregateAway`: winner is the club with higher aggregate.
  - If `aggregateHome === aggregateAway`: 30 minutes extra time + penalty shootout in Leg 2 (`simulatePenaltyShootout`) to produce the winner.

---

## 5. User Interface (`CompetitionPage.tsx`)
When `competition.type === 'youth'`:
- **Table Tab**:
  - Displays grid of groups (8 for UEFA/CONMEBOL/CONCACAF/AFC/CAF, 4 for OFC).
  - Each group table shows: Pos, Club, P, W, D, L, GF, GA, GD, Pts, Form.
  - Top 2 in each group highlighted with qualifying badge.
  - Below group tables: Knockout bracket card displaying the visual tournament tree with 2-leg aggregates.
