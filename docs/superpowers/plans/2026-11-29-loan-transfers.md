# Loan Transfers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add AI-simulated player loans (mid-season, full-season, two-season) that appear in the Transfers UI and automatically return players at season rollover.

**Architecture:** Extend the existing `Transfer`/`Player` model with an active-loan marker and a loan `TransferType`; generate loans inside `runTransferWeek` using its squad/budget bookkeeping; return loans at the start of `startNextSeason`; carry the new field through `SimulationDelta`; surface it in the existing Transfers table and player history.

**Tech Stack:** TypeScript 6, React 19, Vitest, Zod, deterministic `Rng`, Web Worker simulation with delta replay.

**Spec:** `docs/superpowers/specs/2026-11-29-loan-transfers-design.md`

## Global Constraints

- Do **not** modify `SCHEMA_VERSION` (`src/lib/version.ts`) or write a migration. All new fields are optional.
- All randomness must come from the seeded `Rng`; never use `Math.random`.
- Loan fee is always `0`; `transferBudget` is never changed by a loan.
- A loan lasts until the end of `loanUntilSeason`; return happens at the start of `loanUntilSeason + 1`.
- At most one loan per borrowing club per transfer window.
- Windows use `MIDSEASON_WINDOW_WEEKS = [18, 19, 20, 21]`; off-season transfer weeks are 1–8.

---

### Task 1: Types and Zod schema for loans

**Files:**
- Modify: `src/domain/types.ts:63`
- Modify: `src/domain/types.ts:175-181`
- Modify: `src/domain/types.ts:227`
- Modify: `src/domain/types.ts:456-468`
- Modify: `src/domain/schema.ts:58`
- Modify: `src/domain/schema.ts:179-185`
- Modify: `src/domain/schema.ts:227`
- Modify: `src/domain/schema.ts:463-497`
- Test: `src/domain/schema.test.ts`

**Interfaces:**
- Consumes: `makeGameState`, `makeSeason`, `makePlayer` from `src/test/fixtures.ts`; `gameStateSchema` from `src/domain/schema.ts`.
- Produces: `PlayerLoan` type, `Player.loan?: PlayerLoan`, `Transfer.loanUntilSeason?: number`, `TransferType = 'player' | 'staff' | 'loan'`, all validated by `gameStateSchema`.

- [ ] **Step 1: Write the failing test**

Add to `src/domain/schema.test.ts` inside the `describe('schema and referential integrity', ...)` block:

```ts
  it('accepts an active loan and a loan transfer, and rejects malformed loans', () => {
    const state = validState();
    const season = state.seasons[0];
    const player = state.players['player:a'];
    player.loan = {
      fromClubId: player.clubId!,
      untilSeason: 2026,
      transferId: 'transfer:loan-1',
    };
    season.transfers.push({
      id: 'transfer:loan-1',
      seasonId: season.id,
      type: 'loan',
      window: 'offseason',
      week: 8,
      playerId: player.id,
      fromClubId: player.clubId!,
      toClubId: player.clubId!,
      fee: 0,
      salary: player.salary,
      loanUntilSeason: 2026,
    });
    expect(gameStateSchema.safeParse(state).success).toBe(true);

    const missingDuration = structuredClone(state);
    (missingDuration.seasons[0].transfers[0] as { loanUntilSeason?: number }).loanUntilSeason = undefined;
    expect(gameStateSchema.safeParse(missingDuration).success).toBe(false);

    const badLoan = structuredClone(state);
    badLoan.players['player:a'].loan!.untilSeason = -1;
    expect(gameStateSchema.safeParse(badLoan).success).toBe(false);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/schema.test.ts -t "accepts an active loan"`
Expected: FAIL — `player.loan` is not a known property (TypeScript/Vitest transpile still runs, but the loan transfer fails Zod validation with `Invalid enum value`).

- [ ] **Step 3: Write minimal implementation**

