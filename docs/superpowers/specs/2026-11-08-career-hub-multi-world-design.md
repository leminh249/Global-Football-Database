# Career Hub & Multi-World Save System Design

**Date**: 2026-11-08  
**Topic**: Main Menu (Career Hub), User-Named Worlds, Multi-World Storage, and World Switching

---

## 1. Intent and the Why
When users launch the application, they should be greeted with a dedicated, engaging start menu inspired by mobile football manager games (like *Football Agent*), featuring a pitch turf background, an iconic game logo, and clear entry points:
- **Game mới** (New Career): Allows naming the world and setting an optional seed.
- **Tiếp tục** (Continue): Quick resume into the most recently active world.
- **Tải trò chơi** (Load Career): Lists all saved worlds with metadata (name, seed, season, week, last saved date) to load or delete.
- **Đổi World** (Switch World): A button on the Dashboard and navigation bar to easily return to this Career Hub and switch worlds without losing progress.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Provide a dedicated, immersive Main Menu route (`/welcome` or `/menu`) accessible directly and via a "Đổi World" action from within any loaded career.
- Allow users to enter a custom **World Name** when creating a new career, falling back to a sensible default (e.g. `Thế giới mới 1`).
- Support storing and loading **multiple independent worlds** in IndexedDB, with migration that preserves any existing single career save.
- Once a world is created or loaded, smoothly route the user into `/` (Dashboard).
- Provide an intuitive "Load Career" modal / panel displaying all saved slots with date, current season, week, club count, and a delete confirmation.
- Include a prominent "Đổi World" button on the Dashboard and in the TopBar/Sidebar.

### Non-Goals
- Cloud sync or external account authentication (this is local offline storage via IndexedDB).
- Modifying the underlying match simulation engine or competition rules.

### Anti-Goals
- Breaking backward compatibility with existing single-slot saves (`'current'`).
- Losing active game progress when returning to the Main Menu (active world is automatically saved).

---

## 3. Constraints
- **Framework & Libraries**: React, TypeScript, Tailwind CSS, Lucide icons, `idb` for IndexedDB, Zustand for state management, React Router v7.
- **Visual Design**: Follow the user-provided reference image (`media_1794119038834_1bf169e0.jpg`): deep green turf styling with center pitch lines, a central branded icon/logo, bold green pill/rectangular action buttons, high contrast, clean typography.
- **Reliability & TDD**: Unit tests with Vitest for multi-world storage operations, store actions, and React components.

---

## 4. Approaches Considered

### Approach 1 (Selected): Dedicated `/welcome` Route + Multi-World IndexedDB Store
- Create a dedicated route `/welcome` rendered outside the game layout sidebar, styled like the reference start menu.
- Upgrade `src/lib/storage.ts` to maintain a `worlds` store (indexed by `worldId`) plus an `activeWorldId` pointer, while safely importing legacy `'current'` saves.
- Provide full multi-slot management: create with custom world name, resume active, load from list, delete slot.
- Add "Đổi World" button on Dashboard and TopBar.
- *Trade-off*: Requires updating `storage.ts` schema and router, but provides the cleanest architecture and matches the user's reference perfectly.

### Approach 2: Modal over Dashboard / Inline Welcome on `/`
- Render the menu only when no career is in memory, directly on route `/`.
- *Trade-off*: Difficult to return to the menu without clearing state, does not provide a clean dedicated URL, clutters the Dashboard route.

---

## 5. Architectural & Implementation Details

### 5.1 Storage Layer (`src/lib/storage.ts`)
- Schema upgrade for `GfdDB`:
  - `worlds`: Store with key `worldId: string` and value `SavedWorldRecord`.
  - `SavedWorldRecord`:
    ```ts
    export interface SavedWorldRecord {
      id: string;
      name: string;
      seed: string;
      updatedAt: string;
      seasonYear: number;
      currentWeek: number;
      clubCount: number;
      state: GameState;
    }
    ```
  - `active`: Store tracking `{ key: 'currentId', value: string }`.
  - Legacy backward compatibility: If `career` object store has a record and `worlds` is empty, migrate it into a `SavedWorldRecord` titled `Thế giới của tôi` (or `My Career`).
- Functions:
  - `listSavedWorlds(): Promise<SavedWorldSummary[]>`
  - `saveWorld(id: string, name: string, state: GameState): Promise<void>`
  - `loadWorld(id: string): Promise<GameState | null>`
  - `deleteWorld(id: string): Promise<void>`
  - `getActiveWorldId(): Promise<string | null>`
  - `setActiveWorldId(id: string | null): Promise<void>`

### 5.2 Store Layer (`src/store/careerStore.ts`)
- Add state properties:
  - `worldId: string | null`
  - `worldName: string`
  - `savedWorlds: SavedWorldSummary[]`
- Add actions:
  - `createNamedCareer(name: string, seed: string): Promise<void>`
  - `loadNamedCareer(worldId: string): Promise<void>`
  - `refreshSavedWorlds(): Promise<void>`
  - `deleteSavedCareer(worldId: string): Promise<void>`
  - `exitToCareerHub(): void`

### 5.3 UI Layer
- **`src/features/welcome/WelcomePage.tsx`**:
  - Full-screen pitch-themed container (`bg-gradient-to-b from-[#0b2818] via-[#081f13] to-[#04120a]`) with subtle center circle soccer lines.
  - Header: Logo badge icon (moneybag + soccer ball or trophy crest) and title "Global Football Database".
  - Actions:
    1. **+ Game mới**: Opens a modal/panel with:
       - Input "Tên thế giới" (World Name, placeholder e.g. "Premier League Dynasty").
       - Input "Seed" (optional, with a "Ngẫu nhiên" button).
       - "Bắt đầu sự nghiệp" (Create & Launch) button.
    2. **Tiếp tục** (Active if `activeWorld` exists): displays world name, week & season, click navigates to `/`.
    3. **Tải trò chơi**: Opens modal listing all saved worlds with quick-load and delete options, plus an "Import file" option.
- **Routing (`src/app/router.tsx`)**:
  - Add `{ path: 'welcome', element: <WelcomePage /> }`.
  - If user visits `/` and no world is loaded or stored, redirect or render the Welcome screen seamlessly.
- **Dashboard & TopBar (`DashboardPage.tsx`, `TopBar.tsx`)**:
  - Add "Đổi World" button (with `ArrowLeftRight` or `Globe` icon) that calls `exitToCareerHub()` and navigates to `/welcome`.

---

## 6. What's Left to the Builder
- Detailed styling refinements matching the exact colors, hover effects, and font sizing of the reference screen.
- Auto-saving the current world before switching to another world.
- Full test coverage for storage multi-world CRUD, store methods, and WelcomePage interactions.
