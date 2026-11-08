# Career Hub & Multi-World Save System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide an immersive Start Menu / Career Hub (`/welcome`), custom user-defined world names when creating a game, multi-world persistence in IndexedDB with load/delete support, and a "Đổi World" button on Dashboard and TopBar.

**Architecture:** Extend IndexedDB in `storage.ts` with `worlds` and `active` object stores for multi-slot persistence with backwards-compatibility migration; extend `careerStore.ts` with multi-world management methods (`createNamedCareer`, `loadNamedCareer`, `refreshSavedWorlds`, `deleteSavedCareer`, `exitToCareerHub`); build a full-screen pitch-themed `WelcomePage.tsx` with "+ Game mới", "Tiếp tục", and "Tải trò chơi"; connect routing and "Đổi World" buttons.

**Tech Stack:** React, TypeScript, React Router v7, Zustand, Tailwind CSS, Lucide icons, `idb` (IndexedDB), Vitest, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-08-career-hub-multi-world-design.md`

## Global Constraints
- Every new world must allow user-defined naming (`name: string`) falling back to a sensible default (`Thế giới mới 1`).
- Backward compatibility: any existing single-slot career in IndexedDB must be migrated without data loss.
- Returning to Career Hub ("Đổi World") must never wipe the saved state; active game must be auto-saved.
- Responsive and accessible design matching the reference image (`media_1794119038834_1bf169e0.jpg`): green soccer turf background, soccer pitch lines, branded icon, bold green action buttons.

## Review Focus
1. Creating a world with whitespace-only name falls back to a generated default name.
2. Deleting the currently active world clears the active pointer and updates the saved worlds list cleanly.
3. Legacy career in IndexedDB `'current'` is automatically converted into a saved world slot upon first load.
4. Continuing from WelcomePage correctly resumes the active world and navigates to the dashboard.
5. Clicking "Đổi World" in Dashboard or TopBar preserves the latest game state and returns to `/welcome`.

---

### Task 1: Multi-World IndexedDB Storage Layer

**Files:**
- Modify: `src/lib/storage.ts`
- Test: `src/lib/storage.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface SavedWorldSummary {
    id: string;
    name: string;
    seed: string;
    updatedAt: string;
    seasonYear: number;
    currentWeek: number;
    clubCount: number;
  }
  export interface SavedWorldRecord extends SavedWorldSummary {
    state: GameState;
  }
  export function listSavedWorlds(): Promise<SavedWorldSummary[]>
  export function saveWorld(id: string, name: string, state: GameState): Promise<SavedWorldSummary>
  export function loadWorld(id: string): Promise<{ record: SavedWorldRecord; restoredFromBackup: boolean } | null>
  export function deleteWorld(id: string): Promise<void>
  export function getActiveWorldId(): Promise<string | null>
  export function setActiveWorldId(id: string | null): Promise<void>
  ```

- [ ] **Step 1: Write failing unit tests for multi-world storage operations**
  In `src/lib/storage.test.ts`, add tests for `saveWorld`, `listSavedWorlds`, `loadWorld`, `deleteWorld`, `getActiveWorldId`/`setActiveWorldId`, and legacy migration from `'current'`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/lib/storage.test.ts`
  Expected: FAIL with `saveWorld` / `listSavedWorlds` not defined.
- [ ] **Step 3: Implement multi-world storage functions in `src/lib/storage.ts`**
  Add `worlds` and `active` object stores to the IndexedDB schema (version 2 with migration), implement `saveWorld`, `listSavedWorlds`, `loadWorld`, `deleteWorld`, `getActiveWorldId`, and `setActiveWorldId`, with fallback to migrate any legacy save.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run src/lib/storage.test.ts`
  Expected: PASS.
- [ ] **Step 5: Verify existing storage tests still pass**
  Run: `npx vitest run src/lib/storage.test.ts`

---

### Task 2: Multi-World State Management in Career Store

**Files:**
- Modify: `src/store/careerStore.ts`
- Test: `src/store/careerStore.test.ts`

**Interfaces:**
- Consumes: `listSavedWorlds`, `saveWorld`, `loadWorld`, `deleteWorld`, `getActiveWorldId`, `setActiveWorldId` from `src/lib/storage.ts`
- Produces in `CareerStore`:
  ```ts
  currentWorldId: string | null;
  currentWorldName: string;
  savedWorlds: SavedWorldSummary[];
  createNamedCareer(name: string, seed: string): Promise<void>;
  loadNamedCareer(worldId: string): Promise<void>;
  deleteSavedCareer(worldId: string): Promise<void>;
  refreshSavedWorlds(): Promise<void>;
  exitToCareerHub(): void;
  ```

- [ ] **Step 1: Write failing unit tests for `careerStore` multi-world actions**
  In `src/store/careerStore.test.ts`, add tests for creating a named career, loading a named career, deleting a career, and switching between worlds.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/store/careerStore.test.ts`
  Expected: FAIL with `createNamedCareer` is not a function.