In `src/domain/types.ts`:
```ts
export type TransferType = 'player' | 'staff' | 'loan';
```
Insert after `PlayerTransferHistory`:
```ts
export interface PlayerLoan {
  fromClubId: ClubId;
  untilSeason: number;
  transferId: TransferId;
}
```
Add to `Player` after `transferHistory: PlayerTransferHistory[];`:
```ts
  loan?: PlayerLoan;
```
Add to `Transfer` after `salary: number;`:
```ts
  loanUntilSeason?: number;
```

In `src/domain/schema.ts`, change line 58 to:
```ts
const transferTypeSchema = z.enum(['player', 'staff', 'loan']);
```
Insert after `playerTransferHistorySchema`:
```ts
const playerLoanSchema = z.object({
  fromClubId: idSchema,
  untilSeason: z.number().int().min(1900).max(2200),
  transferId: idSchema,
});
```
Add to `playerSchema` after `transferHistory: z.array(playerTransferHistorySchema),`:
```ts
  loan: playerLoanSchema.optional(),
```
Add to `transferSchema` after `salary: amountSchema,`:
```ts
  loanUntilSeason: z.number().int().min(1900).max(2200).optional(),
```
Extend the `superRefine` body after the staff check:
```ts
  if (transfer.type === 'loan' && (!transfer.playerId || transfer.loanUntilSeason === undefined)) {
    ctx.addIssue({
      code: 'custom',
      message: 'loan transfer needs a playerId and loanUntilSeason',
      path: ['playerId'],
    });
  }
  if (transfer.type !== 'loan' && transfer.loanUntilSeason !== undefined) {
    ctx.addIssue({
      code: 'custom',
      message: 'only loan transfers may set loanUntilSeason',
      path: ['loanUntilSeason'],
    });
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/schema.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/domain/schema.test.ts
git commit -m "feat: add loan fields to transfer domain model and schema"
```

---

### Task 2: Carry the loan field through SimulationDelta

**Files:**
- Modify: `src/sim/delta.ts:10-26`
- Modify: `src/sim/delta.ts:57-67`
- Modify: `src/sim/delta.ts:124-159`
- Modify: `src/sim/delta.ts:228-257`
- Modify: `src/sim/delta.ts:259-293`
- Modify: `src/sim/delta.ts:440-448`
- Modify: `src/sim/delta.ts:683-693`
- Test: `src/sim/delta.test.ts`

**Interfaces:**
- Consumes: `captureStateCheckpoint`, `buildSimulationDelta`, `applySimulationDelta`, `makeMiniCareer` (local to test file).
- Produces: `PlayerFieldPatch.loan?: PlayerLoan | null` that faithfully replays loan start and loan return.

- [ ] **Step 1: Write the failing test**

Add to `src/sim/delta.test.ts` after the midseason replay test:

```ts
  it('reproduces exact GameState when a midseason loan starts', () => {
    const workerState = makeMiniCareer('delta-loan');
    const season = currentSeason(workerState);
    season.currentWeek = 17;
    season.phase = 'midseason';
    season.midseasonWeek = 0;
    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);

    const lenderId = clubs[0].id;
    const borrowerId = clubs[1].id;
    const loaned = Object.values(workerState.players).find(
      (p) => p.clubId === lenderId && (p.squad ?? 'senior') === 'senior',
    )!;
    loaned.loan = {
      fromClubId: lenderId,
      untilSeason: season.year,
      transferId: 'transfer:loan-delta',
    };
    loaned.clubId = borrowerId;
    advanceMidseasonWeek(workerState);

    const delta = buildSimulationDelta(workerState, checkpoint);
    expect(delta).not.toBeNull();
    expect(delta!.playerPatches[loaned.id]?.loan).toEqual(loaned.loan);

    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));
    expect(nextMain).toEqual(workerState);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/delta.test.ts -t "midseason loan starts"`
Expected: FAIL — `playerPatches[loaned.id].loan` is `undefined` because the checkpoint/patch does not track `loan`.

- [ ] **Step 3: Write minimal implementation**

