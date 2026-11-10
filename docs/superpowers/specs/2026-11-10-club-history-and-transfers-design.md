# Design Document: Realistic Club History & Club-to-Club Transfers

## 1. Intent & Context
In the Global Football Database simulation, users observed two major immersion and realism issues:
1. **Abnormal Club History**:
   - Player club history was unrealistic: players aged under 24 had no club history at all (`MIN_HISTORY_AGE = 24`), and older veterans only had at most 3 arbitrary seasons (`MAX_HISTORY_ENTRIES = 3`).
   - Prior clubs were sampled completely at random from all 556 clubs globally, causing European players to have random single-season stints in unrelated foreign leagues with zero continuity.
   - No `transferHistory` records were created for pre-career movements, leaving the transfer log blank for established players.
   - The current ongoing season did not appear in the player's or staff's club history table on detail pages.
   - Staff members (head coaches and assistants) had zero pre-career club history, starting with only the current season entry regardless of being 35 to 65 years old.
2. **Transfer Market Overwhelmingly Dominated by Free Agents**:
   - In simulation, clubs rarely bought players from other clubs (`fromClubId != null`) because strict seller restrictions (`sellerSquad <= 22` blocking sales), tight budgets, and identical scoring caused clubs to either snap up $0 fee free agents or release squad surplus to free agency.
   - Staff transfers had zero club-to-club moves (100% free agent hirings and sackings).
   - There was no user-facing interactive transfer feature to transfer a player or coach directly from Club A to Club B.

## 2. Goals, Non-Goals & Anti-Goals
### Goals
- **Realistic Player History**:
  - Seed career history starting from career debut age (typically 17–19), giving realistic multi-year tenures (e.g. 2–4 seasons at a club) instead of erratic 1-year hops.
  - Prioritize domestic / national clubs or geographically and reputation-appropriate clubs.
  - Automatically populate matching `transferHistory` entries so historical fees and movements reflect past clubs.
  - Display the current ongoing season dynamically in `PlayerPage` and `StaffMemberPage` under Club History with a clear "Current" status and live appearances/goals/assists.
- **Realistic Staff History**:
  - Seed managerial history for coaches and assistants based on age, reputation, and nationality.
- **Dynamic Club-to-Club AI Transfers**:
  - Enable direct player transfers between clubs by tuning squad size selling thresholds and candidate scoring.
  - Enable managerial poaching/buyouts between clubs (Club A pays compensation to Club B to hire an employed manager).
- **Interactive Manual Transfer UI**:
  - Provide a "Transfer" button and modal on `PlayerPage` and `StaffMemberPage` allowing the user to transfer a player/coach to any destination club with customizable fee, salary, and contract length, executing proper budget adjustments and recording the transfer in state.
  - Strictly adhere to realistic constraints: active only during open transfer windows (off-season or mid-season weeks 18–21), validating buyer budget and maximum squad size ($\le 28$).

### Non-Goals
- Real-world biographical history matching real historical stats for real players (the simulation uses procedural seeds).
- Complex multi-round contract negotiation mini-games.

### Anti-Goals
- Do not degrade simulation performance (world creation and weekly simulation must remain within existing performance budgets).
- Do not break deterministic simulation guarantees for identical seeds.
- Do not break existing save game schema validation in `schema.ts`.

## 3. Constraints
- **Zod Schema Compatibility**: Any changes to `PlayerClubHistory`, `StaffClubHistory`, or `Transfer` must conform to `src/domain/schema.ts` and `src/domain/types.ts`.
- **Determinism**: All procedural seeding and simulation must strictly utilize the existing `Rng` seeded generators.
- **UI Consistency**: Use existing UI components (`Modal`, `Select`, `Input`, `Button`, `DataTable`, `Card`).

## 4. Approaches Considered
1. **Approach 1: Integrated Realistic Simulation + In-Page Direct Transfer Actions (Selected)**
   - Procedural career trajectory generator with club tiers, regional logic, multi-year tenures, and synced transfer history.
   - Club-to-club AI transfers for players and manager buyouts for staff.
   - In-page Transfer modal on `PlayerPage` and `StaffMemberPage` complying with realistic transfer window timing.
   - *Trade-off*: Touches sim generation, market AI, and UI pages, producing a complete, authentic football experience.
2. **Approach 2: Centralized Transfer Hub / Editor Mode**
   - Central bulk transfer editor at `/transfers`.
   - *Trade-off*: Good for sandbox/admin editing, but lacks contextual feel when exploring individual player/staff profiles.
