# Batch Multi-Week Simulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement fast, arbitrary multi-week simulation in the Web Worker with real-time progress streaming, single IndexedDB commit, and responsive UI controls on TopBar.

**Architecture:** The simulation loop runs directly within Web Worker memory without inter-thread GameState serialization between weeks. The worker streams lightweight progress notifications to the main thread, while the store commits the final state to IndexedDB only once at completion. The TopBar allows entering arbitrary week numbers (1, 2, 3, 34, 42...), provides convenient quick chips, smart stop points at week 34 and off-season week 8, and visual progress feedback.

**Tech Stack:** TypeScript, React 19, Zustand, Web Workers, IndexedDB, Tailwind CSS / Lucide icons, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-10-batch-multi-week-simulation-design.md`

## Global Constraints

- Worker simulation loop must run strictly in RAM without intermediate serialization of `GameState`.
- Save to IndexedDB must happen exactly once at the end of the batch simulation.
- Simulating without `includeOffseason` must stop at week 34 (phase `'offseason'`, `offseasonWeek: 0`).
- Simulating with `includeOffseason: true` or 42 weeks must stop at off-season week 8 (`offseasonWeek === 8`) without auto-rolling over, leaving the "Start next season" button ready.
- All existing tests (245/245) must remain green; zero regressions in match determinism, transfers, or league standings.

## Review Focus

- User inputs 0, negative numbers, or non-numeric text into the weeks input: must be sanitized to valid integer >= 1.
- User requests more weeks than remaining in the regular season without `includeOffseason`: must cap and stop cleanly at week 34.
- User starts batch simulation from middle of the season (e.g. week 20) with 34 weeks: must stop at week 34 if `includeOffseason` is false, or run remaining 15 regular weeks + 8 off-season weeks if `includeOffseason` is true.
- User triggers batch simulation during off-season (e.g. week 3): must advance off-season weeks up to week 8 and stop.
- Worker throws an error mid-simulation: must catch cleanly, notify main thread via `{ ok: false, error }`, and restore store status to `'ready'` or `'error'` without corrupting stored game state.

---

### Task 1: Worker Protocol and In-Worker Batch Simulation Engine

**Files:**
- Modify: `src/sim/workerProtocol.ts`
- Modify: `src/sim/worker.ts`
- Test: `src/sim/worker.test.ts`

**Interfaces:**
- Produces:
  - `SimulationCommand`: includes `{ type: 'simulate-weeks'; weeks: number; includeOffseason?: boolean; state?: GameState }`
  - `SimulationProgressMessage`: `{ id: number; type: 'progress'; currentStep: number; totalSteps: number; currentWeek: number; phase: 'regular' | 'offseason'; label: string }`
  - Worker message handler supports `simulate-weeks` with progress posting and stopping at week 34 or off-season week 8.

- [ ] **Step 1: Write failing worker protocol tests**
Add tests in `src/sim/worker.test.ts` verifying:
1. `simulate-weeks` with `weeks = 3` advances 3 regular season weeks and emits progress events.
2. `simulate-weeks` stopping at week 34 when `includeOffseason: false`.
3. `simulate-weeks` with `includeOffseason: true` advancing through week 34 and stopping at `offseasonWeek === 8`.

- [ ] **Step 2: Run worker test to verify it fails**
Run: `npm test -- src/sim/worker.test.ts`
Expected: FAIL with unrecognized command or missing progress.

- [ ] **Step 3: Update `src/sim/workerProtocol.ts` and `src/sim/worker.ts`**
- In `workerProtocol.ts`: add `simulate-weeks` command type and `SimulationProgressMessage` type.
- In `worker.ts`: implement `simulateWeeksBatch(state, request, postProgress)`:
  - Loop up to `request.weeks`.
  - If `season.phase === 'regular'`: call `advanceWeek(heldState)`. If `season.phase === 'offseason'` and `!request.includeOffseason`, break.
  - If `season.phase === 'offseason'`: if `season.offseasonWeek < 8`, call `advanceOffseasonWeek(heldState)`. If `season.offseasonWeek >= 8`, break.
  - Emit progress after each week.
  - Return `{ id: request.id, ok: true, state: heldState }`.

- [ ] **Step 4: Run worker tests to verify they pass**
Run: `npm test -- src/sim/worker.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/sim/workerProtocol.ts src/sim/worker.ts src/sim/worker.test.ts
git commit -m "feat(sim): add in-worker batch multi-week simulation engine"
```

---

### Task 2: SimulationClient Progress Callback Support

**Files:**
- Modify: `src/lib/simulationClient.ts`
- Test: `src/lib/simulationClient.test.ts`

**Interfaces:**
- Consumes: `SimulationProgressMessage` from `src/sim/workerProtocol.ts`
- Produces: `SimulationClient.request(command: SimulationCommand, onProgress?: (progress: SimulationProgressMessage) => void): Promise<SimulationResponse>`

- [ ] **Step 1: Write failing simulationClient progress test**
In `src/lib/simulationClient.test.ts`:
Add test verifying that when worker posts messages with `type: 'progress'`, `onProgress` callback is called with each progress event, and the request Promise resolves only when the final response arrives.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm test -- src/lib/simulationClient.test.ts`
Expected: FAIL with `onProgress` not invoked or unrecognized parameter.