In `src/sim/delta.ts`, add `PlayerLoan` to the type import block:
```ts
  PlayerLoan,
```
Add to `PlayerFieldPatch`:
```ts
  loan?: PlayerLoan | null;
```
Add to `StateCheckpoint` after `prevPlayerTransferHistoryLen: Int32Array;`:
```ts
  prevPlayerLoans: (PlayerLoan | null)[];
```
In `captureStateCheckpoint`, after `const prevPlayerTransferHistoryLen = new Int32Array(n);`:
```ts
  const prevPlayerLoans: (PlayerLoan | null)[] = new Array(n);
```
Inside the player loop after `prevPlayerTransferHistoryLen[i] = player.transferHistory.length;`:
```ts
  prevPlayerLoans[i] = player.loan ?? null;
```
In the checkpoint return object after `prevPlayerTransferHistoryLen,`:
```ts
    prevPlayerLoans,
```
In `buildSimulationDelta`, after the `player.clubId` patch block:
```ts
    const prevLoan = checkpoint.prevPlayerLoans[i] ?? null;
    const currentLoan = player.loan ?? null;
    if (
      currentLoan?.fromClubId !== prevLoan?.fromClubId
      || currentLoan?.untilSeason !== prevLoan?.untilSeason
      || currentLoan?.transferId !== prevLoan?.transferId
    ) {
      patch = patch ?? {};
      patch.loan = currentLoan;
    }
```
In `applySimulationDelta`, after the `transferHistory` line:
```ts
    if ('loan' in patch) player.loan = patch.loan ?? undefined;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/delta.test.ts`
Expected: PASS (all existing replay tests plus the new loan test).

- [ ] **Step 5: Commit**

```bash
git add src/sim/delta.ts src/sim/delta.test.ts
git commit -m "feat: replay active player loans through simulation delta"
```

---

### Task 3: Generate loans in the transfer AI

**Files:**
- Modify: `src/sim/transfers/ai.ts:55-65`
- Modify: `src/sim/transfers/ai.ts:116-127`
- Modify: `src/sim/transfers/ai.ts:240-249`
- Modify: `src/sim/transfers/ai.ts:340-350`
- Modify: `src/sim/transfers/ai.ts:588-616`
- Modify: `src/sim/transfers/ai.ts:659-664`
- Test: `src/sim/transfers/ai.test.ts`

**Interfaces:**
- Consumes: `runTransferWeek(input: TransferWeekInput): Transfer[]`, `pushTransfer`, `Candidate`, `squadByClub`, `countsFor`, `existingTransferIds`, `rng`.
- Produces: `Transfer` rows with `type: 'loan'` and `loanUntilSeason`; `player.loan` set on active loans; helper `recordClubStint(season, player, clubId)` reused by permanent and loan moves.

- [ ] **Step 1: Write the failing tests**

Add to `src/sim/transfers/ai.test.ts`, inside `describe('runTransferWeek', ...)`:

```ts
  it('loans a young fringe player to a short club without a fee or budget change', () => {
    const game = gameWith(25, 21, 0);
    for (const player of Object.values(game.players).filter((p) => p.clubId === clubB.id)) {
      player.value = 100_000_000; // no affordable permanent signing
    }
    const budgets = {
      a: game.clubs[clubA.id].transferBudget,
      b: game.clubs[clubB.id].transferBudget,
    };

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    const loan = transfers.find((transfer) => transfer.type === 'loan');
    expect(loan).toBeDefined();
    expect(loan).toMatchObject({
      fromClubId: clubA.id,
      toClubId: clubB.id,
      fee: 0,
      loanUntilSeason: 2025,
    });
    const loaned = game.players[loan!.playerId!];
    expect(loaned.clubId).toBe(clubB.id);
    expect(loaned.loan).toEqual({
      fromClubId: clubA.id,
      untilSeason: 2025,
      transferId: loan!.id,
    });
    expect(game.clubs[clubA.id].transferBudget).toBe(budgets.a);
    expect(game.clubs[clubB.id].transferBudget).toBe(budgets.b);
  });

  it('uses a two-season loan only for a young squad in the off-season', () => {
    const young = gameWith(25, 21, 0);
    for (const player of Object.values(young.players)) {
      if (player.clubId === clubA.id) player.birthDate = '2005-06-01';
    }
    runTransferWeek({
      state: young,
      window: 'offseason',
      week: 1,
      rng: deterministicRng(),
    });
    const loan = young.seasons[0].transfers.find((transfer) => transfer.type === 'loan');
    expect(loan?.loanUntilSeason).toBe(2027);

    const older = gameWith(25, 21, 0);
    for (const player of Object.values(older.players)) {
      if (player.clubId === clubA.id) player.birthDate = '1999-06-01';
    }
    runTransferWeek({
      state: older,
      window: 'offseason',
      week: 1,
      rng: deterministicRng(),
    });
    expect(older.seasons[0].transfers.find((t) => t.type === 'loan')?.loanUntilSeason).toBe(2026);
  });

  it('never loans a player who is already on loan', () => {
    const game = gameWith(25, 21, 0);
    const first = Object.values(game.players).find(
      (p) => p.clubId === clubA.id && p.position !== 'GK',
    )!;
    first.loan = { fromClubId: clubA.id, untilSeason: 2025, transferId: 'transfer:existing' };

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });
    expect(transfers.some((t) => t.type === 'loan' && t.playerId === first.id)).toBe(false);
    expect(first.clubId).toBe(clubA.id);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/transfers/ai.test.ts -t "loans|two-season loan|already on loan"`