3. **Approach 3: Minimal Tuning**
   - Only adjust weights in `ai.ts` and add country filter to `history.ts`.
   - *Trade-off*: Leaves staff history empty, doesn't address current-season display or manual moves.

*Decision*: The user selected **Approach 1** with **realistic window enforcement**.

## 5. Detailed Design & Architecture Decisions

### 5.1 Procedural Pre-Career History (`src/sim/generation/history.ts` & `staff.ts`)
- **Player Career Trajectory**:
  - Debut age: $18 \pm 1$. Total professional years before current season = $\text{currentSeasonYear} - (\text{birthYear} + \text{debutAge})$.
  - Applied to senior players aged $\ge 20$. Youth players ($< 20$) remain attached to their academy.
  - Multi-year tenures: 2 to 4 seasons per club stint (capped at 4–6 major career stops to protect performance and memory budget).
  - Club Selection:
    - Debut club: in player's nationality country, or lower-tier domestic club.
    - Career progression: progressive stepping stones based on player's overall rating and reputation.
    - Final stint: includes tenure at current club up to current season.
  - Stats generation: appearances (12–34/yr depending on rating), goals/assists by position, and realistic average rating.
  - Synchronize `player.transferHistory`: Moving between clubs logs a transfer record with an estimated fee based on player valuation.

- **Staff Pre-Career History**:
  - Debut age: $32–38$ years old.
  - Stints of 2–5 seasons per club, with roles matching assistant or head coach.
  - Clubs selected from staff's nationality country or leagues matching reputation.

### 5.2 Dynamic Club History Display on Profile Pages
- In `PlayerPage.tsx` and `StaffMemberPage.tsx`:
  - If player is currently attached to a club (`player.clubId != null`), prepend a virtual row for the current season representing the ongoing campaign.
  - Row shows current season label (e.g. `2025-26`), Current Club with logo, live `player.seasonStats` (appearances, goals, assists, avg rating), and a "Current" badge.
  - Completed seasons from `player.clubHistory` follow in descending chronological order.

### 5.3 AI Transfer Market Improvements (`src/sim/transfers/ai.ts`)
- **Player Market**:
  - Lower the selling club strict squad constraint from rigid 22 down to position-depth-based constraint (a club can sell if they have surplus in that position group, or if they have at least 19 senior players + available youth squad depth).
  - Adjust `candidateScore` to give meaningful weight to player rating and club prestige rather than always favoring zero-fee free agents.
- **Staff Market (Manager Poaching & Invariant Protection)**:
  - Allow higher-reputation clubs to poach employed head coaches/assistants from lower-reputation clubs.
  - Poaching triggers compensation fee (remaining contract salary) paid to former club.
  - **Head Coach Invariant**: When a head coach departs, former club immediately promotes assistant or auto-hires best available free agent via `ensureClubStaff` so no club is ever left coachless on matchday.

### 5.4 Interactive Direct Transfer Tool (UI & Store)
- **Realistic Window Rule**:
  - The Transfer button is active only when `getTransferWindowStatus(season).open === true` (Off-season or mid-season weeks 18–21). Outside these windows, a tooltip/badge indicates the transfer window is closed.
- **Modal Component (`TransferPersonModal.tsx`)**:
  - Reusable for both Player and Staff.
  - Inputs:
    - Target Club (Select dropdown with search/filter by competition/country).
    - Transfer Fee (number input, prefilled with player market value, or $0 for free/staff compensation).
    - New Salary (number input, prefilled with current or expected salary).
    - Contract Length (number of years, 1 to 5).
  - Validation: Target club must have sufficient transfer budget for the fee, sufficient wage room, and squad size $< 28$.
- **Store Action (`careerStore.ts`)**:
  - `transferPlayer(playerId: PlayerId, toClubId: ClubId, fee: number, salary: number, contractYears: number): Promise<void>`
  - `transferStaff(staffId: StaffId, toClubId: ClubId, fee: number, salary: number, contractYears: number): Promise<void>`
  - Execution:
    - If mid-season player transfer: snapshots existing `seasonStats` into `clubHistory` for the selling club and resets `seasonStats` for the new club.
    - If head coach transfer: handles displaced head coach at target club (releases to free agency) and ensures vacated club fills head coach vacancy.
    - Adjusts transfer budgets and wages for buyer and seller.
    - Logs `Transfer` into `currentSeason.transfers` and appends to `transferHistory`.
    - Persists state and syncs with worker/client.

## 6. What's Left to the Builder
- Specific UI styling tweaks and form validation micro-copy.
- Fine-tuning weight formulas for historical player appearances and goal generation.