- [ ] **Step 3: Implement multi-world actions in `src/store/careerStore.ts`**
  Add `currentWorldId`, `currentWorldName`, `savedWorlds`, `createNamedCareer(name, seed)`, `loadNamedCareer(id)`, `deleteSavedCareer(id)`, `refreshSavedWorlds()`, and `exitToCareerHub()`. Update `init()` to load the active world if set, or populate `savedWorlds`.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run src/store/careerStore.test.ts`
  Expected: PASS.

---

### Task 3: Career Hub UI Component (`WelcomePage`)

**Files:**
- Create: `src/features/welcome/WelcomePage.tsx`
- Test: `src/features/welcome/WelcomePage.test.tsx`

**Interfaces:**
- Consumes: `useCareerStore` (`createNamedCareer`, `loadNamedCareer`, `deleteSavedCareer`, `savedWorlds`, `currentWorldId`, `career`, `status`)
- Produces: `<WelcomePage />` React component

- [ ] **Step 1: Write failing component tests for `WelcomePage`**
  In `src/features/welcome/WelcomePage.test.tsx`, test rendering title, "+ Game mới" opens modal with World Name input, "Tiếp tục" resumes active career and navigates to `/`, "Tải trò chơi" opens load modal with saved world list and delete option.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/features/welcome/WelcomePage.test.tsx`
  Expected: FAIL with component missing.
- [ ] **Step 3: Implement `WelcomePage.tsx`**
  Design with pitch turf background (gradient + soccer pitch markings), branded golden trophy/ball logo, Game title "Global Football Database", 3 main action buttons ("+ Game mới", "Tiếp tục", "Tải trò chơi"), "Game mới" modal with custom World Name input, and "Tải trò chơi" modal listing saved worlds with load/delete controls.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run src/features/welcome/WelcomePage.test.tsx`
  Expected: PASS.

---

### Task 4: Router, AppLayout & "Đổi World" Navigation Integration

**Files:**
- Modify: `src/app/router.tsx`
- Modify: `src/app/layout/AppLayout.tsx`
- Modify: `src/app/layout/TopBar.tsx`
- Modify: `src/features/dashboard/DashboardPage.tsx`
- Test: `src/app/layout/AppLayout.test.tsx`
- Test: `src/features/dashboard/DashboardPage.test.tsx`

**Interfaces:**
- Consumes: `<WelcomePage />`, `exitToCareerHub`
- Produces: `/welcome` route, automatic redirect to `/welcome` when no world is active, "Đổi World" buttons in `TopBar.tsx` and `DashboardPage.tsx`

- [ ] **Step 1: Write failing tests for route & "Đổi World" button**
  In `src/features/dashboard/DashboardPage.test.tsx` and `src/app/layout/AppLayout.test.tsx`, verify "Đổi World" button appears, and when no career is active, `/welcome` is accessible.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
  Expected: FAIL looking for "Đổi World" button.
- [ ] **Step 3: Integrate route and "Đổi World" buttons**
  Add `/welcome` route in `router.tsx`. In `AppLayout.tsx`, if career is null, navigate or link to `/welcome`. Add "Đổi World" button in `TopBar.tsx` (next to season/week badge) and in `DashboardPage.tsx` header actions.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx src/app/layout/AppLayout.test.tsx`
  Expected: PASS.

---

### Task 5: Full Suite Verification & Build

- [ ] **Step 1: Run complete test suite**
  Run: `npm test`
  Expected: All 60+ test suites pass with 0 errors.
- [ ] **Step 2: Run linter**
  Run: `npm run lint`
  Expected: 0 lint errors or warnings.
- [ ] **Step 3: Run production build**
  Run: `npm run build`
  Expected: Successful Vite production bundle.