Expected: FAIL — no `type: 'loan'` transfers are produced.

- [ ] **Step 3: Write minimal implementation**

In `src/sim/transfers/ai.ts`, add `loanUntilSeason?: number;` to `TransferInput` after `salary: number;`.

Change `releaseToFreeAgency` guard at line 126:
```ts
  if (!player || player.clubId === null || player.loan) return null;
```

Insert a helper after `pushTransfer`:
```ts
function recordClubStint(season: Season, player: Player, clubId: ClubId): void {
  if (player.seasonStats.appearances === 0) return;
  const entry = {
    seasonId: season.id,
    clubId,
    appearances: player.seasonStats.appearances,
    goals: player.seasonStats.goals,
    assists: player.seasonStats.assists,
    ratingSum: Math.round(player.seasonStats.ratingSum * 10) / 10,
  };
  const existingIndex = player.clubHistory.findIndex(
    (history) => history.seasonId === season.id && history.clubId === clubId,
  );
  if (existingIndex >= 0) player.clubHistory[existingIndex] = entry;
  else player.clubHistory.push(entry);
}

function resetSeasonStats(player: Player): void {
  player.seasonStats = {
    appearances: 0,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    minutes: 0,
    ratingSum: 0,
  };
}
```

In the main player scan loop, after `if (player.retired) continue;` add:
```ts
    if (player.loan) continue;
```

In the overfull-club release filter, change the `.filter((player) => !isOnlyGoalkeeper(squad, player))` line to:
```ts
      .filter((player) => !player.loan && !isOnlyGoalkeeper(squad, player))
```

Replace the permanent-move stat block (the `if (fromClubId !== null) { ... }` containing the `clubHistory` entry and the inline `player.seasonStats = {...}`) with:
```ts
      if (fromClubId !== null) {
        recordClubStint(season, player, fromClubId);
        resetSeasonStats(player);
      }
```

