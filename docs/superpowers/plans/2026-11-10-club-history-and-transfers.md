# Realistic Club History & Club-to-Club Transfers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create realistic, coherent pre-career club and transfer histories for players and staff, enhance AI market dynamics to favor club-to-club transactions and manager poaching, and add an interactive in-game transfer tool for moving players and staff between clubs during transfer windows.

**Architecture:** 
1. Procedural generation in `src/sim/generation/history.ts` and `staff.ts` builds continuous multi-year tenures based on age, nationality, and club tiers, automatically populating `player.transferHistory`.
2. UI rendering in `PlayerPage.tsx` and `StaffMemberPage.tsx` dynamically shows current season live stats as the leading row in the history table.
3. Market simulation in `src/sim/transfers/ai.ts` enables club-to-club player transactions with depth-based selling rules and adds manager poaching with contract compensation, while preserving the matchday head coach invariant.
4. Core transfer mutation logic in `src/sim/transfers/manual.ts` coupled with `careerStore.ts` and `TransferPersonModal.tsx` provides an interactive, window-validated transfer feature.

**Tech Stack:** TypeScript, React 19, Zustand, Vitest, Zod, Tailwind CSS / custom design tokens.

**Spec:** `docs/superpowers/specs/2026-11-10-club-history-and-transfers-design.md`

## Global Constraints
- `MIN_SQUAD = 22`, `MAX_SQUAD = 28`, `SQUAD_SIZE = 28`.
- Matchday invariant: Every club must have exactly one Head Coach (`role === 'head_coach'`).
- Transfer windows: Moves permitted only when `getTransferWindowStatus(season).open === true` (mid-season weeks 18–21 or off-season).
- Performance budget: `createNewGame` < 2500ms; `advanceWeek` < 1500ms.
- Zod schema validation: All data mutations must pass `GameState` schema validation.
- Deterministic simulation: All procedural generation must derive from seeded `Rng`.

## Review Focus
1. **Head coach poaching vacant slot**: When a head coach is transferred, former club must immediately promote assistant or hire from free agency before match simulation.
2. **Mid-season player transfer stats**: Selling club appearances and goals must be captured in `clubHistory` and not wiped out when `player.seasonStats` resets for the new club.
3. **Buyer budget & squad constraints**: Manual transfer must prevent moving a player if buyer cannot afford the fee or wage, or if buyer already has 28 players.
4. **Historical career continuity**: Player past clubs must reflect realistic multi-year tenures (2–4 seasons) rather than jumping clubs every single season.
5. **Deterministic replay**: Re-running `seedPreCareerHistory` with the same seed must produce identical histories.

---

### Task 1: Procedural Career History for Players and Staff

**Files:**
- Create: `src/sim/generation/history.test.ts` (update existing)
- Modify: `src/sim/generation/history.ts`
- Modify: `src/sim/generation/staff.ts`
- Modify: `src/sim/generation/staff.test.ts`
- Modify: `src/sim/generation/world.ts`
- Modify: `src/sim/generation/world.test.ts`

**Interfaces:**
- Consumes: `Player`, `Staff`, `Club`, `Rng`, `seasonIdFor`
- Produces: 
  - `seedPreCareerHistory(player: Player, clubs: Club[], rng: Rng, currentSeasonYear: number): Player`
  - `seedPreCareerStaffHistory(staff: Staff, clubs: Club[], rng: Rng, currentSeasonYear: number): Staff`

- [ ] **Step 1: Write the failing tests for enhanced player history and staff history**

In `src/sim/generation/history.test.ts`:
Verify that a 26-year-old player gets multi-year tenures (e.g. 2–4 seasons at a past club) starting from career debut (age 18–19), that `player.transferHistory` is populated with matching historical moves, and that a 20-year-old player has at least 1–2 seasons of history.
In `src/sim/generation/staff.test.ts`:
Verify that a 45-year-old staff member has 2–4 prior club managerial stints in `staff.clubHistory`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/generation/history.test.ts src/sim/generation/staff.test.ts`
Expected: FAIL (missing staff pre-career history and transferHistory on player)

- [ ] **Step 3: Implement realistic player and staff career generation**

In `src/sim/generation/history.ts`:
- Calculate professional debut age: $18 \pm 1$. Total past professional years $= \text{currentSeasonYear} - (\text{birthYear} + \text{debutAge})$.
- If player is age $\ge 20$ and past years $> 0$, group past seasons into stints of 2–4 seasons.
- Prioritize clubs from player's nationality (`player.nationalityId`) or matching reputation tier.
- Generate realistic appearances, goals, assists, and rating per season.
- For each club transition, push a corresponding entry into `player.transferHistory` with calculated fee.
In `src/sim/generation/staff.ts`:
- Implement `seedPreCareerStaffHistory(staff: Staff, clubs: Club[], rng: Rng, currentSeasonYear: number): Staff`.
- Stints of 2–5 seasons per club up to current season, choosing clubs appropriate to staff reputation and nationality.
In `src/sim/generation/world.ts`:
- Call `seedPreCareerStaffHistory` when generating club staff.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/generation/history.test.ts src/sim/generation/staff.test.ts src/sim/generation/world.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/sim/generation/history.ts src/sim/generation/history.test.ts src/sim/generation/staff.ts src/sim/generation/staff.test.ts src/sim/generation/world.ts src/sim/generation/world.test.ts
git commit -m "feat(sim): generate realistic multi-year player and staff career histories"
```

