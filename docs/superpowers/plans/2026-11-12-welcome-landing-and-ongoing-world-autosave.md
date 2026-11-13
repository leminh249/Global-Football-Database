# Welcome Landing Page & Ongoing World Auto-Save / Auto-Load Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure the application root (`/` and `localhost`) to render the Welcome screen 100% of the time, seamlessly detect and load the ongoing world via "Tiếp tục", move the in-game dashboard to `/dashboard`, and ensure ongoing world state is automatically saved and resumed without data loss.

**Architecture:** 
1. Use React Router pathless layout for `AppLayout` so in-game routes (`/dashboard`, `/clubs`, etc.) are isolated from the standalone root Welcome screen at `/` (and `/welcome`).
2. Update `Sidebar.tsx` navigation link for Dashboard to `/dashboard` and "Đổi World" buttons to navigate to `/`.
3. Enhance `careerStore` and `WelcomePage` so mounting Welcome initializes storage, identifies the ongoing world (active world or most recent saved world), and "Tiếp tục" resumes into `/dashboard`.

**Tech Stack:** React 19, TypeScript, React Router v6, Zustand, IndexedDB (`idb`), Vitest, Testing Library.

**Spec:** [docs/superpowers/specs/2026-11-12-welcome-landing-and-ongoing-world-autosave-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-11-12-welcome-landing-and-ongoing-world-autosave-design.md)

## Global Constraints
- Every route test must use `MemoryRouter` or `createMemoryRouter` with explicit routes.
- No regression in existing 75 test suites (all 346+ tests must pass).
- Do not introduce breaking schema or storage changes to IndexedDB DB version 4.
- All in-game sub-routes (`/competitions`, `/clubs`, `/players`, `/staff`, `/referees`, `/fixtures`, `/transfers`, `/search`, `/data`) must continue to render inside `AppLayout`.

## Review Focus
1. User enters `http://localhost:5173/` directly with existing saved worlds: must show Welcome screen with "Tiếp tục" active displaying the ongoing world name.
2. User enters `http://localhost:5173/` with zero saved worlds: must show Welcome screen with "Tiếp tục" disabled ("Chưa có dữ liệu").
3. User clicks "Đổi World" in Dashboard: saves world, clears in-memory career, navigates to `/`, but retains ongoing world pointer so "Tiếp tục" remains available.
4. User clicks "Dashboard" on the Sidebar while in-game: navigates to `/dashboard` without leaving or re-initializing the world.
5. User navigates directly to `/dashboard`: `AppLayout` automatically loads the ongoing world if not already in memory.

---

### Task 1: Store Ongoing World Persistence & Exit Behavior

**Files:**
- Modify: `src/store/careerStore.ts`
- Modify: `src/store/careerStore.test.ts`

**Interfaces:**
- `exitToCareerHub(): void`: saves active world to IndexedDB without clearing `activeId` from storage, sets `career: null`.
- `init(): Promise<void>`: if `activeId` is present, loads it; if no `activeId` but `savedWorlds.length > 0`, falls back to `savedWorlds[0].id` and sets `currentWorldId` and `currentWorldName`.

- [ ] **Step 1: Write the failing tests in `src/store/careerStore.test.ts`**

Add tests verifying:
1. `exitToCareerHub` saves the current world and keeps `currentWorldId` populated as the ongoing world while clearing in-memory `career`.
2. `init()` populates `currentWorldId` and `currentWorldName` from the latest saved world when `activeId` was not explicitly stored.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/store/careerStore.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement updates in `src/store/careerStore.ts`**

In `exitToCareerHub`:
- Save current world via `saveWorld(currentWorldId, currentWorldName, career)`.
- Do NOT delete `currentId` from active store (or set active world to `currentWorldId`).
- Set `{ career: null }` (keep `currentWorldId` and `currentWorldName` or ensure `savedWorlds` is refreshed).