Insert the loan pass immediately before `return transfers;` at the end of `runTransferWeek`:
```ts
  // One loan per needy club keeps this pass bounded on a 133k-player world.
  const borrowers = rng.shuffle(clubIds.filter((clubId) => (
    (squadByClub.get(clubId) ?? []).length < MIN_SQUAD
  )));
  for (const borrowerId of borrowers) {
    if (!rng.chance(0.5)) continue;
    const group = largestDeficit(countsFor(borrowerId));
    const lenderCandidates = candidatesByGroup[group]
      .filter((candidate) => {
        const lenderId = candidate.fromClubId;
        const player = candidate.player;
        if (!lenderId || lenderId === borrowerId) return false;
        if (player.loan || player.clubId !== lenderId) return false;
        const lenderSquad = squadByClub.get(lenderId) ?? [];
        if (lenderSquad.length <= MIN_SQUAD) return false;
        return !(player.position === 'GK' && isOnlyGoalkeeper(lenderSquad, player));
      })
      .sort((a, b) => (
        a.player.seasonStats.appearances - b.player.seasonStats.appearances
        || a.age - b.age
        || a.player.id.localeCompare(b.player.id)
      ));
    const candidate = lenderCandidates[0];
    if (!candidate) continue;

    const player = candidate.player;
    const fromClubId = candidate.fromClubId!;
    const twoSeasons = !isMidseason && candidate.age <= 23 && rng.chance(0.2);
    const untilSeason = twoSeasons
      ? season.year + 2
      : isMidseason
        ? season.year
        : season.year + 1;

    recordClubStint(season, player, fromClubId);
    resetSeasonStats(player);

    const transfer = pushTransfer(season, {
      type: 'loan',
      window,
      week,
      playerId: player.id,
      fromClubId,
      toClubId: borrowerId,
      fee: 0,
      salary: player.salary,
      loanUntilSeason: untilSeason,
    }, rng, existingTransferIds);

    player.transferHistory.push({
      transferId: transfer.id,
      seasonId: season.id,
      fromClubId,
      toClubId: borrowerId,
      fee: 0,
    });
    player.loan = { fromClubId, untilSeason, transferId: transfer.id };
    player.clubId = borrowerId;

    squadByClub.set(
      fromClubId,
      (squadByClub.get(fromClubId) ?? []).filter((member) => member.id !== player.id),
    );
    countsFor(fromClubId)[POSITION_GROUP[player.position]] -= 1;
    const borrowerSquad = squadByClub.get(borrowerId) ?? [];
    borrowerSquad.push(player);
    squadByClub.set(borrowerId, borrowerSquad);
    countsFor(borrowerId)[POSITION_GROUP[player.position]] += 1;
    transfers.push(transfer);
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/transfers/ai.test.ts`
Expected: PASS, including all existing transfer tests (the `recordClubStint` refactor must not change permanent-move results).

- [ ] **Step 5: Commit**

```bash
git add src/sim/transfers/ai.ts src/sim/transfers/ai.test.ts
git commit -m "feat: simulate player loans in transfer windows"
```

---

### Task 4: Return expired loans at season rollover

**Files:**
- Modify: `src/sim/season/offseason.ts:327-340`
- Test: `src/sim/season/offseason.test.ts`

**Interfaces:**
- Consumes: `uniqueTransferId(season, playerId, clubId)` (already in `offseason.ts`), `startNextSeason`.
- Produces: `returnExpiredLoans(state, oldSeason)` called before `developPlayers`; player returns to `loan.fromClubId`, `loan` cleared, return `Transfer` appended to `oldSeason.transfers`.

- [ ] **Step 1: Write the failing test**

Add to `src/sim/season/offseason.test.ts` inside the `describe('off-season and season rollover', ...)` block:

```ts
  it('returns a one-season loan to its parent club at rollover', () => {
    const game = createNewGame('loan-return');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const [parent, borrower] = Object.values(game.clubs);
    const loaned = Object.values(game.players).find(
      (p) => p.clubId === parent.id && !p.retired && (p.squad ?? 'senior') === 'senior',
    )!;
    loaned.clubId = borrower.id;
    loaned.loan = {
      fromClubId: parent.id,
      untilSeason: oldSeason.year,
      transferId: 'transfer:loan-return-test',
    };

    for (let week = 0; week < 8; week += 1) advanceOffseasonWeek(game);
    startNextSeason(game);

    expect(loaned.clubId).toBe(parent.id);
    expect(loaned.loan).toBeUndefined();
    const returnRow = oldSeason.transfers.find(
      (t) => t.type === 'loan' && t.playerId === loaned.id && t.toClubId === parent.id,
    );
    expect(returnRow).toMatchObject({
      fromClubId: borrower.id,
      toClubId: parent.id,
      fee: 0,
      loanUntilSeason: oldSeason.year,
    });
    expect(loaned.transferHistory.some((entry) => entry.transferId === returnRow!.id)).toBe(true);
  });

  it('does not return a two-season loan early', () => {
    const game = createNewGame('loan-return-two-years');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const [parent, borrower] = Object.values(game.clubs);
    const loaned = Object.values(game.players).find(
      (p) => p.clubId === parent.id && !p.retired && (p.squad ?? 'senior') === 'senior',
    )!;
    loaned.clubId = borrower.id;
    loaned.loan = {
      fromClubId: parent.id,
      untilSeason: oldSeason.year + 2,
      transferId: 'transfer:loan-two-year-test',
    };

    for (let week = 0; week < 8; week += 1) advanceOffseasonWeek(game);
    startNextSeason(game);

    expect(loaned.clubId).toBe(borrower.id);
    expect(loaned.loan).toBeDefined();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/season/offseason.test.ts -t "loan"`