- [ ] **Step 3: Update `src/lib/simulationClient.ts`**
- Store `onProgress` in `PendingRequest` map.
- In `onMessage`: if `data.type === 'progress'`, look up pending request by `data.id`, invoke `entry.onProgress?.(data)`, and do NOT resolve/delete entry.
- If final response (`ok: true | false`), resolve/reject and delete entry as before.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm test -- src/lib/simulationClient.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/lib/simulationClient.ts src/lib/simulationClient.test.ts
git commit -m "feat(client): support simulation progress streaming"
```

---

### Task 3: CareerStore Multi-Week Simulation Action and Progress State

**Files:**
- Modify: `src/store/careerStore.ts`
- Test: `src/store/careerStore.test.ts`

**Interfaces:**
- Consumes: `SimulationClient.request(..., onProgress)`
- Produces:
  - Store fields: `simulationProgress: { current: number; total: number; label: string } | null`
  - Store action: `simulateWeeks(weeks: number, includeOffseason?: boolean): Promise<void>`
  - Guarantees `saveWorld` / `saveCareer` is executed exactly once upon batch completion.

- [ ] **Step 1: Write failing careerStore tests**
In `src/store/careerStore.test.ts`:
Add tests verifying:
1. `simulateWeeks(5)` calls client with `{ type: 'simulate-weeks', weeks: 5 }`, updates `simulationProgress`, and updates `career` when done.
2. `saveWorld` is only called once after completing 5 weeks.
3. Resets `simulationProgress` to null and `status` to `'ready'`.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm test -- src/store/careerStore.test.ts`
Expected: FAIL with `simulateWeeks` not a function.

- [ ] **Step 3: Implement `simulateWeeks` in `src/store/careerStore.ts`**
- Add `simulationProgress` to `CareerStore` interface and initial state.
- Implement `simulateWeeks(weeks, includeOffseason)`:
  - Set `status: 'simulating'`, `simulationProgress: { current: 0, total: weeks, label: 'Bắt đầu mô phỏng...' }`.
  - Call `getSimulationClient().request({ type: 'simulate-weeks', weeks, includeOffseason }, onProgress)`.
  - In `onProgress`: update `simulationProgress: { current: progress.currentStep, total: progress.totalSteps, label: progress.label }`.
  - On complete: merge state, save to storage once, reset `simulationProgress: null`, set `status: 'ready'`.
  - On error: set `status: 'ready'`, `simulationProgress: null`, `error: response.error`.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm test -- src/store/careerStore.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/store/careerStore.ts src/store/careerStore.test.ts
git commit -m "feat(store): add simulateWeeks action with single commit"
```

---

### Task 4: TopBar UI Controls, Presets, and Progress Feedback

**Files:**
- Modify: `src/app/layout/TopBar.tsx`
- Test: `src/app/layout/TopBar.test.tsx` (create or update)

**Interfaces:**
- Consumes: `useCareerStore` (`simulateWeeks`, `simulationProgress`, `advanceOffseasonWeek`, `startNextSeason`, `status`, `career`)
- Produces:
  - Number input for arbitrary weeks (e.g. 1, 2, 3, 34, 42...).
  - Preset quick chips: `+1`, `Hết vòng 34` (`34 - currentWeek + 1`), `Hết cả mùa` (`34 - currentWeek + 1 + 8`).
  - Checkbox / Toggle: `Kèm Off-season` (auto-checked when choosing full season or entering > remaining regular weeks).
  - Main button: `Simulate {N} week{s}` with spinner and step count when simulating.
  - Slim accent progress bar along bottom of TopBar during simulation.
  - When `season.phase === 'offseason'` and `offseasonWeek >= 8`: renders "Start next season" button.

- [ ] **Step 1: Write failing TopBar tests**
In `src/app/layout/TopBar.test.tsx`:
Test:
1. Renders number input with default value 1.
2. User can type custom number (e.g. "3") and submit -> calls `simulateWeeks(3, false)`.
3. Clicking "Hết vòng 34" calculates remaining regular weeks.
4. Clicking "Hết cả mùa" sets weeks and turns on `includeOffseason`.
5. When `status === 'simulating'` and `simulationProgress` exists, displays progress label and progress bar.
6. When `offseasonWeek === 8`, displays "Start next season" button.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm test -- src/app/layout/TopBar.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Update `src/app/layout/TopBar.tsx`**
- Implement controlled weeks input, preset chips, `includeOffseason` checkbox, and progress bar.
- Format labels and maintain accessible layout for mobile/desktop.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm test -- src/app/layout/TopBar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add src/app/layout/TopBar.tsx src/app/layout/TopBar.test.tsx
git commit -m "feat(ui): add multi-week simulation input, presets, and progress bar to TopBar"
```

---

### Task 5: Integration, Performance, and Full Regression Verification

**Files:**
- Test: `src/test/batchSimulation.test.ts` (new integration test)
- Check: Full test suite (`npm test -- --run`)
- Check: TypeScript typecheck (`npm run typecheck` or `npx tsc --noEmit`)
- Check: Linter (`npm run lint`)

- [ ] **Step 1: Create integration test `src/test/batchSimulation.test.ts`**
Simulate a career through multiple multi-week batches:
- Batch 1: 5 weeks -> verify week 6.
- Batch 2: 29 weeks -> verify stops cleanly at week 34 / offseasonWeek 0.
- Batch 3: 8 offseason weeks -> verify stops at offseasonWeek 8.
- Verify transfer records, domestic cup progression, and continental stages completed.

- [ ] **Step 2: Run full test suite**
Run: `npm test -- --run`
Expected: 100% tests pass (all existing 245 + new tests).

- [ ] **Step 3: Run TypeScript compiler and ESLint**
Run: `npm run typecheck` and `npm run lint`
Expected: 0 errors, 0 warnings.

- [ ] **Step 4: Commit**
```bash
git add src/test/batchSimulation.test.ts
git commit -m "test(sim): add multi-week batch simulation integration tests"
```
