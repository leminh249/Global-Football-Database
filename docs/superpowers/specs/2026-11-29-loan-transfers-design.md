# Loan Transfers — Design

**Date:** 2026-11-29
**Scope:** Add simulated player loans to the existing transfer subsystem: data model, transfer AI, season rollover, delta sync, and the Transfers/Player UI. No new route or standalone module.

## Intent & Why

`README.md` already claims clubs "buy, sell, loan, release, and poach managers on their own", but there is no `loan` concept anywhere in `src/`. The Transfers page only shows permanent player/staff moves. Users cannot see a youth player spend a season at another club and come back, even though that is a core football behaviour and the simulation already tracks squads, wages, fixtures, and per-club season statistics.

This design adds temporary moves with a defined end season: the player joins the borrowing club (`player.clubId` changes), plays and records stats there, then automatically returns to the parent club at the start of the following season. Loans may last the rest of the current season (mid-season), the next full season (off-season), or two seasons. They appear in the same Transfers table with `Type = Loan` and a `Loan until` column.

## Goals

1. Simulate loans deterministically during existing transfer windows.
2. Return players to their parent club automatically at season rollover, with no manual step.
3. Show loans alongside permanent transfers with type, duration, from/to club, salary, and filter support.
4. Keep existing saves, exports, and imports valid without a schema version bump or migration.
5. Keep the worker → UI `SimulationDelta` replay exactly reproducible.

## Non-Goals & Anti-Goals

- Do **not** add a direct/manual loan action in the UI; the app has no managed-club mode and loans are AI-driven like other transfers.
- Do **not** charge a loan fee or move money between `transferBudget` balances.
- Do **not** add loans for staff members.
- Do **not** modify `SCHEMA_VERSION` (`src/lib/version.ts`) or write a migration.
- Do **not** add a separate `Season.loans[]` collection; `Player.loan` and `Transfer` rows are the only sources of truth.
- Do **not** support week-based loan lengths; duration is measured in completed seasons.

## Constraints

- `runTransferWeek` (`src/sim/transfers/ai.ts:208`) already rebuilds `squadByClub`, `countsByClub`, candidate lists, and budget checks on every window. Loan creation must reuse that bookkeeping rather than duplicate it, and must skip players that already have `player.loan`.
- `finalizeSeasonHistory` (`src/sim/season/lifecycle.ts:488`) records `clubHistory` and resets `seasonStats` at off-season week 0, while `startNextSeason` (`src/sim/season/offseason.ts:327`) mutates rosters at rollover (week 8). A loan start must record the parent-club stint and reset stats immediately (same as a permanent move); the borrowing club's stint is then captured by `finalizeSeasonHistory` in the season the loan ends.
- Loan returns must run at the very beginning of `startNextSeason`, before `developPlayers`, `processContracts`, `processRetirements`, and `fillSquadsFromFreeAgents`, so those steps see the player at the parent club.
- Worker deltas (`src/sim/delta.ts`) only carry fields listed in `PlayerFieldPatch` and the checkpoint arrays. A new mutable `Player` field must be added in both places or replay tests diverge.
- `Transfer` rows are appended per season and replayed as `appendedTransfers`; return rows must be pushed into the outgoing season (`oldSeason`) before the rollover delta is built.
- All selections and durations must come from the existing seeded `Rng` so worlds stay deterministic.

## Approaches Considered

1. **Approach 1 (Selected): integrate with the existing transfer flow.** `Player.loan` for active state, `Transfer.type = 'loan'` for history/UI, loan creation inside `runTransferWeek`, return inside `startNextSeason`. One source of truth, reuses squad/budget bookkeeping and delta plumbing.
2. **Approach 2 (Not selected): separate `loans.ts` module and `Season.loans[]`.** Isolated code but duplicates squad bookkeeping, splits truth between `clubId` and a loan record, and needs extra delta handling.
3. **Approach 3 (Not selected): fake loans as zero-fee permanent transfers.** Smallest diff but cannot return players automatically, so it does not satisfy the request.

## Architecture & Data Flow

### Types (`src/domain/types.ts`)

```ts
export type TransferType = 'player' | 'staff' | 'loan';

export interface PlayerLoan {
  fromClubId: ClubId;
  untilSeason: number;
  transferId: TransferId;
}

export interface Transfer {
  // ...existing fields
  loanUntilSeason?: number; // present only when type === 'loan'
}

export interface Player {
  // ...existing fields
  loan?: PlayerLoan; // present only while the move is active
}
```

`untilSeason` is the last season in which the player plays for the borrowing club. A return happens at the start of `untilSeason + 1`.

### Zod mirror (`src/domain/schema.ts`)

- `transferTypeSchema` becomes `z.enum(['player', 'staff', 'loan'])`.
- `playerLoanSchema` is optional on `playerSchema`; `loanUntilSeason: z.number().int().optional()` on `transferSchema`.
- Extend `transferSchema.superRefine`: `type === 'loan'` requires `playerId` and `loanUntilSeason`; `type !== 'loan'` must not set `loanUntilSeason`.
- All additions are optional so schema 1 saves validate unchanged.

### Simulation — creation (`src/sim/transfers/ai.ts`)