---

### Task 2: Dynamic Current-Season Display in Club History UI

**Files:**
- Modify: `src/features/players/PlayerPage.tsx:160-210`
- Modify: `src/features/staff/StaffMemberPage.tsx:55-85`
- Test: `src/features/players/PlayerPage.test.tsx`

**Interfaces:**
- Consumes: `player.clubId`, `player.seasonStats`, `member.clubId`, `currentSeason(game)`
- Produces: Visual rows in `ClubHistoryCard` that prepend the current active campaign with a "Current" badge.

- [ ] **Step 1: Write tests for current-season row rendering**

In `src/features/players/PlayerPage.test.tsx`:
Test that `ClubHistoryCard` renders a row for the current season (e.g. `2025-26`) with the current club name, current season appearances/goals, and a "Current" badge when the player has a club.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/players/PlayerPage.test.tsx`
Expected: FAIL (missing "Current" row or badge)

- [ ] **Step 3: Update `PlayerPage.tsx` and `StaffMemberPage.tsx`**

In `src/features/players/PlayerPage.tsx`:
- In `ClubHistoryCard`, construct combined rows: If `player.clubId` is present and active season is not already archived in `player.clubHistory`, prepend:
  ```ts
  {
    seasonId: season.id,
    clubId: player.clubId,
    appearances: player.seasonStats.appearances,
    goals: player.seasonStats.goals,
    assists: player.seasonStats.assists,
    ratingSum: player.seasonStats.ratingSum,
    isCurrent: true,
  }
  ```
- Render a `<Badge tone="info">Current</Badge>` beside the current season.
In `src/features/staff/StaffMemberPage.tsx`:
- Render current club tenure marked with a "Current" badge.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/features/players/PlayerPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/players/PlayerPage.tsx src/features/players/PlayerPage.test.tsx src/features/staff/StaffMemberPage.tsx
git commit -m "feat(ui): display dynamic current season row in player and staff club history"
```

---

### Task 3: AI Transfer Market Realism (Club-to-Club Moves & Manager Poaching)

**Files:**
- Modify: `src/sim/transfers/ai.ts`
- Test: `src/sim/transfers/ai.test.ts`

**Interfaces:**
- Consumes: `runTransferWeek`, `runStaffMarket`, `GameState`, `Season`
- Produces: Simulated transfers with substantial club-to-club player transfers (`fromClubId != null && toClubId != null`) and manager poaching.

- [ ] **Step 1: Write test for club-to-club transfers and manager poaching**

In `src/sim/transfers/ai.test.ts`:
- Test that `runTransferWeek` completes player transfers between clubs without relying solely on free agents.
- Test that `runStaffMarket` can execute a transfer where Club A hires an employed head coach from Club B, transferring compensation fee and ensuring Club B gets a replacement head coach.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/transfers/ai.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement improved market mechanics in `src/sim/transfers/ai.ts`**

- In `runTransferWeek`:
  - Nới lỏng điều kiện `sellerSquad <= MIN_SQUAD`: Allow selling if position group has surplus (e.g. `counts[group] > SQUAD_POSITION_QUOTA[group]`), or if squad has at least 19 senior players.
  - In `candidateScore`, balance free agent bias: reward higher rated club players and reputable clubs willing to spend transfer budget.
- In `runStaffMarket`:
  - Allow higher-reputation clubs with sufficient budget to poach head coaches from lower-reputation clubs (reputation gap $\ge 5$).
  - Calculate buyout compensation fee (1 year of coach salary). Deduct from hiring club, add to seller club budget.
  - When poached, immediately auto-promote assistant coach or hire the best free agent for the vacated club via `findFreeStaff` so the vacated club is never without a head coach.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/transfers/ai.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/sim/transfers/ai.ts src/sim/transfers/ai.test.ts