Expected: FAIL — `loaned.clubId` is still `borrower.id` after rollover and no return transfer exists.

- [ ] **Step 3: Write minimal implementation**

Insert after `uniqueTransferId` in `src/sim/season/offseason.ts`:
```ts
function returnExpiredLoans(state: GameState, oldSeason: Season): void {
  for (const player of Object.values(state.players)) {
    const loan = player.loan;
    if (!loan || oldSeason.year < loan.untilSeason) continue;
    const fromClubId = player.clubId;
    if (fromClubId === null) continue;

    const id = uniqueTransferId(oldSeason, player.id, loan.fromClubId);
    oldSeason.transfers.push({
      id,
      seasonId: oldSeason.id,
      type: 'loan',
      window: 'offseason',
      week: 8,
      playerId: player.id,
      fromClubId,
      toClubId: loan.fromClubId,
      fee: 0,
      salary: player.salary,
      loanUntilSeason: loan.untilSeason,
    });
    player.transferHistory.push({
      transferId: id,
      seasonId: oldSeason.id,
      fromClubId,
      toClubId: loan.fromClubId,
      fee: 0,
    });
    player.clubId = loan.fromClubId;
    delete player.loan;
  }
}
```

In `startNextSeason`, after `assertWorldReadyForNextSeason(state);` add:
```ts
  returnExpiredLoans(state, oldSeason);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/season/offseason.test.ts`
