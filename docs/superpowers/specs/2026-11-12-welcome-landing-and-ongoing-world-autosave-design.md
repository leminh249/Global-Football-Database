# Design Document: Welcome Landing (100% on App Launch) & Ongoing World Auto-Save / Auto-Load

- **Date:** 2026-11-12
- **Topic:** Welcome Page Landing & Ongoing World Management
- **Status:** Proposed

---

## 1. Intent & Context
Currently, accessing the application root (`http://localhost:5173/` or `/`) routes directly into the in-game `AppLayout` and renders `DashboardPage`. The Welcome page (Career Hub) is located at `/welcome`.

The user wants:
1. When opening the app or navigating to `localhost`, the Welcome screen must appear 100% of the time as the main landing screen.
2. The Welcome screen automatically detects the ongoing world ("world đang dở") so the user can immediately click "Tiếp tục" to resume that world.
3. The Dashboard and in-game experience automatically saves and loads the ongoing world seamlessly without loss of progress.
4. When inside the game, clicking "Dashboard" on the Sidebar navigates to the current world's overview (`/dashboard`), and only exits to Welcome when clicking "Đổi World".

---

## 2. Goals & Non-Goals

### Goals
- **Root Landing on Welcome:** Visiting `/` or `/welcome` renders `WelcomePage` (Career Hub) 100% of the time.
- **Ongoing World Continuity:**
  - `WelcomePage` loads store state (`init()`) to recognize the active / most recently played world.
  - "Tiếp tục" button is enabled with the ongoing world name and smoothly loads and navigates into `/dashboard`.
- **In-Game Routing:**
  - In-game overview is located at `/dashboard` under `AppLayout`.
  - Sidebar item "Dashboard" points to `/dashboard`.
  - Other in-game routes (`/competitions`, `/clubs`, `/players`, etc.) remain intact under `AppLayout`.
- **Auto-Save & Load:**
  - Any match simulation or roster modification in the world continues to be automatically persisted to IndexedDB.
  - When returning to the menu via "Đổi World", `exitToCareerHub()` saves the world and remembers its active status for immediate resumption.
  - Direct navigation to `/dashboard` or in-game routes automatically loads the ongoing world if not already in memory.

### Non-Goals
- Changing database schemas or simulation algorithms.
- Modifying cloud storage (remains purely client-side IndexedDB).

---

## 3. Approaches Considered & Trade-offs

1. **Approach 1: Dedicated Root Welcome (`/`) and In-Game Dashboard (`/dashboard`) (Chosen)**
   - *Architecture:* Pathless layout route for `AppLayout` hosting `/dashboard` and all in-game sub-routes. Dedicated `/` and `/welcome` routes for `WelcomePage`.
   - *Pros:* Clean, standard React Router pattern, supports bookmarking, browser Back/Forward navigation, and clean separation between main menu and in-game screens.
   - *Cons:* Requires updating Sidebar links and tests that previously expected `/` to be `DashboardPage`.

2. **Approach 2: Hard Redirect (`/` -> `/welcome`)**
   - *Pros:* Keeps `/welcome` URL.
   - *Cons:* URL bar flickers and redirects on initial visit, less clean than having `/` serve the landing view directly.

3. **Approach 3: Single-route conditional rendering on `/`**
   - *Pros:* No route change required.
   - *Cons:* Breaks URL state, back button navigation, and deep-linking.

---

## 4. Implementation Details

### 4.1 Router (`src/app/router.tsx`)
- Define `/` and `/welcome` to render `<WelcomePage />`.
- Define pathless `<AppLayout />` route containing:
  - `{ path: 'dashboard', element: <DashboardPage /> }`
  - `{ path: 'competitions', ... }`
  - `{ path: 'clubs', ... }`
  - All existing sub-routes.
  - Catch-all `{ path: '*', element: <PlaceholderPage title="Page not found" /> }`.

### 4.2 Sidebar & Layout (`src/app/layout/Sidebar.tsx`, `AppLayout.tsx`, `TopBar.tsx`)
- In `Sidebar.tsx`: Change NAV_ITEMS Dashboard link from `{ to: '/', label: 'Dashboard' }` to `{ to: '/dashboard', label: 'Dashboard', end: true }`.
- In `AppLayout.tsx`: In `EmptyState`, the "Career Hub" button links to `/`.
- In `TopBar.tsx` & `DashboardPage.tsx`: "Đổi World" action calls `exitToCareerHub()` and navigates to `/`.

### 4.3 Career Store & Storage (`src/store/careerStore.ts`)
- In `exitToCareerHub()`:
  - Save active world if present: `await saveWorld(currentWorldId, currentWorldName, career)`.
  - Maintain the active world ID in storage so it remains the ongoing world for "Tiếp tục".
  - Clear in-memory `career: null` to free memory while at the main menu.
- In `init()`:
  - Check `getActiveWorldId()`. If not set or invalid, check if `savedWorlds[0]` exists.
  - Set `currentWorldId` and `currentWorldName` so `WelcomePage` can display the ongoing world even before loading full state into memory.

### 4.4 Welcome Page (`src/features/welcome/WelcomePage.tsx`)
- On mount, invoke `init()` (or `refreshSavedWorlds()`) to ensure ongoing world information is ready.
- If an ongoing world exists (`currentWorldId` or `savedWorlds[0]`), "Tiếp tục" button is enabled with that world's name.
- When clicking "Tiếp tục":
  - If `career` is already in memory, navigate to `/dashboard`.
  - Otherwise, call `loadNamedCareer(targetWorldId)` then navigate to `/dashboard`.
- Creating a new world or loading a world from modal also navigates to `/dashboard`.

---

## 5. Verification & Test Plan
1. **Unit & Component Tests:**
   - `WelcomePage.test.tsx`: Test that Welcome renders, detects ongoing world, and "Tiếp tục" navigates to `/dashboard`.
   - `AppLayout.test.tsx`: Test that `/dashboard` renders `DashboardPage` and navigates smoothly.
   - `Sidebar.test.tsx` / `DashboardPage.test.tsx`: Test "Đổi World" and navigation.
   - `careerStore.test.ts`: Verify `exitToCareerHub` saves world and retains active world pointer.
2. **Integration & Regression:**
   - Run full test suite (`npm test -- --run`) ensuring all 75 test suites pass.
   - Run build check (`npm run build`) to ensure zero TypeScript errors or asset bundle regressions.