In `init`:
- After fetching `worlds`, if no `activeId` but `worlds.length > 0`, use `worlds[0].id` as fallback active world so `currentWorldId` and `currentWorldName` reflect the ongoing world.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/store/careerStore.test.ts`
Expected: PASS

- [ ] **Step 5: Commit changes**

```bash
git add src/store/careerStore.ts src/store/careerStore.test.ts
git commit -m "feat(store): preserve ongoing world pointer on exitToCareerHub and init"
```

---

### Task 2: Router & Layout Restructuring for Root Welcome and `/dashboard`

**Files:**
- Modify: `src/app/router.tsx`
- Modify: `src/app/layout/Sidebar.tsx`
- Modify: `src/app/layout/AppLayout.tsx`
- Modify: `src/app/layout/TopBar.tsx`
- Modify: `src/features/dashboard/DashboardPage.tsx`
- Modify: `src/app/layout/AppLayout.test.tsx`
- Modify: `src/features/dashboard/DashboardPage.test.tsx`

**Interfaces:**
- `appRoutes`:
  - `{ path: '/', element: <WelcomePage /> }`
  - `{ path: '/welcome', element: <WelcomePage /> }`
  - Pathless layout route `{ element: <AppLayout />, children: [{ path: 'dashboard', element: <DashboardPage /> }, ...] }`
- `Sidebar.tsx`: `NAV_ITEMS[0]` has `to: '/dashboard'`, `label: 'Dashboard'`.
- `TopBar.tsx` & `DashboardPage.tsx`: "Đổi World" navigates to `/`.

- [ ] **Step 1: Write failing tests in `AppLayout.test.tsx` and `DashboardPage.test.tsx`**

Update `AppLayout.test.tsx` to verify:
1. Navigating to `/` renders `WelcomePage`.
2. Navigating to `/dashboard` renders inside `AppLayout` with `DashboardPage`.
3. Sidebar link for Dashboard points to `/dashboard`.
4. "Đổi World" navigates to `/`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/app/layout/AppLayout.test.tsx src/features/dashboard/DashboardPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: Update `router.tsx`, `Sidebar.tsx`, `AppLayout.tsx`, `TopBar.tsx`, and `DashboardPage.tsx`**

- In `src/app/router.tsx`:
  - Set `/` and `/welcome` to `<WelcomePage />`.
  - Wrap in-game routes with pathless `{ element: <AppLayout />, children: [{ path: 'dashboard', element: <DashboardPage /> }, ...] }`.
- In `src/app/layout/Sidebar.tsx`:
  - Change `to: '/'` to `to: '/dashboard'` for the Dashboard nav item.
- In `src/app/layout/AppLayout.tsx`:
  - Change EmptyState Career Hub link to `/`.
- In `src/app/layout/TopBar.tsx` and `src/features/dashboard/DashboardPage.tsx`:
  - Change `navigate('/welcome')` on "Đổi World" to `navigate('/')`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/app/layout/AppLayout.test.tsx src/features/dashboard/DashboardPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit changes**

```bash
git add src/app/router.tsx src/app/layout/Sidebar.tsx src/app/layout/AppLayout.tsx src/app/layout/TopBar.tsx src/features/dashboard/DashboardPage.tsx src/app/layout/AppLayout.test.tsx src/features/dashboard/DashboardPage.test.tsx
git commit -m "feat(routes): make Welcome the root landing screen and move dashboard to /dashboard"
```

---

### Task 3: WelcomePage Ongoing World Auto-Detection & Resumption

**Files:**
- Modify: `src/features/welcome/WelcomePage.tsx`
- Modify: `src/features/welcome/WelcomePage.test.tsx`

**Interfaces:**
- `WelcomePage`:
  - Runs `init()` on mount.
  - Determines ongoing world from `career` (if in memory), `currentWorldId`, or `savedWorlds[0]`.
  - "Tiếp tục" button displays ongoing world name, loads world if not loaded, and navigates to `/dashboard`.
  - Creating or loading a world navigates to `/dashboard`.

- [ ] **Step 1: Write failing tests in `src/features/welcome/WelcomePage.test.tsx`**

Verify:
1. `WelcomePage` triggers `init()` on mount.
2. When saved worlds exist, "Tiếp tục" shows the ongoing world's name and is enabled.
3. Clicking "Tiếp tục" loads the ongoing world and navigates to `/dashboard`.
4. Creating a new game navigates to `/dashboard`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/features/welcome/WelcomePage.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement updates in `src/features/welcome/WelcomePage.tsx`**

- Connect `init` from `useCareerStore`.
- Run `useEffect(() => { void init(); }, [init]);`.
- Determine target ongoing world:
  ```ts
  const ongoingWorldId = currentWorldId || savedWorlds[0]?.id || null;
  const ongoingWorldName = currentWorldName || savedWorlds.find(w => w.id === ongoingWorldId)?.name || savedWorlds[0]?.name || '';
  const hasActiveCareer = Boolean(career || ongoingWorldId);
  ```
- In `handleContinue`:
  ```ts
  if (career) {
    navigate('/dashboard');
  } else if (ongoingWorldId) {
    await loadNamedCareer(ongoingWorldId);
    navigate('/dashboard');
  }
  ```
- In `handleCreateCareer` and `handleLoadWorld`:
  - Navigate to `/dashboard` instead of `/`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/features/welcome/WelcomePage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit changes**

```bash
git add src/features/welcome/WelcomePage.tsx src/features/welcome/WelcomePage.test.tsx
git commit -m "feat(welcome): auto-detect ongoing world on mount and resume into dashboard"
```

---

### Task 4: Full Test Suite Verification & Build Validation

**Files:**
- Check all existing tests across the codebase.

- [ ] **Step 1: Run full test suite**

Run: `npm test -- --run`
Expected: All 75 test suites PASS with 0 failures.

- [ ] **Step 2: Run build validation**

Run: `npm run build`
Expected: Build finishes with exit code 0 and bundles `dist/` cleanly.

- [ ] **Step 3: Final commit & status check**

```bash
git status
```
Ensure working tree is clean.