After the existing permanent-move loop in `runTransferWeek`, run one loan pass:

- Candidate borrowers: clubs still short of `MIN_SQUAD` (or with a positive positional deficit) after permanent moves. Skip clubs already assigned a loan this window.
- Candidate lenders: a senior player with `clubId !== null`, `loan === undefined`, not retired, at a club with more than `MIN_SQUAD` senior players or a surplus at his position, and not the lender's only goalkeeper. Prefer younger players and players with few appearances in `seasonStats`.
- At most one loan per borrowing club per window; a club cannot borrow from itself. Selection uses `rng.shuffle` / `rng.chance` / `rng.int`, never `Math.random`.
- Duration:
  - `window === 'midseason'` → `untilSeason = season.year`.
  - `window === 'offseason'` → `untilSeason = season.year + 1`.
  - Two-season loan → `untilSeason = season.year + 2`, allowed only for a young player (age ≤ 23 at `ageDate(season)`) with low probability (`rng.chance(0.2)`).
- Effects: `fee = 0`, `transferBudget` untouched, salary unchanged (the borrowing club's `wageBudget` covers it because `clubId` moves). Record the parent-club `clubHistory` stint from current `seasonStats` and reset `seasonStats`, exactly as a permanent transfer does. Push a `Transfer` with `type: 'loan'`, `loanUntilSeason`, `fromClubId` = parent, `toClubId` = borrower, `playerId`, `fee: 0`, `salary: player.salary`. Push a `PlayerTransferHistory` entry. Set `player.loan` and `player.clubId` to the borrower. Update `squadByClub` / `countsByClub` for both clubs.

### Simulation — return (`src/sim/season/offseason.ts`)

At the start of `startNextSeason`, after `assertWorldReadyForNextSeason` and before `developPlayers`:

- For every player with `player.loan` where `oldSeason.year >= loan.untilSeason`:
  - set `player.clubId = loan.fromClubId`;
  - push a `Transfer` into `oldSeason.transfers` with `type: 'loan'`, `window: 'offseason'`, `week: 8`, `playerId`, `fromClubId` = borrowing club (the player's current `clubId` before the change), `toClubId` = `loan.fromClubId`, `fee: 0`, `salary: player.salary`, `loanUntilSeason: loan.untilSeason`;
  - push a matching `PlayerTransferHistory` entry (so profile history is complete);
  - clear `player.loan`.
- Use a unique id via the existing `nextTransferId`-style scheme (base id including season, week, player, and destination club) to avoid collisions with other rollover transfers.
- Players whose contract expires while on loan are handled by `processContracts` only after the return, so the parent club keeps them.

### Delta (`src/sim/delta.ts`)

- Add `loan?: PlayerLoan` to `PlayerFieldPatch`.
- Add a checkpoint array of active loans (e.g. `prevPlayerLoans: (PlayerLoan | null)[]`) in `captureStateCheckpoint`.
- In `buildSimulationDelta`, set `patch.loan = player.loan ?? null` when the value differs from the checkpoint (compare `fromClubId`, `untilSeason`, `transferId`). In `applySimulationDelta`, assign it.
- `appendedTransfers` already covers loan start and return rows; no separate delta field is needed.

### UI

- `src/features/transfers/TransfersPage.tsx`: `TYPE_LABELS.loan = 'Loan'`; `Type` filter gains a `Loans` option; `totals` gains `loanCount` and the "Transfers" stat detail shows `{playerTransfers} player moves · {loanCount} loans`; add a `Loan until` column rendered only for loan rows via `formatSeasonLabel`-style year label (e.g. `2026/27`). Keep grouping, search, and pagination unchanged.
- `src/features/players/PlayerPage.tsx`: in the transfer-history table, show a `Loan` badge and the `loanUntilSeason` label when the row's `transferId` matches a `Transfer` with `type === 'loan'`.
- Dashboard "recent moves" needs no change: it already iterates `season.transfers`.

### Tests

- `src/sim/transfers/ai.test.ts`: mid-season and off-season loans are created; `fee === 0`; neither club's `transferBudget` changes; `player.clubId` becomes the borrower; `player.loan` records parent and `untilSeason`; no loan for a player already on loan; 2-season duration only for a young player.
- `src/sim/season/offseason.test.ts`: at the correct rollover the player returns to the parent club, `loan` is cleared, and a return `Transfer` exists in the old season; a 2-season loan does not return early.
- `src/sim/delta.test.ts`: a mid-season loan plus rollover reproduces an identical `GameState` through `structuredClone`-transferred delta, matching the existing replay tests.
- `src/features/transfers/TransfersPage.test.tsx`: filtering `Type = Loan` shows only loan rows and the `Loan until` column is present.

## Risks & Open Items

- Loan returns add transfers to the outgoing season at week 8 after its window closed. This is intentional and keeps the whole move visible in one season; if it proves confusing in the UI, the return row can move to the new season in a follow-up.
- A parent club that is relegated/promoted while the player is out on loan still gets the player back; no transfer is undone.
- Loan volume is capped at one per needy club per window to protect the ~133k-player simulation budget; tune constants in `ai.ts` if real-world loan counts look too low.