Expected: PASS, including the existing rollover tests.

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/offseason.ts src/sim/season/offseason.test.ts
git commit -m "feat: return expired loans at season rollover"
```

---

### Task 5: Show loans in the Transfers page and player history

**Files:**
- Modify: `src/features/transfers/TransfersPage.tsx:23-26`
- Modify: `src/features/transfers/TransfersPage.tsx:144-157`
- Modify: `src/features/transfers/TransfersPage.tsx:163`
- Modify: `src/features/transfers/TransfersPage.tsx:233-245`
- Modify: `src/features/transfers/TransfersPage.tsx:264-268`
- Modify: `src/features/transfers/TransfersPage.tsx:316-327`
- Modify: `src/features/players/PlayerPage.tsx:432-475`
- Test: `src/features/transfers/TransfersPage.test.tsx`

**Interfaces:**
- Consumes: `Transfer.loanUntilSeason`, `formatSeasonLabel(year)`, `player.transferHistory`, `game.seasons[].transfers`.
- Produces: `Type = Loan` filter option, `Loan until` column, `loanCount` stat, loan badge in player transfer history.

- [ ] **Step 1: Write the failing test**

Add to `src/features/transfers/TransfersPage.test.tsx` inside `describe('TransfersPage', ...)`:

```tsx
  it('filters loan transfers and shows the loan-until season', () => {
    const loanPlayer = makePlayer({ id: 'player:loan', clubId: to.id, displayName: 'Loaned Player' });
    const loanTransfer = {
      ...transfer,
      id: 'transfer:loan',
      type: 'loan' as const,
      playerId: loanPlayer.id,
      loanUntilSeason: 2026,
      fee: 0,
    };
    const loanSeason = makeSeason({
      ...season,
      transfers: [loanTransfer],
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [from.id]: from, [to.id]: to },
        players: { [loanPlayer.id]: loanPlayer },
        seasons: [loanSeason],
        currentSeasonId: loanSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    expect(screen.getByText('Loaned Player')).toBeInTheDocument();
    expect(screen.getByText('2026/27')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'player' } });
    expect(screen.getByText('No transfers match these filters.')).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/transfers/TransfersPage.test.tsx -t "filters loan transfers"`
Expected: FAIL — no `Type` option with value `loan`, so switching to `player` still shows the loan row; the `2026/27` cell does not exist.

- [ ] **Step 3: Write minimal implementation**

In `src/features/transfers/TransfersPage.tsx`:

Change `TYPE_LABELS` to:
```ts
const TYPE_LABELS: Record<TransferType, string> = {
  player: 'Player',
  staff: 'Staff',
  loan: 'Loan',
};
```

Change `totals` return/destructure to include `loanCount`:
```ts
    if (!game) return { totalFees: 0, playerTransfers: 0, loanCount: 0, transferCount: 0 };
    let totalFees = 0;
    let playerTransfers = 0;
    let loanCount = 0;
    let transferCount = 0;
    for (const candidate of game.seasons) {
      for (const transfer of candidate.transfers) {
        transferCount += 1;
        totalFees += transfer.fee;
        if (transfer.type === 'player') playerTransfers += 1;
        if (transfer.type === 'loan') loanCount += 1;
      }
    }
    return { totalFees, playerTransfers, loanCount, transferCount };
```
and
```ts
  const { totalFees, playerTransfers, loanCount, transferCount } = totals;
```

Add a column after the `fee` column:
```ts
    {
      key: 'loanUntil',
      header: 'Loan until',
      align: 'right',
      render: (transfer) => (transfer.loanUntilSeason === undefined
        ? <span className="text-[var(--muted)]">—</span>
        : formatSeasonLabel(transfer.loanUntilSeason)),
    },
```

Change the Transfers stat detail:
```tsx
          detail={`${playerTransfers.toLocaleString('en-GB')} player moves · ${loanCount.toLocaleString('en-GB')} loans`}
```

Add to the Type select after the staff option:
```tsx
            <option value="loan">Loans</option>
```

In `src/features/players/PlayerPage.tsx`, inside `TransferHistoryCard` after the `rows` declaration add:
```ts
  const loanUntilById = new Map<string, number>();
  for (const candidate of game.seasons) {
    for (const transfer of candidate.transfers) {
      if (transfer.type === 'loan' && transfer.loanUntilSeason !== undefined) {
        loanUntilById.set(transfer.id, transfer.loanUntilSeason);
      }
    }
  }
```
Insert a column after the `season` column:
```ts
    {
      key: 'kind',
      header: 'Kind',
      render: (row) => {
        const until = loanUntilById.get(row.transferId);
        return until === undefined
          ? <span className="text-[var(--muted)]">Transfer</span>
          : <span>Loan · until {formatSeasonLabel(until)}</span>;
      },
    },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/transfers/TransfersPage.test.tsx src/features/players/PlayerPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/transfers/TransfersPage.tsx src/features/transfers/TransfersPage.test.tsx src/features/players/PlayerPage.tsx
git commit -m "feat: display loans in transfers table and player history"
```

---

### Task 6: Full verification

**Files:** none modified.

- [ ] **Step 1: Type-check**

Run: `npm run typecheck`
Expected: PASS with no errors.

- [ ] **Step 2: Run the full unit suite**

Run: `npm test`
Expected: PASS, including `fullCareer.test.ts`, `fourYearSoak.test.ts`, and all delta/worker replay tests.

- [ ] **Step 3: Lint changed files**

Run: `npx eslint src/domain/types.ts src/domain/schema.ts src/sim/delta.ts src/sim/transfers/ai.ts src/sim/season/offseason.ts src/features/transfers/TransfersPage.tsx src/features/players/PlayerPage.tsx`
Expected: no errors.

- [ ] **Step 4: Report**

Summarize: loan generation, return behaviour, UI, tests run, and any unresolved risk (loan volume tuning, return row stored in the outgoing season).