git commit -m "feat(sim): implement club-to-club transfers and managerial poaching in AI market"
```

---

### Task 4: Interactive Direct Transfer Core Logic and Store Actions

**Files:**
- Create: `src/sim/transfers/manual.ts`
- Create: `src/sim/transfers/manual.test.ts`
- Modify: `src/store/careerStore.ts`
- Modify: `src/store/careerStore.test.ts`

**Interfaces:**
- Consumes: `GameState`, `PlayerId`, `StaffId`, `ClubId`
- Produces:
  - `executePlayerTransfer(state: GameState, input: { playerId: PlayerId; toClubId: ClubId; fee: number; salary: number; contractYears: number }): Transfer`
  - `executeStaffTransfer(state: GameState, input: { staffId: StaffId; toClubId: ClubId; fee: number; salary: number; contractYears: number }): Transfer`
  - `useCareerStore.getState().transferPlayer(...)`
  - `useCareerStore.getState().transferStaff(...)`

- [ ] **Step 1: Write test for manual player and staff transfers**

In `src/sim/transfers/manual.test.ts`:
- Test moving player from Club A to Club B:
  - Deducts fee from Club B, adds fee to Club A.
  - Updates `player.clubId`, `player.salary`, `player.contractUntilSeason`.
  - Mid-season move: archives current `player.seasonStats` into `player.clubHistory` under Club A and resets `player.seasonStats`.
  - Appends `Transfer` to `season.transfers` and `player.transferHistory`.
- Test moving Head Coach from Club A to Club B:
  - Handles displaced coach at Club B (releases to Free Agency with severance).
  - Ensures Club A fills head coach vacancy (promotes assistant or hires free agent).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/transfers/manual.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 3: Implement `src/sim/transfers/manual.ts` and store actions in `careerStore.ts`**

- Implement `executePlayerTransfer` and `executeStaffTransfer` cleanly with atomic state updates, budget recalculations, and history snapshots.
- Add `transferPlayer` and `transferStaff` to `CareerStore` interface and implementation in `src/store/careerStore.ts`. Save updated state and sync with simulation client.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/transfers/manual.test.ts src/store/careerStore.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/sim/transfers/manual.ts src/sim/transfers/manual.test.ts src/store/careerStore.ts src/store/careerStore.test.ts
git commit -m "feat(store): add direct transfer logic and store actions for players and staff"
```

---

### Task 5: Interactive Transfer Modal UI on Player and Staff Pages

**Files:**
- Create: `src/features/transfers/TransferPersonModal.tsx`
- Create: `src/features/transfers/TransferPersonModal.test.tsx`
- Modify: `src/features/players/PlayerPage.tsx`
- Modify: `src/features/staff/StaffMemberPage.tsx`

**Interfaces:**
- Consumes: `TransferPersonModal({ isOpen, onClose, person, type: 'player' | 'staff' })`
- Produces: Modal with target club selector, fee, salary, contract length, validation for budget & squad limits, and window availability check.

- [ ] **Step 1: Write test for `TransferPersonModal`**

In `src/features/transfers/TransferPersonModal.test.tsx`:
- Render modal for a player.
- Test that clubs are selectable.
- Test validation: Error shown if buyer lacks transfer budget or wage budget.
- Test submit calls `transferPlayer` and closes modal.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/transfers/TransferPersonModal.test.tsx`
Expected: FAIL (module not found)

- [ ] **Step 3: Implement `TransferPersonModal.tsx` and integrate into `PlayerPage` and `StaffMemberPage`**

- Build `TransferPersonModal`:
  - Check window status via `getTransferWindowStatus(season).open`. If closed, show alert and disable submission.
  - Dropdown to select destination club (filtered, excluding current club).
  - Inputs for Fee (default to player value or $0), Weekly Wage, Contract Years (1–5).
  - Live check of buyer's transfer budget and remaining wage room.
  - Squad size check ($\le 28$).
- In `PlayerPage.tsx`: Add "Transfer" button in header actions, opening `TransferPersonModal`.
- In `StaffMemberPage.tsx`: Add "Transfer" button in header actions, opening `TransferPersonModal`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/features/transfers/TransferPersonModal.test.tsx src/features/players/PlayerPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/transfers/TransferPersonModal.tsx src/features/transfers/TransferPersonModal.test.tsx src/features/players/PlayerPage.tsx src/features/staff/StaffMemberPage.tsx
git commit -m "feat(ui): add interactive transfer modal on player and staff pages"
```

---

### Task 6: End-to-End Verification & Regression Suite

**Files:**
- Test: All tests in workspace

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: 100% tests passing across all test files.

- [ ] **Step 2: Verify performance budgets**

Run: `npx vitest run src/test/performance.test.ts src/test/fullCareer.test.ts`
Expected: Performance within budgets (`createNewGame` < 2500ms).

- [ ] **Step 3: Commit any final test cleanups or documentation updates**

```bash
git add .
git commit -m "chore: verify full career integration and test suite passing"
```
