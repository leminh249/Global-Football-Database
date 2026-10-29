# Global Football Database Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local-first web app that simulates 10 real European leagues (5 top + 5 second divisions), UCL/UEL, transfers, promotion/relegation, and browsable match/player/club histories with fictional people and real club/competition branding.

**Architecture:** React + TypeScript + Vite single-page app. Static seed JSON and local logo assets; generated career state in IndexedDB; pure simulation engine in `src/sim` running in a Web Worker; Zustand store and React Router pages. No backend.

**Tech Stack:** React 19, TypeScript 5, Vite 7, Tailwind CSS 4, React Router 7, Zustand 5, Zod 4, idb 8, Vitest 3, React Testing Library, fake-indexeddb, Lucide React, Inter variable font.

**Spec:** `docs/superpowers/specs/2026-10-29-global-football-database-design.md`

## Global Constraints

- UI text is English. The app is dark-theme only in phase 1. No emoji flags.
- Men's football only. All players, coaches, assistants, and referees are fictional. Clubs, competitions, and logos are real where available; missing logo → name/initials fallback, never a fabricated logo.
- 10 domestic competitions: Premier League (20), Championship (24), La Liga (20), LaLiga Hypermotion (22), Serie A (20), Serie B (20), Bundesliga (18), 2. Bundesliga (18), Ligue 1 (18), Ligue 2 (18). 198 clubs total.
- 26 players per club (3 GK, 8 DEF, 8 MID, 7 FWD), 5,148 players total. 2 staff per club (396). 60 referees.
- 34-week season. 20-team leagues use 4 midweek rounds; Championship 12; LaLiga Hypermotion 8; Serie B 4; 18-team leagues 0. Weekend rounds Saturday; midweek rounds Wednesday; UCL/UEL Tuesday–Thursday. At least 2 days rest between a club's matches, never two matches on one date.
- Transfer windows: after week 17 for weeks 18–21 (4 weeks); after week 34 for 8 off-season weeks. AI-only transfers.
- Match detail is a timeline only: lineups, 7 bench, goals, cards, injuries, substitutions, stats, coach, referee. No 2D/3D.
- 3 clubs relegated from each top league; 3 promoted from each second division (top 2 automatic + play-off winner from 3rd–6th). Tier 2 is the lowest simulated tier; no relegation from tier 2.
- Knockout ties: no away goals; aggregate level → 30-minute extra time → penalty shootout. Single final also extra time/penalties.
- Data: 2025/26 real club lists. UCL/UEL 36 teams each drawn from the 5 top leagues; no guest clubs. A club enters only one UEFA competition.
- Persistence: IndexedDB + JSON export/import. Every export has `schemaVersion`, `appVersion`, `exportedAt`, `seed`, `career`. Invalid imports never overwrite the current career.
- Deterministic simulation: same seed + same state = same results.
- Targets: advance one week < 3s; full 34-week season < 90s; import/export < 8s for 15–30 MB.
- All code and UI labels in English; comments may be English. Tests use Vitest.

## Review Focus

1. **Schedule congestion:** a club must never play twice on one date or with fewer than two rest days across 10 leagues + UCL/UEL; midweek rounds must not collide with European fixtures for the same club.
2. **Import corruption:** malformed, foreign, truncated, or referentially broken JSON must be rejected with a readable error and must leave the current IndexedDB career untouched.
3. **Generation invariants:** every club must have exactly 26 players with position quotas, foreign-player ratios by tier, 5–8% naturalized players overall, display names ≤20 characters, and valid flagcdn codes.
4. **Match edge cases:** red cards, injuries after substitutions are exhausted, goalkeeper injuries, and knockout draws must still produce a valid 11/7 match record and a winner.
5. **Transfer/off-season invariants:** budgets never negative, squad size 22–26, a player/staff member never at two clubs, free agents handled, 3-up/3-down keeps league sizes, and no tier-3 relegation.

---

### Task 1: Scaffold the app and test harness

**Files:**
- Create: `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `eslint.config.js`, `.gitignore`
- Create: `src/main.tsx`, `src/App.tsx`, `src/App.test.tsx`, `src/styles/index.css`, `src/test/setup.ts`, `src/vite-env.d.ts`
- Modify: none

**Interfaces:**
- Consumes: nothing.
- Produces: `npm run dev`, `npm run build`, `npm run test`, `npm run typecheck`; `src/App` default export; global test setup with `@testing-library/jest-dom`.

- [ ] **Step 1: Initialize git and scaffold Vite into a temp folder**

```powershell
git init
npm create vite@latest .gfd-temp -- --template react-ts
Get-ChildItem -Path .gfd-temp -Force | Move-Item -Destination .
Remove-Item .gfd-temp -Recurse -Force
npm install
```

- [ ] **Step 2: Install runtime and test dependencies**

```powershell
npm install react-router-dom zustand zod idb lucide-react @fontsource-variable/inter
npm install -D tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event fake-indexeddb
```

- [ ] **Step 3: Configure scripts, Vite, Tailwind, and Vitest**

`package.json` scripts must include:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "eslint .",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc -b --noEmit"
  }
}
```

`vite.config.ts`:

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
  },
});
```

`src/styles/index.css`:

```css
@import "tailwindcss";

@theme {
  --font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif;
}

:root {
  color-scheme: dark;
  --bg: #08110d;
  --surface: #0f1b16;
  --surface-2: #14241d;
  --border: #26382f;
  --text: #f4f7f5;
  --muted: #9fb2a7;
  --accent: #34d399;
  --accent-strong: #10b981;
  --warning: #f59e0b;
  --danger: #ef4444;
  --info: #38bdf8;
}

html, body, #root { min-height: 100%; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
}
```

`src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
```

`src/main.tsx` imports `@fontsource-variable/inter`, `./styles/index.css`, and renders `<App />` inside StrictMode.

- [ ] **Step 4: Write the smoke test**

`src/App.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('renders the product name', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /global football database/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `npm run test -- src/App.test.tsx`
Expected: FAIL because `App` does not yet render the heading.

- [ ] **Step 6: Implement the minimal App and verify**

`src/App.tsx`:

```tsx
export default function App() {
  return <main style={{ padding: 24 }}><h1>Global Football Database</h1></main>;
}
```

Run: `npm run test -- src/App.test.tsx`
Expected: PASS.

Run: `npm run build`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add .
git commit -m "chore: scaffold Vite React TypeScript app"
```

---

### Task 2: Domain types, formatting, and test fixtures

**Files:**
- Create: `src/domain/types.ts`, `src/domain/constants.ts`, `src/domain/format.ts`, `src/domain/format.test.ts`, `src/test/fixtures.ts`
- Test: `src/domain/format.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: all core entity types; `formatMoney`, `formatDate`, `formatRating`, `getAge`, `getInitials`, `makeId`, `cn`; test factories `makeCountry`, `makeCompetition`, `makeClub`, `makePlayer`, `makeStaff`, `makeReferee`, `makeStanding`, `makeFixture`, `makeSeason`, `makeGameState`.

- [ ] **Step 1: Write the failing format tests**

`src/domain/format.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { cn, formatDate, formatMoney, formatRating, getAge, getInitials, makeId } from './format';

describe('format', () => {
  it('formats money compactly in euros', () => {
    expect(formatMoney(42_000_000)).toBe('€42.0m');
    expect(formatMoney(90_000)).toBe('€90k');
    expect(formatMoney(0)).toBe('€0');
  });

  it('formats dates and ages in English', () => {
    expect(formatDate('2026-08-15')).toBe('15 Aug 2026');
    expect(getAge('2001-04-18', '2026-10-29')).toBe(25);
  });

  it('formats ratings and initials', () => {
    expect(formatRating(7.44)).toBe('7.4');
    expect(getInitials('Paris Saint-Germain')).toBe('PSG');
    expect(getInitials('Arsenal')).toBe('ARS');
  });

  it('builds stable slugs and joins classes', () => {
    expect(makeId('club', 'Premier League', 'Arsenal')).toBe('club:premier-league-arsenal');
    expect(cn('a', false, 'b', undefined)).toBe('a b');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/domain/format.test.ts`
Expected: FAIL with "Cannot find module './format'".

- [ ] **Step 3: Implement the types and constants**

Create `src/domain/types.ts` with these exact types (add fields only if a later task needs them; keep names stable):

```ts
export type CountryId = string;
export type CompetitionId = string;
export type ClubId = string;
export type PlayerId = string;
export type StaffId = string;
export type RefereeId = string;
export type SeasonId = string;
export type FixtureId = string;
export type MatchId = string;
export type TransferId = string;

export type Confederation = 'UEFA' | 'CONMEBOL' | 'CONCACAF' | 'CAF' | 'AFC' | 'OFC';
export type Position = 'GK' | 'CB' | 'LB' | 'RB' | 'DM' | 'CM' | 'AM' | 'LW' | 'RW' | 'ST';
export type Formation = '4-3-3' | '4-2-3-1' | '4-4-2' | '3-5-2' | '5-3-2' | '4-1-4-1';
export type Foot = 'left' | 'right' | 'both';
export type CompetitionType = 'league' | 'continental';
export type CompetitionTier = 1 | 2;
export type CompetitionFormat = 'double_round_robin' | 'continental_league_phase';
export type SeasonPhase = 'regular' | 'offseason';
export type FixtureStatus = 'scheduled' | 'completed';
export type FixtureStage = 'league_phase' | 'playoff' | 'round_of_16' | 'quarter_final' | 'semi_final' | 'final';
export type ContinentalStage = FixtureStage | 'complete';
export type TransferType = 'player' | 'staff';
export type TransferWindow = 'midseason' | 'offseason';
export type FormResult = 'W' | 'D' | 'L';
export type MatchEventType =
  | 'goal' | 'own_goal' | 'penalty_goal' | 'penalty_miss'
  | 'yellow_card' | 'second_yellow' | 'red_card'
  | 'injury' | 'substitution' | 'note'
  | 'half_time' | 'full_time' | 'extra_time_start' | 'extra_time_end'
  | 'penalty_shootout_goal' | 'penalty_shootout_miss' | 'penalty_shootout_end';

export interface Country {
  id: CountryId;
  name: string;
  code: string;
  flagCode: string;
  confederation: Confederation;
  strength: 1 | 2 | 3 | 4 | 5;
}

export interface NamePool {
  countryId: CountryId;
  firstNames: string[];
  lastNames: string[];
  longNamePatterns?: string[];
}

export interface Competition {
  id: CompetitionId;
  name: string;
  shortName: string;
  type: CompetitionType;
  countryId: CountryId | null;
  tier: CompetitionTier | null;
  logo: string | null;
  teamCount: number;
  format: CompetitionFormat;
}

export interface Club {
  id: ClubId;
  name: string;
  shortName: string;
  countryId: CountryId;
  city: string;
  stadium: string;
  capacity: number;
  founded: number;
  colors: { primary: string; secondary: string };
  logo: string | null;
  reputation: number;
  transferBudget: number;
  wageBudget: number;
  competitionId: CompetitionId;
  tier: CompetitionTier;
  promotionHistory: PromotionRecord[];
}

export interface PromotionRecord {
  seasonId: SeasonId;
  fromCompetitionId: CompetitionId;
  toCompetitionId: CompetitionId;
  type: 'promoted' | 'relegated';
}

export interface PlayerAttributes {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  goalkeeping: number;
  potential: number;
}

export interface Injury {
  type: string;
  weeksOut: number;
  occurredWeek: number;
}

export interface PlayerSeasonStats {
  appearances: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  minutes: number;
  ratingSum: number;
}

export interface PlayerClubHistory {
  seasonId: SeasonId;
  clubId: ClubId;
  appearances: number;
  goals: number;
  assists: number;
}

export interface PlayerTransferHistory {
  transferId: TransferId;
  seasonId: SeasonId;
  fromClubId: ClubId | null;
  toClubId: ClubId | null;
  fee: number;
}

export interface Player {
  id: PlayerId;
  clubId: ClubId | null;
  retired: boolean;
  firstName: string;
  lastName: string;
  displayName: string;
  fullName: string;
  birthDate: string;
  nationalityId: CountryId;
  secondNationalityId?: CountryId;
  birthCountryId: CountryId;
  naturalized: boolean;
  position: Position;
  secondaryPositions: Position[];
  foot: Foot;
  heightCm: number;
  weightKg: number;
  attributes: PlayerAttributes;
  value: number;
  salary: number;
  contractUntilSeason: number;
  form: number;
  morale: number;
  fitness: number;
  injuryProneness: number;
  discipline: number;
  injury: Injury | null;
  injuryHistory: Injury[];
  suspensionMatches: number;
  seasonStats: PlayerSeasonStats;
  clubHistory: PlayerClubHistory[];
  transferHistory: PlayerTransferHistory[];
}

export interface StaffAttributes {
  tactics: number;
  motivation: number;
  youth: number;
  negotiation: number;
}

export interface StaffClubHistory {
  seasonId: SeasonId;
  clubId: ClubId;
  role: 'head_coach' | 'assistant';
}

export interface Staff {
  id: StaffId;
  clubId: ClubId | null;
  retired: boolean;
  role: 'head_coach' | 'assistant';
  firstName: string;
  lastName: string;
  displayName: string;
  fullName: string;
  birthDate: string;
  nationalityId: CountryId;
  attributes: StaffAttributes;
  preferredFormation: Formation;
  style: 'attacking' | 'balanced' | 'defensive';
  salary: number;
  contractUntilSeason: number;
  clubHistory: StaffClubHistory[];
}

export interface Referee {
  id: RefereeId;
  firstName: string;
  lastName: string;
  displayName: string;
  fullName: string;
  birthDate: string;
  nationalityId: CountryId;
  strictness: number;
  consistency: number;
  matches: number;
  yellowCards: number;
  redCards: number;
  penalties: number;
}

export interface Standing {
  competitionId: CompetitionId;
  clubId: ClubId;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: FormResult[];
}

export interface Fixture {
  id: FixtureId;
  seasonId: SeasonId;
  competitionId: CompetitionId;
  week: number;
  round: number;
  date: string;
  homeClubId: ClubId;
  awayClubId: ClubId;
  status: FixtureStatus;
  homeScore: number | null;
  awayScore: number | null;
  matchId: MatchId | null;
  stage: FixtureStage | null;
  leg: 1 | 2 | null;
}

export interface Lineup {
  formation: Formation;
  starters: PlayerId[];
  bench: PlayerId[];
  captainId: PlayerId;
}

export interface MatchStats {
  possession: number;
  shots: number;
  shotsOnTarget: number;
  corners: number;
  fouls: number;
  offsides: number;
  yellowCards: number;
  redCards: number;
  xg: number;
}

export interface MatchEvent {
  id: string;
  minute: number;
  type: MatchEventType;
  clubId?: ClubId;
  playerId?: PlayerId;
  relatedPlayerId?: PlayerId;
  detail?: string;
  scoreAfter?: { home: number; away: number };
  shootoutKick?: number;
}

export interface Match {
  id: MatchId;
  fixtureId: FixtureId;
  competitionId: CompetitionId;
  week: number;
  date: string;
  homeClubId: ClubId;
  awayClubId: ClubId;
  homeScore: number;
  awayScore: number;
  homePenaltyScore: number | null;
  awayPenaltyScore: number | null;
  duration: 90 | 120;
  status: 'completed';
  homeLineup: Lineup;
  awayLineup: Lineup;
  homeCoachId: StaffId;
  awayCoachId: StaffId;
  refereeId: RefereeId;
  events: MatchEvent[];
  stats: { home: MatchStats; away: MatchStats };
  playerRatings: Record<PlayerId, number>;
}

export interface Transfer {
  id: TransferId;
  seasonId: SeasonId;
  type: TransferType;
  window: TransferWindow;
  week: number;
  playerId?: PlayerId;
  staffId?: StaffId;
  fromClubId: ClubId | null;
  toClubId: ClubId | null;
  fee: number;
  salary: number;
}

export interface Season {
  id: SeasonId;
  year: number;
  currentWeek: number;
  phase: SeasonPhase;
  offseasonWeek: number;
  competitionClubs: Record<CompetitionId, ClubId[]>;
  continentalStages: Record<CompetitionId, ContinentalStage>;
  fixtures: Fixture[];
  standings: Record<CompetitionId, Standing[]>;
  matches: Record<MatchId, Match>;
  transfers: Transfer[];
  freeAgentPlayerIds: PlayerId[];
  freeAgentStaffIds: StaffId[];
}

export interface GameState {
  schemaVersion: 1;
  seed: string;
  createdAt: string;
  updatedAt: string;
  countries: Record<CountryId, Country>;
  competitions: Record<CompetitionId, Competition>;
  clubs: Record<ClubId, Club>;
  players: Record<PlayerId, Player>;
  staff: Record<StaffId, Staff>;
  referees: Record<RefereeId, Referee>;
  seasons: Season[];
  currentSeasonId: SeasonId;
}

export interface TeamStrength {
  attack: number;
  midfield: number;
  defense: number;
  overall: number;
}
```

`src/domain/constants.ts` must export:

```ts
import type { CountryId, Formation, Position } from './types';

export const SQUAD_SIZE = 26;
export const STARTING_XI = 11;
export const BENCH_SIZE = 7;
export const MAX_SUBSTITUTIONS = 5;
export const SEASON_WEEKS = 34;
export const MIDSEASON_WINDOW_WEEKS = [18, 19, 20, 21] as const;
export const OFFSEASON_WEEKS = 8;
export const PROMOTION_RELEGATION_COUNT = 3;
export const CONTINENTAL_TEAM_COUNT = 36;
export const CONTINENTAL_MATCHES = 8;

export const SQUAD_POSITION_QUOTA: Record<'GK' | 'DEF' | 'MID' | 'FWD', number> = {
  GK: 3, DEF: 8, MID: 8, FWD: 7,
};

export const POSITION_GROUP: Record<Position, 'GK' | 'DEF' | 'MID' | 'FWD'> = {
  GK: 'GK',
  CB: 'DEF', LB: 'DEF', RB: 'DEF',
  DM: 'MID', CM: 'MID', AM: 'MID',
  LW: 'FWD', RW: 'FWD', ST: 'FWD',
};

export const FORMATION_SLOTS: Record<Formation, Position[]> = {
  '4-3-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'ST', 'RW'],
  '4-2-3-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'DM', 'LW', 'AM', 'RW', 'ST'],
  '4-4-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST', 'ST'],
  '3-5-2': ['GK', 'CB', 'CB', 'CB', 'LW', 'CM', 'CM', 'CM', 'RW', 'ST', 'ST'],
  '5-3-2': ['GK', 'LB', 'CB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'ST', 'ST'],
  '4-1-4-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'LW', 'CM', 'CM', 'RW', 'ST'],
};

export const FOOTBALL_POWERS: CountryId[] = [
  'country:fra', 'country:esp', 'country:ita', 'country:ger', 'country:eng',
  'country:por', 'country:ned', 'country:bel', 'country:cro', 'country:nor',
  'country:den', 'country:swe', 'country:bra', 'country:arg', 'country:uru',
  'country:col', 'country:chi', 'country:mex', 'country:usa', 'country:jpn',
  'country:kor', 'country:sen', 'country:civ', 'country:mar', 'country:nga',
  'country:gha', 'country:cmr', 'country:egy', 'country:alg', 'country:sui',
];
```

Note: wide midfield slots use `LW`/`RW` so `Position` stays small. Every formation array has exactly 11 entries, one `GK`, and no duplicate slot labels beyond the allowed pairs (CB, CM, DM, ST).

- [ ] **Step 4: Implement formatting utilities**

`src/domain/format.ts`:

```ts
export function formatMoney(value: number): string
export function formatDate(iso: string): string
export function formatRating(value: number): string
export function getAge(birthDate: string, onDate: string): number
export function getInitials(name: string): string
export function makeId(prefix: string, ...parts: string[]): string
export function cn(...values: Array<string | false | null | undefined>): string
```

Rules:
- `formatMoney(0) === '€0'`; values ≥ 1,000,000 use one decimal and `m`; ≥ 1,000 use whole `k`; otherwise euros.
- `formatDate` uses `en-GB` with `day: '2-digit', month: 'short', year: 'numeric'`.
- `formatRating` uses one decimal.
- `getAge` counts completed years between ISO dates.
- `getInitials` returns up to 3 uppercase letters: split on spaces/hyphens; one word → first 3 letters; multiple words → first letter of first 3 words.
- `makeId` lowercases, strips accents, replaces non-alphanumeric runs with `-`, trims hyphens, prefixes with `prefix:`.
- `cn` joins truthy strings with a space.

- [ ] **Step 5: Add test factories**

`src/test/fixtures.ts` must export factories with `Partial<T>` overrides:

```ts
export function makeCountry(overrides?: Partial<Country>): Country;
export function makeCompetition(overrides?: Partial<Competition>): Competition;
export function makeClub(overrides?: Partial<Club>): Club;
export function makePlayer(overrides?: Partial<Player>): Player;
export function makeStaff(overrides?: Partial<Staff>): Staff;
export function makeReferee(overrides?: Partial<Referee>): Referee;
export function makeStanding(overrides?: Partial<Standing>): Standing;
export function makeFixture(overrides?: Partial<Fixture>): Fixture;
export function makeMatch(overrides?: Partial<Match>): Match;
export function makeSeason(overrides?: Partial<Season>): Season;
export function makeGameState(overrides?: Partial<GameState>): GameState;
```

Defaults must satisfy the types, use IDs with the correct prefixes, set `retired: false`, and use `country:eng`, `competition:eng-premier-league`, `club:eng-arsenal`, `player:eng-001`, `staff:eng-001`, `referee:eng-001`, `season:2025-26`. `makeGameState` defaults each entity map to one entry keyed by that default entity's ID and `seasons` to `[makeSeason()]`; an override replaces the whole value, so `makeGameState({ seed: 'x' })` still has one club, one player, one competition, one staff member, one referee, and one season.

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run test -- src/domain/format.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/domain src/test/fixtures.ts
git commit -m "feat: add domain model and formatting utilities"
```

---

### Task 3: Country and name-pool seed data

**Files:**
- Create: `src/data/seed/countries.json`, `src/data/seed/name-pools.json`, `src/data/seedData.ts`, `src/data/countries.test.ts`
- Test: `src/data/countries.test.ts`

**Interfaces:**
- Consumes: `Country`, `NamePool`, `CountryId` from Task 2.
- Produces: `loadCountries(): Country[]`, `loadNamePools(): Record<CountryId, NamePool>`.

- [ ] **Step 1: Write the failing data tests**

```ts
import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from './seedData';

describe('country seed data', () => {
  it('has all 211 countries with unique ids and flag codes', () => {
    const countries = loadCountries();
    expect(countries).toHaveLength(211);
    expect(new Set(countries.map((c) => c.id)).size).toBe(211);
    expect(new Set(countries.map((c) => c.flagCode)).size).toBeGreaterThan(200);
    expect(countries.find((c) => c.flagCode === 'gb-eng')).toBeTruthy();
    expect(countries.every((c) => c.code.length === 2 || c.code.includes('-'))).toBe(true);
  });

  it('has name pools for the strong football nations', () => {
    const pools = loadNamePools();
    expect(Object.keys(pools).length).toBeGreaterThanOrEqual(30);
    for (const pool of Object.values(pools)) {
      expect(pool.firstNames.length).toBeGreaterThanOrEqual(20);
      expect(pool.lastNames.length).toBeGreaterThanOrEqual(20);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/data/countries.test.ts`
Expected: FAIL because `seedData` does not exist.

- [ ] **Step 3: Create the country data**

Create `src/data/seed/countries.json` as an array of 211 `Country` objects. Use ISO 3166-1 alpha-2 codes where possible; use `gb-eng`, `gb-sct`, `gb-wls`, `gb-nir` for the UK home nations and set `flagCode` to those values. Use English country names. Assign confederations and a football strength 1–5; the 30 nations in `FOOTBALL_POWERS` must be included and have strength ≥ 4.

- [ ] **Step 4: Create the name pools**

Create `src/data/seed/name-pools.json` as an array of `NamePool` objects for the 30 `FOOTBALL_POWERS` countries. Each pool has at least 20 first names and 20 last names; include accented characters where natural. Do not deliberately use the names of famous real players.

- [ ] **Step 5: Implement the loaders**

`src/data/seedData.ts`:

```ts
import countriesJson from './seed/countries.json';
import namePoolsJson from './seed/name-pools.json';
import type { Country, CountryId, NamePool } from '../domain/types';

export function loadCountries(): Country[] {
  return countriesJson as Country[];
}

export function loadNamePools(): Record<CountryId, NamePool> {
  return Object.fromEntries((namePoolsJson as NamePool[]).map((pool) => [pool.countryId, pool]));
}
```

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run test -- src/data/countries.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/data
git commit -m "feat: add country and name-pool seed data"
```

---

### Task 4: Competition and top-division club seed data with assets

**Files:**
- Create: `src/data/seed/competitions.json`, `src/data/seed/clubs/eng-premier-league.json`, `esp-la-liga.json`, `ita-serie-a.json`, `ger-bundesliga.json`, `fra-ligue-1.json`
- Create: `public/assets/competitions/`, `public/assets/clubs/`, `src/data/assets-manifest.json`
- Modify: `src/data/seedData.ts`, `src/lib/assets.ts` (create), `src/lib/assets.test.ts`
- Test: `src/data/clubs.test.ts`, `src/lib/assets.test.ts`

**Interfaces:**
- Consumes: `Competition`, `Club` from Task 2; country IDs from Task 3.
- Produces: `loadCompetitions(): Competition[]`, `loadClubs(): Club[]`, `getFlagUrl(flagCode: string, width?: 20 | 40 | 80 | 160): string`, `getClubLogoSrc(club: Pick<Club, 'logo'>): string | null`, `getCompetitionLogoSrc(competition: Pick<Competition, 'logo'>): string | null`.

- [ ] **Step 1: Write the failing asset and data tests**

`src/lib/assets.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { getClubLogoSrc, getCompetitionLogoSrc, getFlagUrl } from './assets';

describe('asset URLs', () => {
  it('builds flagcdn URLs', () => {
    expect(getFlagUrl('gb-eng')).toBe('https://flagcdn.com/w80/gb-eng.png');
    expect(getFlagUrl('bra', 40)).toBe('https://flagcdn.com/w40/bra.png');
  });

  it('returns local logos or null', () => {
    expect(getClubLogoSrc({ logo: '/assets/clubs/eng-arsenal.png' })).toBe('/assets/clubs/eng-arsenal.png');
    expect(getClubLogoSrc({ logo: null })).toBeNull();
    expect(getCompetitionLogoSrc({ logo: null })).toBeNull();
  });
});
```

`src/data/clubs.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from './seedData';

describe('top-division seed data', () => {
  it('has 12 competitions and 96 top-division clubs', () => {
    expect(loadCompetitions()).toHaveLength(12);
    const clubs = loadClubs();
    expect(clubs).toHaveLength(96);
    expect(new Set(clubs.map((c) => c.id)).size).toBe(96);
    expect(clubs.every((c) => c.tier === 1)).toBe(true);
  });

  it('matches the required league sizes', () => {
    const clubs = loadClubs();
    const count = (id: string) => clubs.filter((c) => c.competitionId === id).length;
    expect(count('competition:eng-premier-league')).toBe(20);
    expect(count('competition:esp-la-liga')).toBe(20);
    expect(count('competition:ita-serie-a')).toBe(20);
    expect(count('competition:ger-bundesliga')).toBe(18);
    expect(count('competition:fra-ligue-1')).toBe(18);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -- src/data/clubs.test.ts src/lib/assets.test.ts`
Expected: FAIL because the data and helpers do not exist.

- [ ] **Step 3: Create the 12 competitions**

`src/data/seed/competitions.json` must contain the 10 domestic competitions and 2 continental competitions:

- `competition:eng-premier-league` (Premier League, 20, tier 1)
- `competition:eng-championship` (Championship, 24, tier 2)
- `competition:esp-la-liga` (La Liga, 20, tier 1)
- `competition:esp-laliga-hypermotion` (LaLiga Hypermotion, 22, tier 2)
- `competition:ita-serie-a` (Serie A, 20, tier 1)
- `competition:ita-serie-b` (Serie B, 20, tier 2)
- `competition:ger-bundesliga` (Bundesliga, 18, tier 1)
- `competition:ger-2-bundesliga` (2. Bundesliga, 18, tier 2)
- `competition:fra-ligue-1` (Ligue 1, 18, tier 1)
- `competition:fra-ligue-2` (Ligue 2, 18, tier 2)
- `competition:uefa-champions-league` (UEFA Champions League, 36, continental)
- `competition:uefa-europa-league` (UEFA Europa League, 36, continental)

Set `logo` to a local path or `null`; `countryId` is `null` for UEFA competitions. Set `format` to `double_round_robin` for domestic and `continental_league_phase` for UEFA.

- [ ] **Step 4: Create the 96 top-division clubs**

Use the 2025/26 top-division club lists. For each club, fill `id`, `name`, `shortName`, `countryId`, `city`, `stadium`, `capacity`, `founded`, `colors`, `logo` (local path or null), `reputation` (40–99), `transferBudget`, `wageBudget`, `competitionId`, `tier: 1`, `promotionHistory: []`.

IDs use `club:<country>-<slug>`, e.g. `club:eng-arsenal`, `club:esp-real-madrid`, `club:ita-inter`, `club:ger-bayern-munich`, `club:fra-paris-saint-germain`.

Download club crests from Wikipedia/Wikimedia or official club sources into `public/assets/clubs/`. Store the source URL in `src/data/assets-manifest.json`. If an image cannot be downloaded, set `logo` to `null`; do not invent a crest.

- [ ] **Step 5: Add league logos**

Download the 5 top-league logos and the 2 UEFA competition logos into `public/assets/competitions/`; set the corresponding `logo` paths. Add source URLs to `src/data/assets-manifest.json`. If a logo is unavailable, use `null`.

- [ ] **Step 6: Implement `src/lib/assets.ts`**

```ts
import type { Club, Competition } from '../domain/types';

export function getFlagUrl(flagCode: string, width: 20 | 40 | 80 | 160 = 80): string {
  return `https://flagcdn.com/w${width}/${flagCode}.png`;
}

export function getClubLogoSrc(club: Pick<Club, 'logo'>): string | null {
  return club.logo;
}

export function getCompetitionLogoSrc(competition: Pick<Competition, 'logo'>): string | null {
  return competition.logo;
}
```

Modify `loadCompetitions` and `loadClubs` in `src/data/seedData.ts` to import the JSON files and return them. `loadClubs` must include every `src/data/seed/clubs/*.json` file that exists; for Task 4, only the five top-division files exist.

- [ ] **Step 7: Run tests and typecheck**

Run: `npm run test -- src/data/clubs.test.ts src/lib/assets.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add src/data public/assets src/lib/assets.ts src/lib/assets.test.ts
git commit -m "feat: add competition and top-division club data"
```

---

### Task 5: Second-division club seed data with assets

**Files:**
- Create: `src/data/seed/clubs/eng-championship.json`, `esp-laliga-hypermotion.json`, `ita-serie-b.json`, `ger-2-bundesliga.json`, `fra-ligue-2.json`
- Modify: `src/data/clubs.test.ts`, `src/data/assets-manifest.json`, `public/assets/clubs/`
- Test: `src/data/clubs.test.ts`

**Interfaces:**
- Consumes: `Club` from Task 2; `loadClubs` from Task 4.
- Produces: `loadClubs()` returns 198 clubs total.

- [ ] **Step 1: Extend the failing data test**

Update `src/data/clubs.test.ts` to expect 198 clubs and these second-division counts:

```ts
expect(clubs).toHaveLength(198);
const count = (id: string) => clubs.filter((c) => c.competitionId === id).length;
expect(count('competition:eng-championship')).toBe(24);
expect(count('competition:esp-laliga-hypermotion')).toBe(22);
expect(count('competition:ita-serie-b')).toBe(20);
expect(count('competition:ger-2-bundesliga')).toBe(18);
expect(count('competition:fra-ligue-2')).toBe(18);
expect(clubs.filter((c) => c.tier === 2)).toHaveLength(102);
```

Run: `npm run test -- src/data/clubs.test.ts`
Expected: FAIL with 96 clubs.

- [ ] **Step 2: Create the 102 second-division clubs**

Use the 2025/26 second-division lists for the five countries. Fill the same fields as Task 4. Set `tier: 2`, the correct `competitionId`, and `promotionHistory: []`. Download crests where available into `public/assets/clubs/`; otherwise `logo: null`. Add source URLs to `src/data/assets-manifest.json`.

- [ ] **Step 3: Add second-division league logos**

Download the 5 league logos into `public/assets/competitions/` and set the `logo` paths, or `null` if unavailable.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run test -- src/data/clubs.test.ts`
Expected: PASS with 198 clubs.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/data public/assets
git commit -m "feat: add second-division club data"
```

---

### Task 6: Deterministic RNG and name generation

**Files:**
- Create: `src/sim/rng.ts`, `src/sim/rng.test.ts`, `src/sim/generation/names.ts`, `src/sim/generation/names.test.ts`
- Test: `src/sim/rng.test.ts`, `src/sim/generation/names.test.ts`

**Interfaces:**
- Consumes: `Country`, `NamePool` from Task 2; seed data from Tasks 3–5.
- Produces: `createRng(seed: string): Rng`; `generatePersonName(country, pool, rng, options?): GeneratedName`.

- [ ] **Step 1: Write the failing RNG tests**

```ts
import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

describe('createRng', () => {
  it('is deterministic for the same seed', () => {
    const a = createRng('test-seed');
    const b = createRng('test-seed');
    expect(Array.from({ length: 10 }, () => a.next())).toEqual(Array.from({ length: 10 }, () => b.next()));
  });

  it('supports integers, chances, picks, and weighted picks', () => {
    const rng = createRng('test-seed');
    for (let i = 0; i < 100; i += 1) {
      const n = rng.int(1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(['a', 'b']).toContain(rng.pick(['a', 'b']));
    expect(['a', 'b']).toContain(rng.weighted([{ value: 'a', weight: 1 }, { value: 'b', weight: 1 }]));
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/sim/rng.test.ts`
Expected: FAIL because `rng.ts` does not exist.

- [ ] **Step 3: Implement `src/sim/rng.ts`**

Use a seeded hash (xmur3) plus mulberry32. Export:

```ts
export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  weighted<T>(items: readonly { value: T; weight: number }[]): T;
}

export function createRng(seed: string): Rng;
```

Rules: `next()` returns [0,1); `int` is inclusive; `chance(0)` false, `chance(1)` true; `pick` throws on an empty array; `weighted` ignores non-positive weights and throws if total is zero.

- [ ] **Step 4: Write the failing name tests**

```ts
import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generatePersonName } from './names';

describe('generatePersonName', () => {
  it('produces a short display name and a full name', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:fra')!;
    const name = generatePersonName(country, pools[country.id], createRng('name-seed'));
    expect(name.fullName.length).toBeGreaterThan(0);
    expect(name.displayName.length).toBeLessThanOrEqual(20);
    expect(name.firstName.length).toBeGreaterThan(0);
    expect(name.lastName.length).toBeGreaterThan(0);
  });

  it('can produce a long naturalized full name while keeping the display name short', () => {
    const countries = loadCountries();
    const pools = loadNamePools();
    const country = countries.find((c) => c.id === 'country:bra')!;
    const name = generatePersonName(country, pools[country.id], createRng('naturalized-seed'), { naturalized: true });
    expect(name.fullName.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(name.displayName.length).toBeLessThanOrEqual(20);
  });
});
```

- [ ] **Step 5: Run the name test to verify it fails**

Run: `npm run test -- src/sim/generation/names.test.ts`
Expected: FAIL because `names.ts` does not exist.

- [ ] **Step 6: Implement `src/sim/generation/names.ts`**

```ts
export interface GeneratedName {
  firstName: string;
  lastName: string;
  fullName: string;
  displayName: string;
}

export function generatePersonName(
  country: Country,
  pool: NamePool,
  rng: Rng,
  options?: { naturalized?: boolean },
): GeneratedName;
```

Rules: pick one first name and one last name; for naturalized players use a second surname from the pool so `fullName` is longer; `displayName` is first initial + last name (or last name alone if too long), max 20 characters. Preserve accents.

- [ ] **Step 7: Run tests and typecheck**

Run: `npm run test -- src/sim/rng.test.ts src/sim/generation/names.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add src/sim/rng.ts src/sim/rng.test.ts src/sim/generation/names.ts src/sim/generation/names.test.ts
git commit -m "feat: add deterministic RNG and name generation"
```

---

### Task 7: Player generation

**Files:**
- Create: `src/sim/generation/players.ts`, `src/sim/generation/players.test.ts`
- Test: `src/sim/generation/players.test.ts`

**Interfaces:**
- Consumes: `Club`, `Player`, `Country`, `NamePool`; `createRng`; `generatePersonName`; `FOOTBALL_POWERS`, `SQUAD_SIZE`, `SQUAD_POSITION_QUOTA`, `POSITION_GROUP`; data loaders.
- Produces: `generateSquad(input: PlayerGenerationInput): Player[]`, `generateYouthPlayer(input: PlayerGenerationInput): Player`.

- [ ] **Step 1: Write the failing player generation tests**

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { FOOTBALL_POWERS } from '../../domain/constants';
import { createRng } from '../rng';
import { generateSquad, generateYouthPlayer } from './players';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
const clubs = loadClubs();

describe('generateSquad', () => {
  it('creates exactly 26 players with the required position quotas', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('squad-seed'), seasonYear: 2025 });
    expect(squad).toHaveLength(26);
    const groups = squad.reduce<Record<string, number>>((acc, p) => {
      const group = p.position === 'GK' ? 'GK' : ['CB', 'LB', 'RB'].includes(p.position) ? 'DEF' : ['DM', 'CM', 'AM'].includes(p.position) ? 'MID' : 'FWD';
      acc[group] = (acc[group] ?? 0) + 1;
      return acc;
    }, {});
    expect(groups).toEqual({ GK: 3, DEF: 8, MID: 8, FWD: 7 });
  });

  it('keeps display names short and uses strong-nation foreigners', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('squad-seed'), seasonYear: 2025 });
    expect(squad.every((p) => p.displayName.length <= 20)).toBe(true);
    const foreigners = squad.filter((p) => p.nationalityId !== club.countryId);
    expect(foreigners.length / squad.length).toBeGreaterThanOrEqual(0.3);
    expect(foreigners.length / squad.length).toBeLessThanOrEqual(0.5);
    expect(foreigners.every((p) => FOOTBALL_POWERS.includes(p.nationalityId))).toBe(true);
  });

  it('generates naturalized players with two nationalities and long names', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('naturalized-squad'), seasonYear: 2025 });
    const naturalized = squad.filter((p) => p.naturalized);
    if (naturalized.length > 0) {
      expect(naturalized.every((p) => p.secondNationalityId && p.birthCountryId !== p.nationalityId)).toBe(true);
    }
  });

  it('generates a single youth player with high potential', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const player = generateYouthPlayer({ club, countries: countryMap, namePools, rng: createRng('youth-seed'), seasonYear: 2025 });
    expect(player.clubId).toBe(club.id);
    expect(player.attributes.potential).toBeGreaterThanOrEqual(70);
    const age = new Date('2025-08-09').getFullYear() - new Date(player.birthDate).getFullYear();
    expect(age).toBeGreaterThanOrEqual(16);
    expect(age).toBeLessThanOrEqual(18);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/sim/generation/players.test.ts`
Expected: FAIL because `players.ts` does not exist.

- [ ] **Step 3: Implement `src/sim/generation/players.ts`**

```ts
export interface PlayerGenerationInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  rng: Rng;
  seasonYear: number;
  existingIds?: Set<string>;
}

export function generateSquad(input: PlayerGenerationInput): Player[];
export function generateYouthPlayer(input: PlayerGenerationInput): Player;
```

`generateYouthPlayer` uses the same name/attribute helpers as `generateSquad`, forces age 16–18, potential 70–95, current attributes 35–60, position from the club's scarcest outfield group, and a unique `player:<club-slug>-youth-<3-digit-number>` ID. It must not collide with an existing squad ID; callers may pass the current squad through an optional `existingIds?: Set<string>` field if needed.

Rules:
- 26 players; exactly 3 GK, 8 DEF, 8 MID, 7 FWD using `SQUAD_POSITION_QUOTA`.
- Top tier foreign ratio 30–50%; tier 2 15–35%. Foreigners come from `FOOTBALL_POWERS`; domestic players use the club country.
- 5–8% of all generated players are naturalized: `birthCountryId !== nationalityId`, `secondNationalityId` set, `naturalized: true`, long full name.
- Attributes 30–95, position-appropriate (GK high goalkeeping; defenders high defending; forwards high shooting).
- Age 18–36; value/salary/contract derived from attributes, age, club reputation, tier.
- `contractUntilSeason` is 2026–2030.
- `retired: false`, `injury: null`, `injuryHistory: []`, `suspensionMatches: 0`, all season stats zero, `clubHistory: []`, `transferHistory: []`.
- IDs are unique: `player:<club-slug>-<3-digit-number>`.
- Display names unique within the squad.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run test -- src/sim/generation/players.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/sim/generation/players.ts src/sim/generation/players.test.ts
git commit -m "feat: generate fictional player squads"
```

---

### Task 8: Staff and referee generation

**Files:**
- Create: `src/sim/generation/staff.ts`, `src/sim/generation/staff.test.ts`, `src/sim/generation/referees.ts`, `src/sim/generation/referees.test.ts`
- Test: `src/sim/generation/staff.test.ts`, `src/sim/generation/referees.test.ts`

**Interfaces:**
- Consumes: `Club`, `Staff`, `Referee`, `Country`, `NamePool`; RNG; name generator; data loaders.
- Produces: `generateClubStaff(input): Staff[]`; `generateReferees(count, input): Referee[]`.

- [ ] **Step 1: Write the failing staff tests**

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateClubStaff } from './staff';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
const club = loadClubs()[0];

describe('generateClubStaff', () => {
  it('creates one head coach and one assistant', () => {
    const staff = generateClubStaff({ club, countries: countryMap, namePools, rng: createRng('staff-seed'), seasonYear: 2025 });
    expect(staff).toHaveLength(2);
    expect(staff.map((s) => s.role).sort()).toEqual(['assistant', 'head_coach']);
    expect(staff.every((s) => s.clubId === club.id)).toBe(true);
    expect(staff.every((s) => s.attributes.tactics >= 30 && s.attributes.tactics <= 95)).toBe(true);
  });
});
```

- [ ] **Step 2: Run the staff test to verify it fails**

Run: `npm run test -- src/sim/generation/staff.test.ts`
Expected: FAIL because `staff.ts` does not exist.

- [ ] **Step 3: Implement `src/sim/generation/staff.ts`**

```ts
export interface StaffGenerationInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  rng: Rng;
  seasonYear: number;
}

export function generateClubStaff(input: StaffGenerationInput): Staff[];
```

Rules: 2 staff; roles `head_coach` and `assistant`; age 35–65; nationality from the club country or a strong football nation; attributes 30–95; preferred formation from `FORMATION_SLOTS`; style one of attacking/balanced/defensive; salary and contract 2026–2029; `retired: false`; `clubHistory` contains the current season.

- [ ] **Step 4: Write the failing referee tests**

```ts
import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateReferees } from './referees';

describe('generateReferees', () => {
  it('creates the requested number with valid attributes', () => {
    const countries = loadCountries();
    const namePools = loadNamePools();
    const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
    const refs = generateReferees(60, { countries: countryMap, namePools, rng: createRng('ref-seed') });
    expect(refs).toHaveLength(60);
    expect(new Set(refs.map((r) => r.id)).size).toBe(60);
    expect(refs.every((r) => r.strictness >= 30 && r.strictness <= 95)).toBe(true);
    expect(refs.every((r) => r.matches === 0 && r.yellowCards === 0 && r.redCards === 0 && r.penalties === 0)).toBe(true);
  });
});
```

- [ ] **Step 5: Run the referee test to verify it fails**

Run: `npm run test -- src/sim/generation/referees.test.ts`
Expected: FAIL because `referees.ts` does not exist.

- [ ] **Step 6: Implement `src/sim/generation/referees.ts`**

```ts
export interface RefereeGenerationInput {
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  rng: Rng;
}

export function generateReferees(count: number, input: RefereeGenerationInput): Referee[];
```

Rules: age 28–55; nationality from a strong football nation; strictness 30–95; consistency 40–95; stats zero; IDs `referee:<country-slug>-<3-digit-number>`.

- [ ] **Step 7: Run tests and typecheck**

Run: `npm run test -- src/sim/generation/staff.test.ts src/sim/generation/referees.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add src/sim/generation/staff.ts src/sim/generation/staff.test.ts src/sim/generation/referees.ts src/sim/generation/referees.test.ts
git commit -m "feat: generate fictional staff and referees"
```

---

### Task 9: New-game world generation and pre-career history

**Files:**
- Create: `src/sim/generation/history.ts`, `src/sim/generation/history.test.ts`, `src/sim/generation/world.ts`, `src/sim/generation/world.test.ts`
- Test: `src/sim/generation/history.test.ts`, `src/sim/generation/world.test.ts`

**Interfaces:**
- Consumes: loaders; player/staff/referee generators; `GameState`, `Season`, `Club`, `Player`.
- Produces: `seedPreCareerHistory(player: Player, clubs: Club[], rng: Rng, currentSeasonYear: number): Player`; `createNewGame(seed: string): GameState`.

- [ ] **Step 1: Write the failing pre-career history test**

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs } from '../../data/seedData';
import { makePlayer } from '../../test/fixtures';
import { createRng } from '../rng';
import { seedPreCareerHistory } from './history';

describe('seedPreCareerHistory', () => {
  it('adds 0–3 prior seasons for players aged 24+ and no history for younger players', () => {
    const clubs = loadClubs();
    const rng = createRng('history-seed');
    const older = seedPreCareerHistory(makePlayer({ birthDate: '1995-01-01' }), clubs, rng, 2025);
    expect(older.clubHistory.length).toBeLessThanOrEqual(3);
    expect(older.clubHistory.every((h) => clubs.some((c) => c.id === h.clubId))).toBe(true);
    const younger = seedPreCareerHistory(makePlayer({ birthDate: '2008-01-01' }), clubs, rng, 2025);
    expect(younger.clubHistory).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/sim/generation/history.test.ts`
Expected: FAIL because `history.ts` does not exist.

- [ ] **Step 3: Implement `src/sim/generation/history.ts`**

Rules: if age at `currentSeasonYear` is < 24, return the player unchanged with `clubHistory: []`; otherwise create 0–3 prior seasons, each with 1–2 clubs from the supplied 198 clubs, non-negative appearances/goals/assists, and no current club requirement. Keep `transferHistory` empty.

- [ ] **Step 4: Write the failing world generation test**

```ts
import { describe, expect, it } from 'vitest';
import { createNewGame } from './world';

describe('createNewGame', () => {
  it('builds the full 198-club, 5.148-player world', () => {
    const game = createNewGame('world-seed');
    expect(Object.keys(game.clubs)).toHaveLength(198);
    expect(Object.keys(game.players)).toHaveLength(5148);
    expect(Object.keys(game.staff)).toHaveLength(396);
    expect(Object.keys(game.referees)).toHaveLength(60);
    expect(game.seasons).toHaveLength(1);
    expect(game.seasons[0].year).toBe(2025);
    for (const club of Object.values(game.clubs)) {
      expect(Object.values(game.players).filter((p) => p.clubId === club.id)).toHaveLength(26);
      expect(Object.values(game.staff).filter((s) => s.clubId === club.id)).toHaveLength(2);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = createNewGame('same-seed');
    const b = createNewGame('same-seed');
    expect(a.players).toEqual(b.players);
  });

  it('meets squad, nationality, and naming invariants across the world', () => {
    const game = createNewGame('world-invariants');
    const players = Object.values(game.players);
    const tierOne = new Set(Object.values(game.clubs).filter((club) => club.tier === 1).map((club) => club.id));
    const tierTwo = new Set(Object.values(game.clubs).filter((club) => club.tier === 2).map((club) => club.id));
    let tierOnePlayers = 0;
    let tierOneForeigners = 0;
    let tierTwoPlayers = 0;
    let tierTwoForeigners = 0;

    for (const club of Object.values(game.clubs)) {
      const squad = players.filter((player) => player.clubId === club.id);
      expect(squad).toHaveLength(26);
      const counts = squad.reduce<Record<string, number>>((acc, player) => {
        const group = player.position === 'GK' ? 'GK'
          : ['CB', 'LB', 'RB'].includes(player.position) ? 'DEF'
            : ['DM', 'CM', 'AM'].includes(player.position) ? 'MID' : 'FWD';
        acc[group] = (acc[group] ?? 0) + 1;
        return acc;
      }, {});
      expect(counts).toEqual({ GK: 3, DEF: 8, MID: 8, FWD: 7 });
    }

    for (const player of players) {
      expect(player.displayName.length).toBeLessThanOrEqual(20);
      for (const countryId of [player.nationalityId, player.secondNationalityId, player.birthCountryId]) {
        if (!countryId) continue;
        const country = game.countries[countryId];
        expect(country).toBeDefined();
        expect(country.flagCode).toMatch(/^[a-z]{2}(-[a-z]{3})?$/);
      }
      if (player.clubId && tierOne.has(player.clubId)) {
        tierOnePlayers += 1;
        if (player.nationalityId !== game.clubs[player.clubId].countryId) tierOneForeigners += 1;
      }
      if (player.clubId && tierTwo.has(player.clubId)) {
        tierTwoPlayers += 1;
        if (player.nationalityId !== game.clubs[player.clubId].countryId) tierTwoForeigners += 1;
      }
    }

    expect(tierOneForeigners / tierOnePlayers).toBeGreaterThanOrEqual(0.30);
    expect(tierOneForeigners / tierOnePlayers).toBeLessThanOrEqual(0.50);
    expect(tierTwoForeigners / tierTwoPlayers).toBeGreaterThanOrEqual(0.15);
    expect(tierTwoForeigners / tierTwoPlayers).toBeLessThanOrEqual(0.35);

    const naturalized = players.filter((player) => player.naturalized);
    expect(naturalized.length / players.length).toBeGreaterThanOrEqual(0.05);
    expect(naturalized.length / players.length).toBeLessThanOrEqual(0.08);
    expect(naturalized.every((player) => Boolean(player.secondNationalityId) && player.birthCountryId !== player.nationalityId)).toBe(true);
  }, 60_000);
});
```

- [ ] **Step 5: Run the world test to verify it fails**

Run: `npm run test -- src/sim/generation/world.test.ts`
Expected: FAIL because `world.ts` does not exist.

- [ ] **Step 6: Implement `src/sim/generation/world.ts`**

```ts
export function createNewGame(seed: string): GameState;
```

Steps:
- load countries, competitions, clubs, name pools;
- build `Record` maps keyed by ID;
- generate one squad per club, two staff per club, 60 referees;
- apply `seedPreCareerHistory` to players aged 24+;
- create season `season:2025-26`, year 2025, currentWeek 1, phase `regular`, offseasonWeek 0;
- `competitionClubs` includes the 10 domestic competitions with their clubs; UCL/UEL remain empty until Task 11;
- `continentalStages` starts with `league_phase` for UCL/UEL;
- `standings` contains a zeroed `Standing` row for every club in every domestic competition; UCL/UEL are added in Task 11;
- empty fixtures, matches, transfers, and free agents at this stage;
- `createdAt`/`updatedAt` are ISO strings from `new Date().toISOString()`;
- `schemaVersion: 1`.

- [ ] **Step 7: Run tests and typecheck**

Run: `npm run test -- src/sim/generation/history.test.ts src/sim/generation/world.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add src/sim/generation/history.ts src/sim/generation/history.test.ts src/sim/generation/world.ts src/sim/generation/world.test.ts
git commit -m "feat: generate the new-game world"
```

### Task 10: Domestic calendar and round-robin scheduling

**Files:**
- Create: `src/sim/schedule/calendar.ts`, `src/sim/schedule/calendar.test.ts`, `src/sim/schedule/roundRobin.ts`, `src/sim/schedule/roundRobin.test.ts`, `src/sim/schedule/domestic.ts`, `src/sim/schedule/domestic.test.ts`
- Modify: none
- Test: the three new test files

**Interfaces:**
- Consumes: `Competition`, `ClubId`, `SeasonId`, `Fixture`, `SEASON_WEEKS` from Tasks 2–5; `Rng` from Task 6.
- Produces: `getWeekDate(seasonYear, week, slot)`, `getEuropeanDate(seasonYear, week, day)`, `getMidweekWeeks(competitionId)`, `generateRoundRobin(clubIds, rng)`, `generateDomesticFixtures(input)`.

- [ ] **Step 1: Write the failing calendar tests**

`src/sim/schedule/calendar.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { getEuropeanDate, getMidweekWeeks, getWeekDate } from './calendar';

describe('calendar', () => {
  it('anchors week 1 on Saturday 9 August 2025', () => {
    expect(getWeekDate(2025, 1, 'weekend')).toBe('2025-08-09');
    expect(getWeekDate(2025, 4, 'weekend')).toBe('2025-08-30');
    expect(getWeekDate(2025, 4, 'midweek')).toBe('2025-08-27');
    expect(getEuropeanDate(2025, 3, 'tue')).toBe('2025-08-19');
    expect(getEuropeanDate(2025, 3, 'wed')).toBe('2025-08-20');
  });

  it('uses the required midweek rounds per competition', () => {
    expect(getMidweekWeeks('competition:eng-premier-league')).toEqual([4, 8, 12, 16]);
    expect(getMidweekWeeks('competition:eng-championship')).toHaveLength(12);
    expect(getMidweekWeeks('competition:esp-laliga-hypermotion')).toHaveLength(8);
    expect(getMidweekWeeks('competition:ita-serie-b')).toEqual([5, 9, 13, 17]);
    expect(getMidweekWeeks('competition:ger-bundesliga')).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the calendar test to verify it fails**

Run: `npm run test -- src/sim/schedule/calendar.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/sim/schedule/calendar.ts`**

```ts
export type DomesticSlot = 'weekend' | 'midweek';

const DAY_MS = 86_400_000;

function iso(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function seasonSaturday(seasonYear: number, week: number): number {
  if (!Number.isInteger(week) || week < 1 || week > 40) throw new Error(`Invalid week: ${week}`);
  return Date.UTC(seasonYear, 7, 9) + (week - 1) * 7 * DAY_MS;
}

export function getWeekDate(seasonYear: number, week: number, slot: DomesticSlot): string {
  return iso(seasonSaturday(seasonYear, week) + (slot === 'midweek' ? -3 : 0) * DAY_MS);
}

export function getEuropeanDate(seasonYear: number, week: number, day: 'tue' | 'wed'): string {
  return iso(seasonSaturday(seasonYear, week) + (day === 'tue' ? -4 : -3) * DAY_MS);
}

const MIDWEEK_WEEKS: Record<string, number[]> = {
  'competition:eng-premier-league': [4, 8, 12, 16],
  'competition:esp-la-liga': [4, 8, 12, 16],
  'competition:ita-serie-a': [4, 8, 12, 16],
  'competition:ger-bundesliga': [],
  'competition:fra-ligue-1': [],
  'competition:eng-championship': [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25],
  'competition:esp-laliga-hypermotion': [4, 7, 10, 13, 16, 19, 22, 25],
  'competition:ita-serie-b': [5, 9, 13, 17],
  'competition:ger-2-bundesliga': [],
  'competition:fra-ligue-2': [],
};

export function getMidweekWeeks(competitionId: string): number[] {
  return [...(MIDWEEK_WEEKS[competitionId] ?? [])];
}
```

- [ ] **Step 4: Write the failing round-robin tests**

`src/sim/schedule/roundRobin.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import { generateRoundRobin } from './roundRobin';

const ids = Array.from({ length: 20 }, (_, i) => `club:test-${i}`);

describe('generateRoundRobin', () => {
  it('creates a complete double round robin with balanced home and away games', () => {
    const rounds = generateRoundRobin(ids, createRng('rr'));
    expect(rounds).toHaveLength(38);
    expect(rounds.every((round) => round.length === 10)).toBe(true);

    const games = new Map<string, number>();
    const home = new Map(ids.map((id) => [id, 0]));
    const away = new Map(ids.map((id) => [id, 0]));
    for (const round of rounds) {
      const seen = new Set<string>();
      for (const pair of round) {
        expect(seen.has(pair.homeClubId)).toBe(false);
        expect(seen.has(pair.awayClubId)).toBe(false);
        seen.add(pair.homeClubId);
        seen.add(pair.awayClubId);
        const key = [pair.homeClubId, pair.awayClubId].sort().join('|');
        games.set(key, (games.get(key) ?? 0) + 1);
        home.set(pair.homeClubId, home.get(pair.homeClubId)! + 1);
        away.set(pair.awayClubId, away.get(pair.awayClubId)! + 1);
      }
    }
    expect(games.size).toBe(190);
    expect([...games.values()].every((count) => count === 2)).toBe(true);
    expect([...home.values()].every((count) => count === 19)).toBe(true);
    expect([...away.values()].every((count) => count === 19)).toBe(true);
  });

  it('is deterministic and rejects odd squad counts', () => {
    expect(generateRoundRobin(ids, createRng('same'))).toEqual(generateRoundRobin(ids, createRng('same')));
    expect(() => generateRoundRobin(ids.slice(0, 19), createRng('odd'))).toThrow(/even/i);
  });
});
```

- [ ] **Step 5: Implement `src/sim/schedule/roundRobin.ts`**

```ts
import type { ClubId } from '../../domain/types';
import type { Rng } from '../rng';

export interface RoundPair {
  homeClubId: ClubId;
  awayClubId: ClubId;
}

export type Round = RoundPair[];

export function generateRoundRobin(clubIds: ClubId[], rng: Rng): Round[] {
  if (clubIds.length < 2 || clubIds.length % 2 !== 0) {
    throw new Error('Round robin requires an even number of clubs');
  }
  const n = clubIds.length;
  let rotation = rng.shuffle(clubIds);
  const firstHalf: Round[] = [];

  for (let round = 0; round < n - 1; round += 1) {
    const pairs: Round = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      pairs.push((round + i) % 2 === 0
        ? { homeClubId: a, awayClubId: b }
        : { homeClubId: b, awayClubId: a });
    }
    firstHalf.push(pairs);
    rotation = [rotation[0], rotation[n - 1], ...rotation.slice(1, n - 1)];
  }

  const secondHalf = firstHalf.map((round) => round.map((pair) => ({
    homeClubId: pair.awayClubId,
    awayClubId: pair.homeClubId,
  })));

  return [...firstHalf, ...secondHalf];
}
```

- [ ] **Step 6: Write the failing domestic schedule tests**

`src/sim/schedule/domestic.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from '../../data/seedData';
import { createRng } from '../rng';
import { generateDomesticFixtures } from './domestic';

const competitions = loadCompetitions();
const clubs = loadClubs();
const seasonId = 'season:2025-26';

function makeFixtures(competitionId: string) {
  const competition = competitions.find((c) => c.id === competitionId)!;
  const clubIds = clubs.filter((c) => c.competitionId === competitionId).map((c) => c.id);
  return generateDomesticFixtures({ competition, clubIds, seasonId, seasonYear: 2025, rng: createRng(`fixtures:${competitionId}`) });
}

describe('generateDomesticFixtures', () => {
  it('creates the correct number of rounds for every league size', () => {
    expect(makeFixtures('competition:eng-premier-league')).toHaveLength(380);
    expect(makeFixtures('competition:eng-championship')).toHaveLength(552);
    expect(makeFixtures('competition:esp-la-liga')).toHaveLength(380);
    expect(makeFixtures('competition:esp-laliga-hypermotion')).toHaveLength(462);
    expect(makeFixtures('competition:ita-serie-a')).toHaveLength(380);
    expect(makeFixtures('competition:ita-serie-b')).toHaveLength(380);
    expect(makeFixtures('competition:ger-bundesliga')).toHaveLength(306);
    expect(makeFixtures('competition:ger-2-bundesliga')).toHaveLength(306);
    expect(makeFixtures('competition:fra-ligue-1')).toHaveLength(306);
    expect(makeFixtures('competition:fra-ligue-2')).toHaveLength(306);
  });

  it('never schedules a club twice on one date and keeps at least two rest days', () => {
    const fixtures = makeFixtures('competition:eng-premier-league');
    const byClub = new Map<string, string[]>();
    for (const fixture of fixtures) {
      for (const id of [fixture.homeClubId, fixture.awayClubId]) {
        byClub.set(id, [...(byClub.get(id) ?? []), fixture.date]);
      }
    }
    for (const dates of byClub.values()) {
      const unique = [...new Set(dates)].sort();
      expect(unique).toHaveLength(38);
      for (let i = 1; i < unique.length; i += 1) {
        const gap = (Date.parse(unique[i]) - Date.parse(unique[i - 1])) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('puts the required number of rounds on Wednesdays', () => {
    const premier = makeFixtures('competition:eng-premier-league');
    expect(premier.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3)).toHaveLength(40);
    expect(premier.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 6)).toHaveLength(340);
    const championship = makeFixtures('competition:eng-championship');
    expect(championship.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3)).toHaveLength(144);
    expect(makeFixtures('competition:ger-bundesliga').every((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 6)).toBe(true);
  });
});
```

- [ ] **Step 7: Implement `src/sim/schedule/domestic.ts`**

```ts
import type { ClubId, Competition, CompetitionId, Fixture, SeasonId } from '../../domain/types';
import { SEASON_WEEKS } from '../../domain/constants';
import type { Rng } from '../rng';
import { getMidweekWeeks, getWeekDate, type DomesticSlot } from './calendar';
import { generateRoundRobin } from './roundRobin';

export interface DomesticScheduleInput {
  competition: Competition;
  clubIds: ClubId[];
  seasonId: SeasonId;
  seasonYear: number;
  rng: Rng;
}

interface Slot {
  week: number;
  slot: DomesticSlot;
  date: string;
}

export function buildDomesticSlots(competitionId: CompetitionId, seasonYear: number, roundCount: number): Slot[] {
  const slots: Array<Omit<Slot, 'date'>> = [];
  for (let week = 1; week <= SEASON_WEEKS; week += 1) slots.push({ week, slot: 'weekend' });
  for (const week of getMidweekWeeks(competitionId)) slots.push({ week, slot: 'midweek' });
  slots.sort((a, b) => a.week - b.week || (a.slot === 'midweek' ? -1 : 1));
  if (slots.length !== roundCount) {
    throw new Error(`${competitionId} has ${slots.length} slots for ${roundCount} rounds`);
  }
  return slots.map((slot) => ({ ...slot, date: getWeekDate(seasonYear, slot.week, slot.slot) }));
}

export function generateDomesticFixtures(input: DomesticScheduleInput): Fixture[] {
  if (input.clubIds.length !== input.competition.teamCount) {
    throw new Error(`${input.competition.id} expects ${input.competition.teamCount} clubs, got ${input.clubIds.length}`);
  }
  const rounds = generateRoundRobin(input.clubIds, input.rng);
  const slots = buildDomesticSlots(input.competition.id, input.seasonYear, rounds.length);

  return rounds.flatMap((pairs, index) => {
    const slot = slots[index];
    return pairs.map((pair) => ({
      id: `fixture:${input.seasonId}:${input.competition.id}:${index + 1}:${pair.homeClubId}:${pair.awayClubId}`,
      seasonId: input.seasonId,
      competitionId: input.competition.id,
      week: slot.week,
      round: index + 1,
      date: slot.date,
      homeClubId: pair.homeClubId,
      awayClubId: pair.awayClubId,
      status: 'scheduled' as const,
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: null,
      leg: null,
    }));
  });
}
```

- [ ] **Step 8: Run tests and typecheck**

Run: `npm run test -- src/sim/schedule`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```powershell
git add src/sim/schedule
git commit -m "feat: generate domestic league calendars"
```

---

### Task 11: UEFA allocation and league-phase schedule

**Files:**
- Create: `src/sim/schedule/continental.ts`, `src/sim/schedule/continental.test.ts`
- Modify: `src/sim/generation/world.ts`, `src/sim/generation/world.test.ts`
- Test: `src/sim/schedule/continental.test.ts`, `src/sim/generation/world.test.ts`

**Interfaces:**
- Consumes: `Club`, `Competition`, `Season`, `Fixture`, `Standing`, `ClubId`; `generateRoundRobin`; `getEuropeanDate`; `Rng`.
- Produces: `UEFA_SLOTS`, `selectEuropeanClubs(input)`, `generateContinentalLeaguePhase(input)`, `initializeContinentalCompetitions(state, rng)`.

- [ ] **Step 1: Write the failing allocation and league-phase tests**

`src/sim/schedule/continental.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from '../../data/seedData';
import { makeSeason, makeStanding } from '../../test/fixtures';
import { createRng } from '../rng';
import { generateContinentalLeaguePhase, selectEuropeanClubs, UEFA_SLOTS } from './continental';
import { generateDomesticFixtures } from './domestic';

const clubs = loadClubs();
const competitions = loadCompetitions();
const topLeagueIds = competitions.filter((c) => c.type === 'league' && c.tier === 1).map((c) => c.id);
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  competitionClubs: Object.fromEntries(
    competitions.filter((c) => c.type === 'league').map((c) => [c.id, clubs.filter((club) => club.competitionId === c.id).map((club) => club.id)]),
  ),
});

describe('selectEuropeanClubs', () => {
  it('selects 36 disjoint clubs for each competition from the five top leagues', () => {
    const { ucl, uel } = selectEuropeanClubs({ clubs, season });
    expect(ucl).toHaveLength(36);
    expect(uel).toHaveLength(36);
    expect(new Set([...ucl, ...uel]).size).toBe(72);
    expect([...ucl, ...uel].every((id) => topLeagueIds.includes(clubs.find((c) => c.id === id)!.competitionId))).toBe(true);
    for (const [competitionId, slots] of Object.entries(UEFA_SLOTS)) {
      const count = (ids: string[]) => ids.filter((id) => clubs.find((c) => c.id === id)!.competitionId === competitionId).length;
      expect(count(ucl)).toBe(slots.ucl);
      expect(count(uel)).toBe(slots.uel);
    }
  });

  it('uses the previous season table when one is available', () => {
    const premierClubs = season.competitionClubs['competition:eng-premier-league'];
    const previousSeason = makeSeason({
      id: 'season:2024-25',
      standings: {
        'competition:eng-premier-league': premierClubs.map((clubId, index) => makeStanding({
          competitionId: 'competition:eng-premier-league',
          clubId,
          points: 100 - index,
        })),
      },
    });
    const { ucl } = selectEuropeanClubs({ clubs, season, previousSeason });
    expect(ucl).toContain(premierClubs[0]);
  });
});

describe('generateContinentalLeaguePhase', () => {
  it('creates eight balanced league-phase rounds', () => {
    const allTop = clubs.filter((c) => topLeagueIds.includes(c.competitionId)).slice(0, 36).map((c) => c.id);
    const { fixtures, standings } = generateContinentalLeaguePhase({
      competitionId: 'competition:uefa-champions-league',
      clubIds: allTop,
      seasonId: 'season:2025-26',
      seasonYear: 2025,
      rng: createRng('ucl'),
    });
    expect(fixtures).toHaveLength(144);
    expect(standings).toHaveLength(36);
    for (const clubId of allTop) {
      const own = fixtures.filter((f) => f.homeClubId === clubId || f.awayClubId === clubId);
      expect(own).toHaveLength(8);
      expect(own.filter((f) => f.homeClubId === clubId)).toHaveLength(4);
      expect(own.filter((f) => f.awayClubId === clubId)).toHaveLength(4);
      expect(new Set(own.map((f) => (f.homeClubId === clubId ? f.awayClubId : f.homeClubId))).size).toBe(8);
      expect(new Set(own.map((f) => f.date)).size).toBe(8);
    }
    expect(fixtures.every((f) => f.stage === 'league_phase')).toBe(true);
    expect(fixtures.every((f) => [3, 5, 7, 9, 11, 13, 15, 17].includes(f.week))).toBe(true);
  });
});

describe('combined calendar', () => {
  it('never gives a club two matches on one date or fewer than two rest days', () => {
    const domestic = competitions
      .filter((competition) => competition.type === 'league')
      .flatMap((competition) => generateDomesticFixtures({
        competition,
        clubIds: clubs.filter((club) => club.competitionId === competition.id).map((club) => club.id),
        seasonId: season.id,
        seasonYear: season.year,
        rng: createRng(`domestic:${competition.id}`),
      }));
    const { ucl, uel } = selectEuropeanClubs({ clubs, season });
    const european = [
      generateContinentalLeaguePhase({
        competitionId: 'competition:uefa-champions-league',
        clubIds: ucl, seasonId: season.id, seasonYear: season.year, rng: createRng('ucl'),
      }),
      generateContinentalLeaguePhase({
        competitionId: 'competition:uefa-europa-league',
        clubIds: uel, seasonId: season.id, seasonYear: season.year, rng: createRng('uel'),
      }),
    ].flatMap((result) => result.fixtures);

    const byClub = new Map<string, string[]>();
    for (const fixture of [...domestic, ...european]) {
      for (const id of [fixture.homeClubId, fixture.awayClubId]) {
        byClub.set(id, [...(byClub.get(id) ?? []), fixture.date]);
      }
    }
    for (const dates of byClub.values()) {
      const unique = [...new Set(dates)].sort();
      expect(dates).toHaveLength(unique.length);
      for (let index = 1; index < unique.length; index += 1) {
        const gap = (Date.parse(unique[index]) - Date.parse(unique[index - 1])) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/sim/schedule/continental.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/sim/schedule/continental.ts`**

```ts
import type { Club, ClubId, CompetitionId, Fixture, Season, SeasonId, Standing } from '../../domain/types';
import type { Rng } from '../rng';
import { getEuropeanDate } from './calendar';
import { generateRoundRobin, type Round, type RoundPair } from './roundRobin';

export const UEFA_SLOTS: Record<CompetitionId, { ucl: number; uel: number }> = {
  'competition:eng-premier-league': { ucl: 8, uel: 8 },
  'competition:esp-la-liga': { ucl: 8, uel: 8 },
  'competition:ita-serie-a': { ucl: 8, uel: 8 },
  'competition:ger-bundesliga': { ucl: 6, uel: 6 },
  'competition:fra-ligue-1': { ucl: 6, uel: 6 },
};

export const UEFA_COMPETITIONS = {
  ucl: 'competition:uefa-champions-league',
  uel: 'competition:uefa-europa-league',
} as const;

export interface EuropeanSelectionInput {
  clubs: Club[];
  season: Season;
  previousSeason?: Season;
}

function previousRanking(competitionId: CompetitionId, season: Season, previousSeason?: Season): ClubId[] {
  const currentIds = new Set(season.competitionClubs[competitionId] ?? []);
  if (!previousSeason) return [];
  const ranked = [...(previousSeason.standings[competitionId] ?? [])]
    .sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor)
    .map((standing) => standing.clubId)
    .filter((id) => currentIds.has(id));
  return ranked;
}

export function selectEuropeanClubs(input: EuropeanSelectionInput): { ucl: ClubId[]; uel: ClubId[] } {
  const byId = new Map(input.clubs.map((club) => [club.id, club]));
  const ucl: ClubId[] = [];
  const uel: ClubId[] = [];

  for (const [competitionId, slots] of Object.entries(UEFA_SLOTS)) {
    const current = (input.season.competitionClubs[competitionId] ?? [])
      .map((id) => byId.get(id))
      .filter((club): club is Club => Boolean(club));
    const rankedIds = previousRanking(competitionId, input.season, input.previousSeason);
    const byRank = new Map(rankedIds.map((id, index) => [id, index]));
    const ranked = [...current].sort((a, b) => {
      const aRank = byRank.get(a.id);
      const bRank = byRank.get(b.id);
      if (aRank !== undefined || bRank !== undefined) {
        if (aRank === undefined) return 1;
        if (bRank === undefined) return -1;
        return aRank - bRank;
      }
      return b.reputation - a.reputation || a.name.localeCompare(b.name);
    });
    ucl.push(...ranked.slice(0, slots.ucl).map((club) => club.id));
    uel.push(...ranked.slice(slots.ucl, slots.ucl + slots.uel).map((club) => club.id));
  }

  if (ucl.length !== 36 || uel.length !== 36) {
    throw new Error(`UEFA allocation must produce 36+36 clubs, got ${ucl.length}+${uel.length}`);
  }
  if (new Set([...ucl, ...uel]).size !== 72) {
    throw new Error('A club cannot enter both UEFA competitions');
  }
  return { ucl, uel };
}

export interface ContinentalLeaguePhaseInput {
  competitionId: CompetitionId;
  clubIds: ClubId[];
  seasonId: SeasonId;
  seasonYear: number;
  rng: Rng;
}

function balanceHomeAway(rounds: Round[]): void {
  const pairs = rounds.flat();
  const adjacency = new Map<ClubId, Array<{ to: ClubId; index: number }>>();
  for (const clubId of new Set(pairs.flatMap((pair) => [pair.homeClubId, pair.awayClubId]))) {
    adjacency.set(clubId, []);
  }
  pairs.forEach((pair, index) => {
    adjacency.get(pair.homeClubId)!.push({ to: pair.awayClubId, index });
    adjacency.get(pair.awayClubId)!.push({ to: pair.homeClubId, index });
  });

  // Every club has degree 8, so the graph is Eulerian. Orienting every edge
  // along one Eulerian circuit gives every club exactly 4 home and 4 away games.
  const used = new Set<number>();
  const stack: Array<{ clubId: ClubId; via?: number }> = [{ clubId: [...adjacency.keys()][0] }];
  const oriented: Array<{ from: ClubId; index: number }> = [];
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const next = adjacency.get(top.clubId)!.find((edge) => !used.has(edge.index));
    if (next) {
      used.add(next.index);
      stack.push({ clubId: next.to, via: next.index });
    } else {
      const popped = stack.pop()!;
      if (popped.via !== undefined && stack.length > 0) {
        oriented.push({ from: stack[stack.length - 1].clubId, index: popped.via });
      }
    }
  }
  if (used.size !== pairs.length) throw new Error('Continental schedule is not Eulerian');
  for (const step of oriented) {
    const pair = pairs[step.index];
    if (pair.homeClubId !== step.from) {
      [pair.homeClubId, pair.awayClubId] = [pair.awayClubId, pair.homeClubId];
    }
  }
  for (const clubId of adjacency.keys()) {
    const home = pairs.filter((pair) => pair.homeClubId === clubId).length;
    if (home !== 4) throw new Error(`Unbalanced continental home schedule for ${clubId}: ${home}`);
  }
}

export function generateContinentalLeaguePhase(input: ContinentalLeaguePhaseInput): { fixtures: Fixture[]; standings: Standing[] } {
  if (input.clubIds.length !== 36) throw new Error('UEFA league phase requires 36 clubs');
  const rounds = generateRoundRobin(input.clubIds, input.rng).slice(0, 8);
  balanceHomeAway(rounds);
  const weeks = [3, 5, 7, 9, 11, 13, 15, 17];

  const fixtures = rounds.flatMap((pairs, roundIndex) => pairs.map((pair, matchIndex) => ({
    id: `fixture:${input.seasonId}:${input.competitionId}:league:${roundIndex + 1}:${pair.homeClubId}:${pair.awayClubId}`,
    seasonId: input.seasonId,
    competitionId: input.competitionId,
    week: weeks[roundIndex],
    round: roundIndex + 1,
    date: getEuropeanDate(input.seasonYear, weeks[roundIndex], matchIndex % 2 === 0 ? 'tue' : 'wed'),
    homeClubId: pair.homeClubId,
    awayClubId: pair.awayClubId,
    status: 'scheduled' as const,
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: 'league_phase' as const,
    leg: null,
  })));

  const standings: Standing[] = input.clubIds.map((clubId) => ({
    competitionId: input.competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  }));

  return { fixtures, standings };
}

export function initializeContinentalCompetitions(
  state: import('../../domain/types').GameState,
  rng: Rng,
  previousSeason?: Season,
): import('../../domain/types').GameState {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  const { ucl, uel } = selectEuropeanClubs({ clubs: Object.values(state.clubs), season, previousSeason });

  for (const [competitionId, clubIds] of [
    [UEFA_COMPETITIONS.ucl, ucl],
    [UEFA_COMPETITIONS.uel, uel],
  ] as const) {
    season.competitionClubs[competitionId] = [...clubIds];
    const { fixtures, standings } = generateContinentalLeaguePhase({
      competitionId,
      clubIds,
      seasonId: season.id,
      seasonYear: season.year,
      rng,
    });
    season.fixtures.push(...fixtures);
    season.standings[competitionId] = standings;
    season.continentalStages[competitionId] = 'league_phase';
  }
  return state;
}
```

Keep `RoundPair` imported only if used; remove unused import if typecheck complains.

- [ ] **Step 4: Modify `src/sim/generation/world.ts`**

After the domestic `competitionClubs` and empty fixture/standings maps are built, call:

```ts
initializeContinentalCompetitions(game, createRng(`${seed}:continental`));
```

Import `initializeContinentalCompetitions` from `../schedule/continental`. The function fills the UCL/UEL `competitionClubs`, fixtures, standings, and stages. `createNewGame` must still return exactly 5,148 players and 396 staff.

- [ ] **Step 5: Extend the world test**

Append to `src/sim/generation/world.test.ts`:

```ts
it('adds both 36-team UEFA league phases and 4,046 total fixtures', () => {
  const game = createNewGame('world-seed');
  const season = game.seasons[0];
  expect(season.competitionClubs['competition:uefa-champions-league']).toHaveLength(36);
  expect(season.competitionClubs['competition:uefa-europa-league']).toHaveLength(36);
  expect(new Set([
    ...season.competitionClubs['competition:uefa-champions-league'],
    ...season.competitionClubs['competition:uefa-europa-league'],
  ]).size).toBe(72);
  expect(season.fixtures).toHaveLength(4046);
  expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-champions-league')).toHaveLength(144);
  expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-europa-league')).toHaveLength(144);
});
```

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run test -- src/sim/schedule/continental.test.ts src/sim/generation/world.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/sim/schedule/continental.ts src/sim/schedule/continental.test.ts src/sim/generation/world.ts src/sim/generation/world.test.ts
git commit -m "feat: add UEFA allocation and league phase"
```

---

### Task 12: Player ratings, selectors, lineups, and team strength

**Files:**
- Create: `src/domain/ratings.ts`, `src/domain/ratings.test.ts`, `src/domain/selectors.ts`, `src/domain/selectors.test.ts`
- Create: `src/sim/match/lineup.ts`, `src/sim/match/lineup.test.ts`, `src/sim/match/strength.ts`, `src/sim/match/strength.test.ts`
- Test: the four new test files

**Interfaces:**
- Consumes: `Player`, `Staff`, `Club`, `GameState`, `Lineup`, `TeamStrength`; `FORMATION_SLOTS`; `generateSquad`, `generateClubStaff`; `Rng`.
- Produces: `getOverallRating(player)`, `getPositionRating(player, position)`, `getAverageRating(stats)`, `getClubPlayers`, `getClubStaff`, `getHeadCoach`, `getAssistantCoach`, `getFreeAgentPlayers`, `getClubPayroll`, `currentSeason(state)`, `selectLineup(input)`, `calculateTeamStrength(input)`.

- [ ] **Step 1: Write the failing rating and selector tests**

`src/domain/ratings.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makePlayer } from '../test/fixtures';
import { getAverageRating, getOverallRating, getPositionRating } from './ratings';

describe('ratings', () => {
  it('weights attributes by position', () => {
    const keeper = makePlayer({ position: 'GK', attributes: { pace: 40, shooting: 10, passing: 60, dribbling: 20, defending: 30, physical: 70, goalkeeping: 90, potential: 90 } });
    const striker = makePlayer({ position: 'ST', attributes: { pace: 90, shooting: 90, passing: 60, dribbling: 80, defending: 20, physical: 75, goalkeeping: 5, potential: 90 } });
    expect(getOverallRating(keeper)).toBeGreaterThan(70);
    expect(getOverallRating(striker)).toBeGreaterThan(75);
    expect(getPositionRating(striker, 'ST')).toBeGreaterThan(getPositionRating(striker, 'CB'));
  });

  it('computes average match ratings', () => {
    expect(getAverageRating({ appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0, minutes: 0, ratingSum: 0 })).toBe(0);
    expect(getAverageRating({ appearances: 2, goals: 1, assists: 0, yellowCards: 0, redCards: 0, minutes: 180, ratingSum: 14.4 })).toBe(7.2);
  });
});
```

`src/domain/selectors.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeGameState, makePlayer, makeStaff } from '../test/fixtures';
import { getAssistantCoach, getClubPlayers, getClubPayroll, getFreeAgentPlayers, getHeadCoach } from './selectors';

describe('selectors', () => {
  it('reads club players, staff, payroll, and free agents', () => {
    const squad = [
      makePlayer({ id: 'player:1', clubId: 'club:eng-arsenal', salary: 100 }),
      makePlayer({ id: 'player:2', clubId: 'club:eng-arsenal', salary: 200 }),
      makePlayer({ id: 'player:3', clubId: null, salary: 0 }),
    ];
    const staff = [
      makeStaff({ id: 'staff:1', clubId: 'club:eng-arsenal', role: 'head_coach' }),
      makeStaff({ id: 'staff:2', clubId: 'club:eng-arsenal', role: 'assistant' }),
    ];
    const game = makeGameState({
      players: Object.fromEntries(squad.map((player) => [player.id, player])),
      staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    });
    expect(getClubPlayers(game.players, 'club:eng-arsenal')).toHaveLength(2);
    expect(getClubPayroll(game.players, 'club:eng-arsenal')).toBe(300);
    expect(getFreeAgentPlayers(game)).toHaveLength(1);
    expect(getHeadCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:1');
    expect(getAssistantCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:2');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -- src/domain/ratings.test.ts src/domain/selectors.test.ts`
Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Implement `src/domain/ratings.ts` and `src/domain/selectors.ts`**

`ratings.ts`:

```ts
import type { Player, PlayerSeasonStats, Position } from './types';

export function getOverallRating(player: Player): number {
  const a = player.attributes;
  const value = player.position === 'GK'
    ? a.goalkeeping * 0.75 + a.physical * 0.15 + a.passing * 0.1
    : ['CB', 'LB', 'RB'].includes(player.position)
      ? a.defending * 0.45 + a.physical * 0.25 + a.pace * 0.15 + a.passing * 0.15
      : ['DM', 'CM', 'AM'].includes(player.position)
        ? a.passing * 0.3 + a.dribbling * 0.25 + a.defending * 0.15 + a.physical * 0.15 + a.shooting * 0.1 + a.pace * 0.05
        : a.shooting * 0.35 + a.pace * 0.25 + a.dribbling * 0.25 + a.physical * 0.1 + a.passing * 0.05;
  return Math.round(value);
}

export function getPositionRating(player: Player, position: Position): number {
  if (player.position === position) return getOverallRating(player);
  const groups: Record<string, string> = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', DM: 'MID', CM: 'MID', AM: 'MID', LW: 'FWD', RW: 'FWD', ST: 'FWD' };
  const sameGroup = groups[player.position] === groups[position];
  const adjacent = (groups[player.position] === 'DEF' && groups[position] === 'MID')
    || (groups[player.position] === 'MID' && (groups[position] === 'DEF' || groups[position] === 'FWD'))
    || (groups[player.position] === 'FWD' && groups[position] === 'MID');
  if (player.secondaryPositions.includes(position)) return Math.round(getOverallRating(player) * 0.95);
  if (sameGroup) return Math.round(getOverallRating(player) * 0.9);
  if (adjacent) return Math.round(getOverallRating(player) * 0.75);
  return Math.round(getOverallRating(player) * 0.3);
}

export function getAverageRating(stats: PlayerSeasonStats): number {
  if (stats.appearances === 0) return 0;
  return Math.round((stats.ratingSum / stats.appearances) * 10) / 10;
}
```

`selectors.ts`:

```ts
import type { ClubId, GameState, Player, PlayerId, Season, Staff, StaffId } from './types';

export function getClubPlayers(players: Record<PlayerId, Player>, clubId: ClubId): Player[] {
  return Object.values(players).filter((player) => player.clubId === clubId && !player.retired);
}

export function getClubStaff(staff: Record<StaffId, Staff>, clubId: ClubId): Staff[] {
  return Object.values(staff).filter((member) => member.clubId === clubId && !member.retired);
}

export function getHeadCoach(staff: Record<StaffId, Staff>, clubId: ClubId): Staff | null {
  return getClubStaff(staff, clubId).find((member) => member.role === 'head_coach') ?? null;
}

export function getAssistantCoach(staff: Record<StaffId, Staff>, clubId: ClubId): Staff | null {
  return getClubStaff(staff, clubId).find((member) => member.role === 'assistant') ?? null;
}

export function getFreeAgentPlayers(state: GameState): Player[] {
  return state.seasons
    .find((season) => season.id === state.currentSeasonId)!
    .freeAgentPlayerIds
    .map((id) => state.players[id])
    .filter((player): player is Player => Boolean(player) && !player.retired);
}

export function getClubPayroll(players: Record<PlayerId, Player>, clubId: ClubId): number {
  return getClubPlayers(players, clubId).reduce((total, player) => total + player.salary, 0);
}

export function currentSeason(state: GameState): Season {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);
  return season;
}
```

- [ ] **Step 4: Write the failing lineup and strength tests**

`src/sim/match/lineup.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { selectLineup } from './lineup';

const club = loadClubs().find((c) => c.id === 'club:eng-arsenal')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

describe('selectLineup', () => {
  it('chooses 11 starters, 7 bench players, a captain, and a goalkeeper', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff'), seasonYear: 2025 });
    const lineup = selectLineup({ club, players: squad, staff, rng: createRng('lineup') });
    expect(lineup.starters).toHaveLength(11);
    expect(lineup.bench).toHaveLength(7);
    expect(new Set([...lineup.starters, ...lineup.bench]).size).toBe(18);
    expect(lineup.starters).toContain(lineup.captainId);
    const starterPositions = lineup.starters.map((id) => squad.find((p) => p.id === id)!.position);
    expect(starterPositions).toContain('GK');
  });

  it('excludes injured, suspended, and retired players', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad-2'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff-2'), seasonYear: 2025 });
    squad[0] = { ...squad[0], injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 } };
    squad[1] = { ...squad[1], suspensionMatches: 1 };
    squad[2] = { ...squad[2], retired: true };
    const lineup = selectLineup({ club, players: squad, staff, rng: createRng('lineup-2') });
    expect(lineup.starters).not.toContain(squad[0].id);
    expect(lineup.starters).not.toContain(squad[1].id);
    expect(lineup.starters).not.toContain(squad[2].id);
    expect(lineup.bench).not.toContain(squad[0].id);
  });
});
```

`src/sim/match/strength.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { calculateTeamStrength } from './strength';
import { selectLineup } from './lineup';

const club = loadClubs().find((c) => c.id === 'club:eng-arsenal')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function input(tactics: number, isHome: boolean) {
  const squad = generateSquad({ club, countries, namePools, rng: createRng('strength-squad'), seasonYear: 2025 });
  const staff = generateClubStaff({ club, countries, namePools, rng: createRng('strength-staff'), seasonYear: 2025 })
    .map((member) => (member.role === 'head_coach' ? { ...member, attributes: { ...member.attributes, tactics } } : member));
  const lineup = selectLineup({ club, players: squad, staff, rng: createRng('strength-lineup') });
  return { lineup, players: Object.fromEntries(squad.map((p) => [p.id, p])), staff, isHome };
}

describe('calculateTeamStrength', () => {
  it('rewards better players, home advantage, and coach tactics', () => {
    const normal = calculateTeamStrength(input(50, false));
    const home = calculateTeamStrength(input(50, true));
    const coached = calculateTeamStrength(input(90, false));
    expect(home.overall).toBeGreaterThan(normal.overall);
    expect(coached.overall).toBeGreaterThan(normal.overall);
    expect(normal.attack).toBeGreaterThan(0);
    expect(normal.midfield).toBeGreaterThan(0);
    expect(normal.defense).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 5: Run the tests to verify they fail**

Run: `npm run test -- src/sim/match/lineup.test.ts src/sim/match/strength.test.ts`
Expected: FAIL because the modules do not exist.

- [ ] **Step 6: Implement `src/sim/match/lineup.ts`**

```ts
import type { Club, Formation, Lineup, Player, Staff } from '../../domain/types';
import { FORMATION_SLOTS } from '../../domain/constants';
import { getOverallRating, getPositionRating } from '../../domain/ratings';
import type { Rng } from '../rng';

export interface LineupSelectionInput {
  club: Club;
  players: Player[];
  staff: Staff[];
  formation?: Formation;
  rng: Rng;
}

function pickFormation(staff: Staff[], rng: Rng): Formation {
  const coach = staff.find((member) => member.role === 'head_coach');
  if (coach && rng.chance(0.75)) return coach.preferredFormation;
  const formations = Object.keys(FORMATION_SLOTS) as Formation[];
  return rng.pick(formations);
}

export function selectLineup(input: LineupSelectionInput): Lineup {
  const formation = input.formation ?? pickFormation(input.staff, input.rng);
  const slots = FORMATION_SLOTS[formation];
  const available = input.players.filter((player) => (
    !player.retired
    && player.clubId === input.club.id
    && player.injury === null
    && player.suspensionMatches === 0
    && player.fitness >= 25
  ));
  if (available.length < 11) throw new Error(`Not enough available players for ${input.club.id}`);
  if (!available.some((player) => player.position === 'GK')) {
    throw new Error(`No available goalkeeper for ${input.club.id}`);
  }

  const pool = [...available];
  const starters: Player[] = [];
  for (const slot of slots) {
    const candidates = pool
      .map((player) => ({
        player,
        score: getPositionRating(player, slot)
          * (0.7 + player.form / 200)
          * (0.75 + player.fitness / 400)
          * (0.9 + player.morale / 1000),
      }))
      .sort((a, b) => b.score - a.score);
    const chosen = candidates[0]?.player ?? pool[0];
    starters.push(chosen);
    pool.splice(pool.indexOf(chosen), 1);
  }

  const bench: Player[] = [];
  const groups = ['GK', 'DEF', 'MID', 'FWD'] as const;
  for (const group of groups) {
    const candidate = pool
      .filter((player) => (group === 'GK' ? player.position === 'GK' : ['CB', 'LB', 'RB'].includes(player.position) ? group === 'DEF' : ['DM', 'CM', 'AM'].includes(player.position) ? group === 'MID' : group === 'FWD'))
      .sort((a, b) => getOverallRating(b) - getOverallRating(a))[0];
    if (candidate) {
      bench.push(candidate);
      pool.splice(pool.indexOf(candidate), 1);
    }
  }
  while (bench.length < 7 && pool.length > 0) {
    const candidate = pool.sort((a, b) => getOverallRating(b) - getOverallRating(a))[0];
    bench.push(candidate);
    pool.splice(pool.indexOf(candidate), 1);
  }
  if (bench.length !== 7) throw new Error(`Could not fill bench for ${input.club.id}`);

  const captain = [...starters].sort((a, b) => (
    getOverallRating(b) + (2025 - Number(b.birthDate.slice(0, 4))) * 0.1
  ) - (getOverallRating(a) + (2025 - Number(a.birthDate.slice(0, 4))) * 0.1))[0];

  return {
    formation,
    starters: starters.map((player) => player.id),
    bench: bench.map((player) => player.id),
    captainId: captain.id,
  };
}
```

- [ ] **Step 7: Implement `src/sim/match/strength.ts`**

```ts
import type { Lineup, Player, PlayerId, Staff, TeamStrength } from '../../domain/types';
import { getOverallRating, getPositionRating } from '../../domain/ratings';

export interface TeamStrengthInput {
  lineup: Lineup;
  players: Record<PlayerId, Player>;
  staff: Staff[];
  isHome: boolean;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

export function calculateTeamStrength(input: TeamStrengthInput): TeamStrength {
  const starters = input.lineup.starters.map((id) => input.players[id]).filter(Boolean);
  const defenders = starters.filter((p) => ['CB', 'LB', 'RB'].includes(p.position));
  const midfielders = starters.filter((p) => ['DM', 'CM', 'AM', 'LW', 'RW'].includes(p.position));
  const attackers = starters.filter((p) => ['LW', 'RW', 'ST'].includes(p.position));
  const keeper = starters.find((p) => p.position === 'GK');

  const defense = average([
    ...defenders.map((p) => getOverallRating(p)),
    ...(keeper ? [getOverallRating(keeper)] : []),
  ]);
  const midfield = average(midfielders.map((p) => getOverallRating(p)));
  const attack = average(attackers.map((p) => getOverallRating(p)));

  const head = input.staff.find((member) => member.role === 'head_coach');
  const assistant = input.staff.find((member) => member.role === 'assistant');
  const coachBonus = head
    ? ((head.attributes.tactics - 60) * 0.12) + ((head.attributes.motivation - 60) * 0.06) + (assistant ? (assistant.attributes.tactics - 60) * 0.03 : 0)
    : 0;
  const homeMultiplier = input.isHome ? 1.03 : 1;
  const overall = ((attack * 0.35 + midfield * 0.35 + defense * 0.3) + coachBonus) * homeMultiplier;

  return {
    attack: Math.round(attack * 100) / 100,
    midfield: Math.round(midfield * 100) / 100,
    defense: Math.round(defense * 100) / 100,
    overall: Math.round(overall * 100) / 100,
  };
}
```

- [ ] **Step 8: Run tests and typecheck**

Run: `npm run test -- src/domain/ratings.test.ts src/domain/selectors.test.ts src/sim/match/lineup.test.ts src/sim/match/strength.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```powershell
git add src/domain/ratings.ts src/domain/ratings.test.ts src/domain/selectors.ts src/domain/selectors.test.ts src/sim/match/lineup.ts src/sim/match/lineup.test.ts src/sim/match/strength.ts src/sim/match/strength.test.ts
git commit -m "feat: select lineups and calculate team strength"
```

### Task 13: Match engine core

**Files:**
- Create: `src/sim/match/engine.ts`, `src/sim/match/engine.test.ts`, `src/sim/match/referee.ts`, `src/sim/match/referee.test.ts`
- Test: the two new test files

**Interfaces:**
- Consumes: `Fixture`, `Club`, `Player`, `Staff`, `Referee`, `Match`, `MatchEvent`, `MatchStats`, `Lineup`; `selectLineup`, `calculateTeamStrength`; `Rng`.
- Produces: `MatchTeamInput`, `MatchSimulationInput`, `MatchSimulationResult`, `simulateMatch(input)`, `selectReferee(referees, rng)`.

- [ ] **Step 1: Write the failing referee test**

`src/sim/match/referee.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateReferees } from '../generation/referees';
import { selectReferee } from './referee';

const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const referees = generateReferees(60, { countries, namePools: loadNamePools(), rng: createRng('refs') });

describe('selectReferee', () => {
  it('always returns a known referee and is deterministic', () => {
    const a = selectReferee(referees, createRng('match-ref'));
    const b = selectReferee(referees, createRng('match-ref'));
    expect(a.id).toBe(b.id);
    expect(referees.some((referee) => referee.id === a.id)).toBe(true);
  });
});
```

- [ ] **Step 2: Implement `src/sim/match/referee.ts`**

```ts
import type { Referee } from '../../domain/types';
import type { Rng } from '../rng';

export function selectReferee(referees: Referee[], rng: Rng): Referee {
  if (referees.length === 0) throw new Error('No referees available');
  return rng.weighted(referees.map((referee) => ({
    value: referee,
    weight: 1 + (referee.consistency - 40) / 55,
  })));
}
```

- [ ] **Step 3: Write the failing engine tests**

`src/sim/match/engine.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { makeFixture } from '../../test/fixtures';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { simulateMatch } from './engine';

const clubs = loadClubs();
const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
const chelsea = clubs.find((c) => c.id === 'club:eng-chelsea')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();
const referees = generateReferees(60, { countries, namePools, rng: createRng('refs-engine') });

function input(seed: string) {
  const homePlayers = generateSquad({ club: arsenal, countries, namePools, rng: createRng(`${seed}:home`), seasonYear: 2025 });
  const awayPlayers = generateSquad({ club: chelsea, countries, namePools, rng: createRng(`${seed}:away`), seasonYear: 2025 });
  const homeStaff = generateClubStaff({ club: arsenal, countries, namePools, rng: createRng(`${seed}:home-staff`), seasonYear: 2025 });
  const awayStaff = generateClubStaff({ club: chelsea, countries, namePools, rng: createRng(`${seed}:away-staff`), seasonYear: 2025 });
  return {
    fixture: makeFixture({ id: `fixture:${seed}`, competitionId: 'competition:eng-premier-league', homeClubId: arsenal.id, awayClubId: chelsea.id }),
    home: { club: arsenal, players: homePlayers, staff: homeStaff },
    away: { club: chelsea, players: awayPlayers, staff: awayStaff },
    referee: referees[0],
    rng: createRng(seed),
  };
}

describe('simulateMatch', () => {
  it('records a complete 90-minute league match', () => {
    const result = simulateMatch(input('engine-1'));
    const { match } = result;
    expect(match.status).toBe('completed');
    expect(match.duration).toBe(90);
    expect(match.homeLineup.starters).toHaveLength(11);
    expect(match.homeLineup.bench).toHaveLength(7);
    expect(match.awayLineup.starters).toHaveLength(11);
    expect(match.awayLineup.bench).toHaveLength(7);
    expect(match.events.some((event) => event.type === 'half_time')).toBe(true);
    expect(match.events.some((event) => event.type === 'full_time')).toBe(true);
    expect(match.stats.home.possession + match.stats.away.possession).toBe(100);
    expect(match.stats.home.shots).toBeGreaterThanOrEqual(match.stats.home.shotsOnTarget);
    expect(match.stats.away.shots).toBeGreaterThanOrEqual(match.stats.away.shotsOnTarget);
    expect(Object.keys(match.playerRatings).length).toBeGreaterThanOrEqual(22);
    expect(Object.values(match.playerRatings).every((rating) => rating >= 3 && rating <= 10)).toBe(true);
  });

  it('keeps goal events consistent with the final score', () => {
    const { match } = simulateMatch(input('engine-2'));
    const homeGoals = match.events.filter((event) => event.clubId === match.homeClubId && ['goal', 'penalty_goal'].includes(event.type)).length;
    const awayGoals = match.events.filter((event) => event.clubId === match.awayClubId && ['goal', 'penalty_goal'].includes(event.type)).length;
    expect(homeGoals).toBe(match.homeScore);
    expect(awayGoals).toBe(match.awayScore);
    for (const goal of match.events.filter((event) => ['goal', 'penalty_goal'].includes(event.type))) {
      expect(goal.scoreAfter).toBeDefined();
      expect(goal.playerId).toBeDefined();
    }
  });

  it('is deterministic for the same seed and rewards a stronger side over many matches', () => {
    const a = simulateMatch(input('same-match'));
    const b = simulateMatch(input('same-match'));
    expect(a.match).toEqual(b.match);

    let homeWins = 0;
    let awayWins = 0;
    for (let i = 0; i < 120; i += 1) {
      const base = input(`strength-${i}`);
      const boosted = {
        ...base,
        home: {
          ...base.home,
          players: base.home.players.map((player) => ({
            ...player,
            attributes: Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => [key, key === 'potential' ? value : Math.min(95, value + 20)])) as typeof player.attributes,
          })),
        },
        away: {
          ...base.away,
          players: base.away.players.map((player) => ({
            ...player,
            attributes: Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => [key, key === 'potential' ? value : Math.max(30, value - 15)])) as typeof player.attributes,
          })),
        },
      };
      const result = simulateMatch(boosted);
      if (result.match.homeScore > result.match.awayScore) homeWins += 1;
      if (result.match.awayScore > result.match.homeScore) awayWins += 1;
    }
    expect(homeWins).toBeGreaterThan(awayWins * 2);
  });
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `npm run test -- src/sim/match/referee.test.ts src/sim/match/engine.test.ts`
Expected: FAIL because the modules do not exist.

- [ ] **Step 5: Implement `src/sim/match/engine.ts`**

Define:

```ts
export interface MatchTeamInput {
  club: Club;
  players: Player[];
  staff: Staff[];
}

export interface MatchSimulationInput {
  fixture: Fixture;
  home: MatchTeamInput;
  away: MatchTeamInput;
  referee: Referee;
  rng: Rng;
}

export interface MatchSimulationResult {
  match: Match;
  playerUpdates: Record<PlayerId, Player>;
  refereeUpdate: Referee;
}

export function simulateMatch(input: MatchSimulationInput): MatchSimulationResult;
```

Implementation rules:

- Select both lineups with `selectLineup`; select the head coach and assistant from each staff list. If a head coach is missing, throw a clear error. Calculate initial strengths with `calculateTeamStrength`.
- Clone every player from both squads into `playerUpdates`; never mutate the input objects.
- Track `active` XI, `bench`, `substitutionsUsed`, `minutesByPlayer`, `played`, `goals`, `assists`, `yellow`, `red`, `injuredThisMatch`. Keep the original `Lineup` objects unchanged for the match record.
- Simulate minutes 1–90. For each minute:
  - Decide the attacking side from midfield strength: `homeChance = clamp(0.5 + (home.midfield - away.midfield) / 200, 0.25, 0.75)`. Accumulate possession minutes.
  - Shot chance: `clamp(0.14 + (attacking.attack - defending.defense) / 700, 0.06, 0.26)`. On a shot, increment shots and xG (`0.05 + shooting / 600`); decide on target (`0.32 + shooting / 400`), then goal (`0.10 + (shooting - keeperGoalkeeping) / 450`). Pick a scorer weighted by position (ST 5, LW/RW 3, AM 2, CM 1, DM/DEF 0.4, GK 0.02) and an assister from the same side weighted by passing/dribbling, excluding the scorer. Add `goal` or `penalty_goal` (10% of fouls in the box become penalties) with `scoreAfter`.
  - Foul chance: `0.22` per minute total, adjusted by referee strictness. Yellow chance `0.12 * strictness/60`, red `0.008 * strictness/60`. Respect `player.discipline` (lower discipline increases the chance). Push `yellow_card`, `second_yellow`, or `red_card`; on a red, remove the player from `active` and set `suspensionMatches = 1`.
  - Injury chance `0.004` per minute, multiplied by `injuryProneness / 50`; pick an active player, set `injury = { type, weeksOut: rng.int(1, 8), occurredWeek: fixture.week }`, push to `injuryHistory`, emit `injury`.
  - Substitutions: at minutes 60, 70, 80, and 85, each side may make a substitution if it has bench players and fewer than 5 substitutions. Prefer replacing the lowest-fitness active player with the best bench player in the same position group; emit `substitution` with `playerId` (off) and `relatedPlayerId` (on). If an injured player has no replacement, remove them from `active`.
- Track minutes for every active player each minute; apply fitness loss (`0.25` per minute for starters, less for substitutes), and update goals/assists/cards in `seasonStats`.
- At minute 45 emit `half_time` with the current `scoreAfter`; at minute 90 emit `full_time`. Neutral events may omit `clubId`.
- Compute `MatchStats`: possession (home percentage, away = 100 - home), shots, shotsOnTarget, corners, fouls, offsides, yellowCards, redCards, xg. Corners occur on 30% of non-goal shots; offsides `0.02` per minute.
- `playerRatings`: for each player who played at least one minute, `clamp(6 + goals*0.7 + assists*0.4 + resultBonus - yellow*0.2 - red*0.8 + (rng.next() - 0.5), 3, 10)`, rounded to one decimal. `resultBonus` is +0.4 for a win, +0.1 for a draw, -0.2 for a loss. Increment `appearances`, `minutes`, `ratingSum` once per player.
- Referee update: increment `matches`, `yellowCards`, `redCards`, `penalties`.
- Build the `Match` with `id: match:${fixture.id}`, `fixtureId`, competition, week, date, clubs, scores, `homePenaltyScore: null`, `awayPenaltyScore: null`, `duration: 90`, `status: 'completed'`, lineups, coach IDs, referee ID, sorted events (stable by minute), stats, and `playerRatings`.
- `playerUpdates` must include the final state for all players in both squads, not just the 18 who played.

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run test -- src/sim/match/referee.test.ts src/sim/match/engine.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/sim/match/engine.ts src/sim/match/engine.test.ts src/sim/match/referee.ts src/sim/match/referee.test.ts
git commit -m "feat: simulate football matches with events and stats"
```

---

### Task 14: Cards, injuries, substitutions, and goalkeeper edge cases

**Files:**
- Modify: `src/sim/match/engine.ts`
- Create: `src/sim/match/engine.edge.test.ts`
- Test: `src/sim/match/engine.edge.test.ts`

**Interfaces:**
- Consumes: Task 13 engine.
- Produces: no new public API; the engine must survive chaotic event sequences while keeping the recorded 11/7 lineups valid.

- [ ] **Step 1: Write the failing edge-case tests**

`src/sim/match/engine.edge.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { makeFixture } from '../../test/fixtures';
import { createRng, type Rng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { simulateMatch } from './engine';

const clubs = loadClubs();
const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
const chelsea = clubs.find((c) => c.id === 'club:eng-chelsea')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();
const referees = generateReferees(60, { countries, namePools, rng: createRng('edge-refs') });

function constantRng(value: number): Rng {
  return {
    next: () => value,
    int: (min, max) => Math.floor(value * (max - min + 1)) + min,
    chance: (probability) => value < probability,
    pick: (items) => items[0],
    shuffle: (items) => [...items],
    weighted: (items) => items[0].value,
  };
}

function input(seed: string, rng: Rng) {
  return {
    fixture: makeFixture({ id: `fixture:edge:${seed}`, competitionId: 'competition:eng-premier-league', homeClubId: arsenal.id, awayClubId: chelsea.id }),
    home: {
      club: arsenal,
      players: generateSquad({ club: arsenal, countries, namePools, rng: createRng(`${seed}:h`), seasonYear: 2025 }),
      staff: generateClubStaff({ club: arsenal, countries, namePools, rng: createRng(`${seed}:hs`), seasonYear: 2025 }),
    },
    away: {
      club: chelsea,
      players: generateSquad({ club: chelsea, countries, namePools, rng: createRng(`${seed}:a`), seasonYear: 2025 }),
      staff: generateClubStaff({ club: chelsea, countries, namePools, rng: createRng(`${seed}:as`), seasonYear: 2025 }),
    },
    referee: referees[0],
    rng,
  };
}

describe('simulateMatch edge cases', () => {
  it('survives maximum fouls, cards, injuries, and substitutions', () => {
    const result = simulateMatch(input('chaos', constantRng(0)));
    const { match } = result;
    expect(match.homeLineup.starters).toHaveLength(11);
    expect(match.homeLineup.bench).toHaveLength(7);
    expect(match.awayLineup.starters).toHaveLength(11);
    expect(match.awayLineup.bench).toHaveLength(7);
    expect(match.events.filter((event) => event.type === 'substitution').length).toBeLessThanOrEqual(10);
    expect(match.events.some((event) => event.type === 'red_card' || event.type === 'second_yellow')).toBe(true);
    expect(match.events.some((event) => event.type === 'injury')).toBe(true);
    const subbedOn = match.events.filter((event) => event.type === 'substitution').map((event) => event.relatedPlayerId);
    expect(new Set(subbedOn).size).toBe(subbedOn.length);
    expect(match.stats.home.yellowCards + match.stats.away.yellowCards).toBeGreaterThan(0);
  });

  it('produces a quiet match when every chance check fails', () => {
    const result = simulateMatch(input('quiet', constantRng(0.999)));
    expect(result.match.homeScore).toBe(0);
    expect(result.match.awayScore).toBe(0);
    expect(result.match.events.some((event) => event.type === 'goal')).toBe(false);
  });

  it('refuses to field a side with no available goalkeeper', () => {
    const base = input('keeper', constantRng(0));
    const home = {
      ...base.home,
      players: base.home.players.map((player) => (player.position === 'GK' ? { ...player, retired: true } : player)),
    };
    expect(() => simulateMatch({ ...base, home })).toThrow(/goalkeeper/i);
  });

  it('uses an outfield emergency goalkeeper when the only keeper is sent off', () => {
    const base = input('emergency', constantRng(0));
    const firstKeeper = base.home.players.findIndex((player) => player.position === 'GK');
    const home = {
      ...base.home,
      players: base.home.players.map((player, index) => (
        player.position === 'GK' && index !== firstKeeper ? { ...player, retired: true } : player
      )),
    };
    const result = simulateMatch({ ...base, home });
    expect(result.match.events.some((event) => event.type === 'note' && event.detail === 'Outfield player in goal')).toBe(true);
  });
});
```

The third test documents the minimum-squad guard: a club with no available goalkeeper cannot field a valid XI. The fourth test keeps exactly one goalkeeper, then the constant-zero RNG sends the first active player (the goalkeeper) off, forcing the emergency-keeper path.

- [ ] **Step 2: Run the edge tests to verify they fail**

Run: `npm run test -- src/sim/match/engine.edge.test.ts`
Expected: FAIL because the engine does not yet handle the chaotic sequences safely.

- [ ] **Step 3: Harden `src/sim/match/engine.ts`**

- Keep `active` and `bench` arrays separate from `match.homeLineup.starters` and `match.homeLineup.bench`.
- When a player is sent off or injured without a replacement, remove that player from `active`; never remove them from the recorded lineup.
- When the last active goalkeeper is removed and no bench goalkeeper is available, choose the active outfield player with the highest `goalkeeping` attribute as the emergency keeper, set a `note` event with `detail: 'Outfield player in goal'`, and use that player's goalkeeping in goal calculations.
- Cap substitutions at `MAX_SUBSTITUTIONS` (5) per side. A substitution event must have an off player currently active and an on player currently on the bench. Mark the on player as used and never substitute them on twice.
- If an injury occurs and the side has a bench player and substitutions remaining, make an injury substitution immediately. If not, remove the player and continue with fewer than 11 active players.
- If a red card occurs, remove the player immediately. A second yellow also produces a red card and a one-match suspension.
- Ensure every event has a minute between 1 and 90 in a regulation match, and that `match.events` remains sorted by minute.
- Guard all array removals with existence checks; the engine must never throw because a player was already removed.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run test -- src/sim/match/engine.edge.test.ts src/sim/match/engine.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/sim/match/engine.ts src/sim/match/engine.edge.test.ts
git commit -m "feat: handle match cards, injuries, and substitutions"
```

---

### Task 15: Extra time and penalty shootouts

**Files:**
- Create: `src/sim/match/knockout.ts`, `src/sim/match/knockout.test.ts`
- Modify: `src/sim/match/engine.ts`, `src/sim/match/engine.test.ts`
- Test: `src/sim/match/knockout.test.ts`, `src/sim/match/engine.test.ts`

**Interfaces:**
- Consumes: `Match`, `Player`, `ClubId`, `MatchEvent`; `Rng`.
- Produces: `KnockoutContext`, `aggregateBeforeSecondLeg(firstLeg, secondLegHomeClubId)`, `shouldPlayExtraTime(aggregate)`, `simulatePenaltyShootout(input)`, `getMatchWinner(match)`, and an extended `MatchSimulationInput.knockout`.

- [ ] **Step 1: Write the failing knockout helper tests**

`src/sim/match/knockout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeMatch, makePlayer } from '../../test/fixtures';
import { createRng } from '../rng';
import { aggregateBeforeSecondLeg, getMatchWinner, shouldPlayExtraTime, simulatePenaltyShootout } from './knockout';

const takers = Array.from({ length: 11 }, (_, i) => makePlayer({
  id: `player:taker-${i}`,
  position: i === 0 ? 'GK' : 'ST',
  attributes: { pace: 60, shooting: 75, passing: 60, dribbling: 70, defending: 40, physical: 65, goalkeeping: i === 0 ? 80 : 5, potential: 80 },
}));

describe('knockout helpers', () => {
  it('orients the first-leg aggregate for the second-leg home team', () => {
    const firstLeg = makeMatch({ homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    expect(aggregateBeforeSecondLeg(firstLeg, 'club:b')).toEqual({ home: 1, away: 2 });
    expect(aggregateBeforeSecondLeg(firstLeg, 'club:a')).toEqual({ home: 2, away: 1 });
  });

  it('plays extra time only when the aggregate is level', () => {
    expect(shouldPlayExtraTime({ home: 1, away: 1 })).toBe(true);
    expect(shouldPlayExtraTime({ home: 2, away: 1 })).toBe(false);
  });

  it('always resolves a shootout and records every kick', () => {
    for (let i = 0; i < 100; i += 1) {
      const result = simulatePenaltyShootout({
        homeClubId: 'club:a',
        awayClubId: 'club:b',
        homePlayers: takers,
        awayPlayers: takers,
        rng: createRng(`shootout-${i}`),
      });
      expect(result.homeScore).not.toBe(result.awayScore);
      expect([result.homeScore, result.awayScore].every((score) => score >= 0)).toBe(true);
      expect(result.events.filter((event) => event.type === 'penalty_shootout_goal' || event.type === 'penalty_shootout_miss').length).toBeGreaterThanOrEqual(6);
      expect(result.events.at(-1)?.type).toBe('penalty_shootout_end');
      expect([result.winnerClubId]).toContainEqual(expect.stringMatching(/^club:/));
    }
  });

  it('finds a winner from normal time or penalties', () => {
    expect(getMatchWinner(makeMatch({ homeScore: 2, awayScore: 1 }))).toBe('club:eng-arsenal');
    expect(getMatchWinner(makeMatch({ homeScore: 1, awayScore: 1, homePenaltyScore: 4, awayPenaltyScore: 3 }))).toBe('club:eng-arsenal');
    expect(getMatchWinner(makeMatch({ homeScore: 1, awayScore: 1, homePenaltyScore: null, awayPenaltyScore: null }))).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -- src/sim/match/knockout.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/sim/match/knockout.ts`**

```ts
export interface KnockoutContext {
  aggregateBefore: { home: number; away: number };
  mustProduceWinner: boolean;
}

export interface PenaltyShootoutInput {
  homeClubId: ClubId;
  awayClubId: ClubId;
  homePlayers: Player[];
  awayPlayers: Player[];
  rng: Rng;
  minute?: number;
}

export interface PenaltyShootoutResult {
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  winnerClubId: ClubId;
}

export function aggregateBeforeSecondLeg(firstLeg: Match, secondLegHomeClubId: ClubId): { home: number; away: number } {
  if (firstLeg.homeClubId === secondLegHomeClubId) {
    return { home: firstLeg.homeScore, away: firstLeg.awayScore };
  }
  return { home: firstLeg.awayScore, away: firstLeg.homeScore };
}

export function shouldPlayExtraTime(aggregate: { home: number; away: number }): boolean {
  return aggregate.home === aggregate.away;
}

export function getMatchWinner(match: Match): ClubId | null {
  if (match.homePenaltyScore !== null && match.awayPenaltyScore !== null && match.homePenaltyScore !== match.awayPenaltyScore) {
    return match.homePenaltyScore > match.awayPenaltyScore ? match.homeClubId : match.awayClubId;
  }
  if (match.homeScore === match.awayScore) return null;
  return match.homeScore > match.awayScore ? match.homeClubId : match.awayClubId;
}

export function simulatePenaltyShootout(input: PenaltyShootoutInput): PenaltyShootoutResult {
  // Sort by shooting, excluding goalkeepers unless fewer than five outfield takers.
  // Five kicks each, alternate home/away. Stop early when the remaining kicks
  // cannot change the result. Then sudden death, one kick each, until different.
  // Each kick emits penalty_shootout_goal or penalty_shootout_miss with
  // shootoutKick, minute: input.minute ?? 120, clubId, playerId, and detail.
  // Finish with penalty_shootout_end and a readable detail string.
}
```

Implementation rules:
- `scoreChance = clamp(0.55 + shooting/500 - goalkeeper/600 + morale/1200, 0.35, 0.92)`.
- The attacker list is the active outfield players sorted by shooting descending; keep cycling if the shootout reaches sudden death. A goalkeeper may take a kick only after all outfield players.
- Early clinch: after each kick, if one side's score is greater than the other side's score plus the number of remaining kicks for the other side, stop.
- Sudden death: after 5 kicks each and a tie, take one kick each per round; stop when scores differ.
- Emit `penalty_shootout_end` with `detail: '<winner name> win <home>-<away> on penalties'` and `clubId: winnerClubId`.
- `winnerClubId` must always be one of the two clubs.

- [ ] **Step 4: Extend `simulateMatch` for knockout ties**

Add to `MatchSimulationInput`:

```ts
knockout?: import('./knockout').KnockoutContext;
```

After the 90th minute:
- Compute `aggregate = { home: knockout.aggregateBefore.home + homeScore, away: knockout.aggregateBefore.away + awayScore }`.
- If `knockout.mustProduceWinner` and `shouldPlayExtraTime(aggregate)`, simulate minutes 91–120 with the same active/bench state, adding `note` at 90 (`'End of 90 minutes'`), `extra_time_start` at 90, `extra_time_end` at 120, and using the same goal/card/injury logic. Set `duration = 120`.
- After extra time, if the aggregate is still level, call `simulatePenaltyShootout` with the active players, append its events, set `homePenaltyScore`/`awayPenaltyScore`, and set `duration = 120`.
- If aggregate is not level after 90, do not play extra time. For a first leg, `mustProduceWinner` is false and a draw is allowed.
- Emit a final `full_time` event after the last whistle (90 or 120). For a shootout, place `full_time` after `penalty_shootout_end`.
- The match winner is available through `getMatchWinner(match)`; do not add a separate `winnerClubId` field to `Match`.

- [ ] **Step 5: Add the knockout engine test**

Append to `src/sim/match/engine.test.ts`:

```ts
it('always produces a winner in knockout matches', () => {
  for (let i = 0; i < 40; i += 1) {
    const base = input(`knockout-${i}`);
    const result = simulateMatch({
      ...base,
      knockout: { aggregateBefore: { home: 0, away: 0 }, mustProduceWinner: true },
    });
    expect(getMatchWinner(result.match)).toMatch(/^club:/);
    expect(result.match.duration === 90 || result.match.duration === 120).toBe(true);
    if (result.match.homePenaltyScore !== null) {
      expect(result.match.homePenaltyScore).not.toBe(result.match.awayPenaltyScore);
    }
  }
});
```

Import `getMatchWinner` in the test.

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run test -- src/sim/match/knockout.test.ts src/sim/match/engine.test.ts src/sim/match/engine.edge.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/sim/match/knockout.ts src/sim/match/knockout.test.ts src/sim/match/engine.ts src/sim/match/engine.test.ts
git commit -m "feat: add extra time and penalty shootouts"
```

### Task 16: Standings and match application

**Files:**
- Create: `src/sim/season/standings.ts`, `src/sim/season/standings.test.ts`, `src/sim/season/apply.ts`, `src/sim/season/apply.test.ts`
- Test: the two new test files

**Interfaces:**
- Consumes: `Standing`, `Fixture`, `Match`, `GameState`; `MatchSimulationResult`.
- Produces: `createStandings(competitionId, clubIds)`, `applyResultToStandings(standings, fixture, match)`, `sortStandings(standings)`, `applyMatchResult(state, fixture, result)`.

- [ ] **Step 1: Write the failing standings tests**

`src/sim/season/standings.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeFixture, makeMatch } from '../../test/fixtures';
import { applyResultToStandings, createStandings, sortStandings } from './standings';

describe('standings', () => {
  it('awards points, goals, and form', () => {
    const start = createStandings('competition:eng-premier-league', ['club:a', 'club:b', 'club:c']);
    const fixture = makeFixture({ homeClubId: 'club:a', awayClubId: 'club:b', competitionId: 'competition:eng-premier-league' });
    const match = makeMatch({ homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    const next = applyResultToStandings(start, fixture, match);
    const a = next.find((row) => row.clubId === 'club:a')!;
    const b = next.find((row) => row.clubId === 'club:b')!;
    expect(a).toMatchObject({ played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 2, goalsAgainst: 1, points: 3 });
    expect(b).toMatchObject({ played: 1, won: 0, drawn: 0, lost: 1, goalsFor: 1, goalsAgainst: 2, points: 0 });
    expect(a.form).toEqual(['W']);
    expect(b.form).toEqual(['L']);
  });

  it('sorts by points, goal difference, then goals scored', () => {
    const rows = [
      { competitionId: 'c', clubId: 'club:c', played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 1, goalsAgainst: 0, points: 3, form: [] },
      { competitionId: 'c', clubId: 'club:a', played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 3, goalsAgainst: 1, points: 3, form: [] },
      { competitionId: 'c', clubId: 'club:b', played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 2, goalsAgainst: 0, points: 3, form: [] },
    ];
    expect(sortStandings(rows).map((row) => row.clubId)).toEqual(['club:a', 'club:b', 'club:c']);
  });
});
```

- [ ] **Step 2: Implement `src/sim/season/standings.ts`**

```ts
import type { ClubId, CompetitionId, Fixture, FormResult, Match, Standing } from '../../domain/types';

export function createStandings(competitionId: CompetitionId, clubIds: ClubId[]): Standing[] {
  return clubIds.map((clubId) => ({
    competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  }));
}

export function sortStandings(standings: Standing[]): Standing[] {
  return [...standings].sort((a, b) => (
    b.points - a.points
    || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
    || b.goalsFor - a.goalsFor
    || a.clubId.localeCompare(b.clubId)
  ));
}

export function applyResultToStandings(standings: Standing[], fixture: Fixture, match: Match): Standing[] {
  return standings.map((row) => {
    if (row.clubId !== fixture.homeClubId && row.clubId !== fixture.awayClubId) return row;
    const isHome = row.clubId === fixture.homeClubId;
    const goalsFor = isHome ? match.homeScore : match.awayScore;
    const goalsAgainst = isHome ? match.awayScore : match.homeScore;
    const result: FormResult = goalsFor > goalsAgainst ? 'W' : goalsFor === goalsAgainst ? 'D' : 'L';
    return {
      ...row,
      played: row.played + 1,
      won: row.won + (result === 'W' ? 1 : 0),
      drawn: row.drawn + (result === 'D' ? 1 : 0),
      lost: row.lost + (result === 'L' ? 1 : 0),
      goalsFor: row.goalsFor + goalsFor,
      goalsAgainst: row.goalsAgainst + goalsAgainst,
      points: row.points + (result === 'W' ? 3 : result === 'D' ? 1 : 0),
      form: [...row.form, result].slice(-5),
    };
  });
}
```

- [ ] **Step 3: Write the failing apply tests**

`src/sim/season/apply.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeFixture, makeGameState, makeMatch, makeReferee, makeSeason } from '../../test/fixtures';
import { applyMatchResult } from './apply';

describe('applyMatchResult', () => {
  it('updates the fixture, match map, standings, players, and referee', () => {
    const fixture = makeFixture({ id: 'fixture:1', homeClubId: 'club:a', awayClubId: 'club:b', competitionId: 'competition:eng-premier-league', week: 1, date: '2025-08-09' });
    const season = makeSeason({ id: 'season:2025-26', currentWeek: 1, fixtures: [fixture], standings: { 'competition:eng-premier-league': [] } });
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    const match = makeMatch({ id: 'match:1', fixtureId: fixture.id, homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    const referee = makeReferee({ id: 'referee:1', matches: 1 });
    applyMatchResult(game, fixture, { match, playerUpdates: {}, refereeUpdate: referee });
    expect(fixture.status).toBe('completed');
    expect(fixture.matchId).toBe('match:1');
    expect(season.matches['match:1']).toEqual(match);
    expect(game.referees['referee:1']).toEqual(referee);
  });
});
```

- [ ] **Step 4: Implement `src/sim/season/apply.ts`**

```ts
import type { Fixture, GameState } from '../../domain/types';
import type { MatchSimulationResult } from '../match/engine';
import { applyResultToStandings } from './standings';

export function applyMatchResult(state: GameState, fixture: Fixture, result: MatchSimulationResult): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  season.matches[result.match.id] = result.match;

  fixture.status = 'completed';
  fixture.homeScore = result.match.homeScore;
  fixture.awayScore = result.match.awayScore;
  fixture.matchId = result.match.id;

  if (fixture.stage === null || fixture.stage === 'league_phase') {
    const current = season.standings[fixture.competitionId];
    if (current) {
      season.standings[fixture.competitionId] = applyResultToStandings(current, fixture, result.match);
    }
  }

  for (const [id, player] of Object.entries(result.playerUpdates)) state.players[id] = player;
  state.referees[result.refereeUpdate.id] = result.refereeUpdate;
  state.updatedAt = new Date().toISOString();
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npm run test -- src/sim/season/standings.test.ts src/sim/season/apply.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add src/sim/season/standings.ts src/sim/season/standings.test.ts src/sim/season/apply.ts src/sim/season/apply.test.ts
git commit -m "feat: update standings and apply match results"
```

---

### Task 17: Week loop and UEFA knockout progression

**Files:**
- Create: `src/sim/season/continentalProgression.ts`, `src/sim/season/continentalProgression.test.ts`, `src/sim/season/advance.ts`, `src/sim/season/advance.test.ts`
- Test: the two new test files

**Interfaces:**
- Consumes: all match and generation modules; `applyMatchResult`; `getMatchWinner`; `aggregateBeforeSecondLeg`; `selectReferee`; `getClubPlayers`, `getClubStaff`, `currentSeason`.
- Produces: `simulateFixture(state, fixture, rng)`, `advanceWeek(state)`, `advanceContinentalStages(state, rng)`, `getLeaguePhaseRanking(season, competitionId)`, `generatePlayoffRound(state, competitionId, rng)`, `generateRoundOf16`, `generateQuarterFinals`, `generateSemiFinals`, `generateFinal`, `getTieWinner`.

- [ ] **Step 1: Write the failing continental progression test**

`src/sim/season/continentalProgression.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeGameState, makeMatch, makeSeason, makeStanding } from '../../test/fixtures';
import { createRng } from '../rng';
import { advanceContinentalStages, generatePlayoffRound, generateRoundOf16, getLeaguePhaseRanking, getTieWinner } from './continentalProgression';

const UCL = 'competition:uefa-champions-league';
const clubIds = Array.from({ length: 36 }, (_, i) => `club:ucl-${i}`);

function baseSeason() {
  return makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 17,
    continentalStages: { [UCL]: 'league_phase' },
    standings: {
      [UCL]: clubIds.map((clubId, index) => makeStanding({
        competitionId: UCL,
        clubId,
        points: 100 - index,
        goalsFor: 100 - index,
      })),
    },
  });
}

describe('continental progression', () => {
  it('ranks the league phase and creates the play-off round', () => {
    const season = baseSeason();
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    expect(getLeaguePhaseRanking(season, UCL)[0].clubId).toBe('club:ucl-0');
    const fixtures = generatePlayoffRound(game, UCL, createRng('playoff'));
    expect(fixtures).toHaveLength(16);
    expect(new Set(fixtures.map((f) => f.round)).size).toBe(8);
    expect(fixtures.filter((f) => f.leg === 1)).toHaveLength(8);
    expect(fixtures.filter((f) => f.leg === 2)).toHaveLength(8);
    expect(season.continentalStages[UCL]).toBe('playoff');
  });

  it('creates the round of 16 from the top eight and play-off winners', () => {
    const season = baseSeason();
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    const playoffs = generatePlayoffRound(game, UCL, createRng('playoff-2'));
    for (const tie of new Set(playoffs.map((f) => f.round))) {
      const legs = playoffs.filter((f) => f.round === tie).sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0));
      const first = legs[0];
      const second = legs[1];
      const firstMatch = makeMatch({ id: `match:first:${tie}`, fixtureId: first.id, homeClubId: first.homeClubId, awayClubId: first.awayClubId, homeScore: 2, awayScore: 0 });
      const secondMatch = makeMatch({ id: `match:second:${tie}`, fixtureId: second.id, homeClubId: second.homeClubId, awayClubId: second.awayClubId, homeScore: 0, awayScore: 1 });
      first.status = 'completed'; first.matchId = firstMatch.id;
      second.status = 'completed'; second.matchId = secondMatch.id;
      season.matches[firstMatch.id] = firstMatch;
      season.matches[secondMatch.id] = secondMatch;
    }
    const r16 = generateRoundOf16(game, UCL, createRng('r16'));
    expect(r16).toHaveLength(16);
    expect(season.continentalStages[UCL]).toBe('round_of_16');
  });

  it('advances every stage at the scheduled week', () => {
    const season = baseSeason();
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    advanceContinentalStages(game);
    expect(season.continentalStages[UCL]).toBe('playoff');
  });
});
```

- [ ] **Step 2: Implement `src/sim/season/continentalProgression.ts`**

Core rules:

- `getLeaguePhaseRanking` returns `sortStandings(season.standings[competitionId] ?? [])`.
- `generatePlayoffRound`: require 36 rows. Pair rank 9 with 24, 10 with 23, …, 16 with 17. First leg at the worse-ranked club in week 19; second leg at the better-ranked club in week 20. Both legs use the same European day (alternate ties between Tuesday and Wednesday). `stage: 'playoff'`, `leg: 1 | 2`, `round: tieIndex + 1`, stable IDs. Set stage to `playoff`.
- `getTieWinner(season, competitionId, stage, round)`: find legs 1 and 2; if either match is missing return null. Aggregate `firstLeg.homeScore + secondLeg.awayScore` vs `firstLeg.awayScore + secondLeg.homeScore`; if level, return `getMatchWinner(secondLegMatch)`. For a single fixture (`leg === null`), return `getMatchWinner(match)`.
- `generateRoundOf16`: top 8 from league phase; eight play-off winners; rank winners by league phase rank descending (worst first), pair top 1 with the worst winner, top 2 with the next, etc. First leg at the winner’s ground in week 22; second leg at the top-eight club in week 23. `stage: 'round_of_16'`, `round: tieIndex + 1`.
- `generateQuarterFinals`: eight R16 winners, pair best remaining vs worst remaining by league phase rank. Weeks 25 and 26.
- `generateSemiFinals`: four QF winners, same pairing. Weeks 29 and 30.
- `generateFinal`: two SF winners; one match in week 33, Wednesday, at the better-ranked club; `stage: 'final'`, `leg: null`, `round: 1`.
- `advanceContinentalStages(state)`: for both UCL and UEL, read the stage and current week. At week 17/`league_phase` → play-off; week 20/`playoff` → R16; week 23/`round_of_16` → QF; week 26/`quarter_final` → SF; week 30/`semi_final` → final; week 33/`final` → `complete`. Do nothing for other weeks. The final fixture is played before the stage is marked complete because `advanceWeek` applies results first.
- `makeTieFixture` helper: ID `fixture:${season.id}:${competitionId}:${stage}:${round}:${leg}:${homeClubId}:${awayClubId}`, date from `getEuropeanDate(season.year, week, day)`, status scheduled, null scores/match, stage, leg.

- [ ] **Step 3: Write the failing week-loop test**

`src/sim/season/advance.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { createRng } from '../rng';
import { generateRoundRobin } from '../schedule/roundRobin';
import { getWeekDate } from '../schedule/calendar';
import { makeCompetition, makeFixture, makeGameState, makeSeason } from '../../test/fixtures';
import { createStandings } from './standings';
import { advanceWeek } from './advance';

const clubs = loadClubs().slice(0, 4);
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function makeMiniGame() {
  const players = Object.fromEntries(clubs.flatMap((club) => generateSquad({
    club,
    countries,
    namePools,
    rng: createRng(`mini:${club.id}`),
    seasonYear: 2025,
  }).map((player) => [player.id, player])));
  const staff = Object.fromEntries(clubs.flatMap((club) => generateClubStaff({
    club,
    countries,
    namePools,
    rng: createRng(`mini-staff:${club.id}`),
    seasonYear: 2025,
  }).map((member) => [member.id, member])));
  const referees = Object.fromEntries(generateReferees(60, { countries, namePools, rng: createRng('mini-refs') }).map((referee) => [referee.id, referee]));
  const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 4, tier: 1, type: 'league' });
  const clubIds = clubs.map((club) => club.id);
  const clubMap = Object.fromEntries(clubs.map((club) => [club.id, { ...club, competitionId: competition.id }]));
  const rounds = generateRoundRobin(clubIds, createRng('mini-fixtures'));
  const fixtures = rounds.map((pairs, index) => makeFixture({
    id: `fixture:mini:${index + 1}`,
    seasonId: 'season:2025-26',
    competitionId: competition.id,
    week: index + 1,
    round: index + 1,
    date: getWeekDate(2025, index + 1, 'weekend'),
    homeClubId: pairs[0].homeClubId,
    awayClubId: pairs[0].awayClubId,
  }));
  // One fixture per round is enough for the loop test; the other pair is ignored.
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    competitionClubs: { [competition.id]: clubIds },
    fixtures,
    standings: { [competition.id]: createStandings(competition.id, clubIds) },
  });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: clubMap,
    players,
    staff,
    referees,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('advanceWeek', () => {
  it('simulates every scheduled fixture, updates the table, and increments the week', () => {
    const game = makeMiniGame();
    advanceWeek(game);
    const season = game.seasons[0];
    expect(season.fixtures.filter((f) => f.week === 1).every((f) => f.status === 'completed')).toBe(true);
    expect(Object.keys(season.matches)).toHaveLength(1);
    expect(season.currentWeek).toBe(2);
    expect(season.standings['competition:mini'].reduce((sum, row) => sum + row.played, 0)).toBe(2);
  });

  it('moves to the off-season after week 34', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    season.currentWeek = 34;
    season.fixtures = [makeFixture({
      id: 'fixture:final-week',
      seasonId: season.id,
      competitionId: 'competition:mini',
      week: 34,
      round: 1,
      date: getWeekDate(2025, 34, 'weekend'),
      homeClubId: clubs[0].id,
      awayClubId: clubs[1].id,
    })];
    advanceWeek(game);
    expect(season.phase).toBe('offseason');
    expect(season.offseasonWeek).toBe(0);
  });

  it('is deterministic', () => {
    const a = makeMiniGame();
    const b = structuredClone(a);
    advanceWeek(a);
    advanceWeek(b);
    expect(a.seasons[0].matches).toEqual(b.seasons[0].matches);
  });
});
```

- [ ] **Step 4: Implement `src/sim/season/advance.ts`**

Key rules:

- Import `currentSeason` from `../../domain/selectors`; it returns the season whose id equals `state.currentSeasonId` and throws if missing.
- `simulateFixture`:
  - Resolve clubs; get active players with `getClubPlayers`; staff with `getClubStaff`; select a referee with `selectReferee(Object.values(state.referees), rng)`.
  - Build knockout context when `fixture.stage` is not null and not `league_phase`:
    - `leg === 2`: find the matching first leg (`competitionId`, `stage`, `round`, `leg === 1`), require its match, and pass `aggregateBeforeSecondLeg(firstMatch, fixture.homeClubId)` with `mustProduceWinner: true`.
    - `leg === null`: pass `{ aggregateBefore: { home: 0, away: 0 }, mustProduceWinner: true }`.
    - `leg === 1`: no context.
  - Call `simulateMatch`.
- `advanceWeek`:
  - Guard `phase === 'regular'` and `currentWeek` between 1 and 34.
  - Sort scheduled fixtures for the current week by date, then fixture id. Simulate each with a keyed RNG: `createRng(`${state.seed}:${fixture.id}`)`.
  - Apply each result; collect played player IDs from `match.playerRatings`.
  - Recover players: injuries lose a week after the occurrence week; suspensions decrement only for players who did not play and whose club had a fixture; non-players gain 8 fitness; form/morale move toward 50.
  - Call `advanceContinentalStages(state)`.
  - If week 34: `season.phase = 'offseason'; season.offseasonWeek = 0`. Otherwise increment `currentWeek`.
  - Set `state.updatedAt`.
- Do not simulate a fixture whose status is already completed.
- Do not mutate `fixture` objects before simulation; `applyMatchResult` marks them completed.

- [ ] **Step 5: Run tests and typecheck**

Run: `npm run test -- src/sim/season/continentalProgression.test.ts src/sim/season/advance.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add src/sim/season/continentalProgression.ts src/sim/season/continentalProgression.test.ts src/sim/season/advance.ts src/sim/season/advance.test.ts
git commit -m "feat: advance weeks and UEFA knockout rounds"
```

### Task 18: AI transfers and free agents

**Files:**
- Create: `src/sim/transfers/ai.ts`, `src/sim/transfers/ai.test.ts`
- Modify: `src/sim/season/advance.ts`, `src/sim/season/advance.test.ts`
- Test: `src/sim/transfers/ai.test.ts`, `src/sim/season/advance.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Player`, `Staff`, `Transfer`; `getClubPlayers`, `getClubPayroll`, `currentSeason`; `getOverallRating`; `Rng`.
- Produces: `runTransferWeek(input): Transfer[]`, `releasePlayer(state, playerId): void`, `runStaffMarket(state, rng, window): Transfer[]`.

- [ ] **Step 1: Write the failing transfer tests**

`src/sim/transfers/ai.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { createRng } from '../rng';
import { runTransferWeek } from './ai';

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const clubA = makeClub({ id: 'club:a', name: 'A', competitionId: competition.id, transferBudget: 10_000_000, wageBudget: 10_000_000 });
const clubB = makeClub({ id: 'club:b', name: 'B', competitionId: competition.id, transferBudget: 10_000_000, wageBudget: 10_000_000 });

function squad(clubId: string, count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => makePlayer({
    id: `player:${prefix}-${index}`,
    clubId,
    position: index < 2 ? 'GK' : index % 3 === 0 ? 'CB' : index % 3 === 1 ? 'CM' : 'ST',
    value: 1_000_000,
    salary: 100_000,
    contractUntilSeason: 2028,
  }));
}

function gameWith(countA: number, countB: number, freeAgents = 0) {
  const a = squad(clubA.id, countA, 'a');
  const b = squad(clubB.id, countB, 'b');
  const free = Array.from({ length: freeAgents }, (_, index) => makePlayer({
    id: `player:free-${index}`,
    clubId: null,
    position: 'ST',
    value: 500_000,
    salary: 50_000,
    contractUntilSeason: 2028,
  }));
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
    freeAgentPlayerIds: free.map((player) => player.id),
  });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [clubA.id]: structuredClone(clubA), [clubB.id]: structuredClone(clubB) },
    players: Object.fromEntries([...a, ...b, ...free].map((player) => [player.id, player])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('runTransferWeek', () => {
  it('signs a free agent for a club below the 22-player floor without going negative', () => {
    const game = gameWith(21, 22, 1);
    const transfers = runTransferWeek({ state: game, window: 'midseason', week: 18, rng: createRng('transfer-1') });
    const aPlayers = Object.values(game.players).filter((player) => player.clubId === clubA.id);
    expect(aPlayers.length).toBeGreaterThanOrEqual(22);
    expect(game.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(Object.values(game.players).filter((player) => player.clubId === null)).toHaveLength(0);
    expect(transfers.some((transfer) => transfer.playerId && transfer.toClubId === clubA.id)).toBe(true);
  });

  it('releases a surplus player down to 26 and never lets a club go negative', () => {
    const game = gameWith(27, 22, 0);
    const transfers = runTransferWeek({ state: game, window: 'offseason', week: 1, rng: createRng('transfer-2') });
    expect(Object.values(game.players).filter((player) => player.clubId === clubA.id).length).toBeLessThanOrEqual(26);
    expect(game.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(transfers.some((transfer) => transfer.toClubId === null)).toBe(true);
  });

  it('does not spend more than the budget and is deterministic', () => {
    const a = gameWith(21, 22, 1);
    const b = structuredClone(a);
    a.clubs[clubA.id] = { ...a.clubs[clubA.id], transferBudget: 0 };
    b.clubs[clubA.id] = { ...b.clubs[clubA.id], transferBudget: 0 };
    runTransferWeek({ state: a, window: 'midseason', week: 18, rng: createRng('transfer-3') });
    runTransferWeek({ state: b, window: 'midseason', week: 18, rng: createRng('transfer-3') });
    expect(a.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(a.seasons[0].transfers).toEqual(b.seasons[0].transfers);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -- src/sim/transfers/ai.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/sim/transfers/ai.ts`**

```ts
export interface TransferWeekInput {
  state: GameState;
  window: TransferWindow;
  week: number;
  rng: Rng;
}

export function runTransferWeek(input: TransferWeekInput): Transfer[];
export function releasePlayer(state: GameState, playerId: PlayerId): void;
export function runStaffMarket(state: GameState, rng: Rng, window: TransferWindow): Transfer[];
```

Rules for `runTransferWeek`:

- Resolve the current season with `currentSeason`. For `midseason`, return `[]` unless `week` is 18–21. For `offseason`, the caller runs it for off-season weeks 1–8.
- Shuffle club IDs with `input.rng` so the order is deterministic.
- For each club:
  - `squad = getClubPlayers(state.players, club.id)`.
  - If `squad.length > 26`, release the lowest-rated player (`releasePlayer`) and continue.
  - Decide `actions = squad.length < 22 ? 1 : input.rng.chance(0.35) ? 1 : 0`. Do not make more than one transfer per club per week. This keeps the simulation fast and budgets stable.
  - If `actions === 0`, continue.
- Position need: compare counts per group (`GK`, `DEF`, `MID`, `FWD`) against `SQUAD_POSITION_QUOTA`; choose the group with the largest deficit. A club below 22 always signs the best available player regardless of group; otherwise target the deficit group.
- Candidates:
  - Free agents from `season.freeAgentPlayerIds` where `clubId === null`, `retired === false`.
  - Players at other clubs where the seller has more than 22 players.
- Filter candidates by `value <= club.transferBudget` (free agents have fee 0), position fit, age ≤ 31, and wage room: `getClubPayroll(state.players, club.id) + newSalary <= club.wageBudget`.
- Score = `getOverallRating(player) * 0.65 + attributes.potential * 0.15 - age * 0.6 + groupNeedBonus`.
- Fee = free agent ? 0 : `Math.round(player.value * (0.9 + rng.next() * 0.35))`. Seller accepts if `fee >= player.value * 0.85`; buyer must afford the fee.
- New salary = `Math.round(player.salary * (1.05 + rng.next() * 0.2))`; player accepts if the buying club's reputation is at least the selling club's reputation minus 8, or the contract is expiring, and the salary is at least the current salary.
- On success:
  - Remove the player from the seller by reassigning `clubId` to the buyer; do not duplicate the player in the map.
  - Set `contractUntilSeason = season.year + 2 + rng.int(0, 2)` and `salary = newSalary`.
  - Adjust buyer/seller `transferBudget`; clamp both to `>= 0`.
  - Push `PlayerTransferHistory` and a `Transfer` record with the correct window/week.
  - Every transfer gets a unique ID: `transfer:${season.id}:${week}:${playerId ?? staffId}:${toClubId ?? 'free'}`. When a player moves twice in one week, append `:${rng.int(1, 1_000_000)}` if the ID already exists. Push each `Transfer` exactly once to `season.transfers` and return the same objects.
  - Remove the player from `season.freeAgentPlayerIds` if it was a free agent.
- `releasePlayer`: set `clubId = null`, keep `retired` unchanged, add the ID to `season.freeAgentPlayerIds` without duplicates, and create a `Transfer` with `fromClubId` set, `toClubId: null`, `fee: 0`, `salary: 0`.
- `runStaffMarket`:
  - For each club, find the head coach and assistant. If a role is missing, sign the best free agent staff member with that role from `season.freeAgentStaffIds`; if none exists, skip.
  - Record a `Transfer` with `type: 'staff'`, `fromClubId: null`, `toClubId` the club, `fee: 0`, `salary` the staff salary.
  - In the off-season, with 8% probability per club, replace the head coach with a free agent head coach; move the old coach to `freeAgentStaffIds` and record both transfers. In midseason, only replace a head coach if the club is in the bottom three of its domestic table and the RNG succeeds with 2% probability.
  - Never assign one staff member to two clubs.

- [ ] **Step 4: Integrate the midseason window into `advanceWeek`**

In `src/sim/season/advance.ts`, after all matches and player recovery for the week:

```ts
if (season.currentWeek >= 18 && season.currentWeek <= 21) {
  runTransferWeek({
    state,
    window: 'midseason',
    week: season.currentWeek,
    rng: createRng(`${state.seed}:transfers:${season.currentWeek}`),
  });
}
```

Run staff market once in the same window with a derived RNG. Do this before incrementing `currentWeek`.

- [ ] **Step 5: Extend the week-loop test**

Append to `src/sim/season/advance.test.ts`:

```ts
it('opens the midseason transfer window in weeks 18–21', () => {
  const game = makeMiniGame();
  const season = game.seasons[0];
  season.currentWeek = 18;
  season.fixtures = [];
  advanceWeek(game);
  expect(season.currentWeek).toBe(19);
  expect(season.phase).toBe('regular');
});
```

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run test -- src/sim/transfers/ai.test.ts src/sim/season/advance.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/sim/transfers src/sim/season/advance.ts src/sim/season/advance.test.ts
git commit -m "feat: add AI transfers and free-agent signings"
```

### Task 19: Promotion, relegation, and play-offs

**Files:**
- Create: `src/sim/season/promotion.ts`, `src/sim/season/promotion.test.ts`
- Test: `src/sim/season/promotion.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Fixture`, `Standing`, `ClubId`; `sortStandings`; `simulateFixture`; `applyMatchResult`; `getMatchWinner`; `getWeekDate`; `PROMOTION_RELEGATION_COUNT`.
- Produces: `DOMESTIC_PAIRS`, `getFinalStandings(season, competitionId)`, `generatePromotionSemifinals(state, competitionId)`, `generatePromotionFinal(state, competitionId)`, `simulatePromotionPlayoffs(state, rng, pairs?)`, `getPromotionPlayoffWinner(state, competitionId)`, `applyPromotionRelegation(state, pairs?)`.

- [ ] **Step 1: Write the failing promotion tests**

`src/sim/season/promotion.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makeSeason, makeStanding } from '../../test/fixtures';
import {
  applyPromotionRelegation,
  generatePromotionFinal,
  generatePromotionSemifinals,
  getPromotionPlayoffWinner,
} from './promotion';

const top = makeCompetition({ id: 'competition:top', name: 'Top', shortName: 'TOP', teamCount: 6, tier: 1, type: 'league' });
const second = makeCompetition({ id: 'competition:second', name: 'Second', shortName: 'SEC', teamCount: 6, tier: 2, type: 'league' });
const topClubs = Array.from({ length: 6 }, (_, i) => makeClub({ id: `club:top-${i}`, name: `Top ${i}`, competitionId: top.id, tier: 1 }));
const secondClubs = Array.from({ length: 6 }, (_, i) => makeClub({ id: `club:second-${i}`, name: `Second ${i}`, competitionId: second.id, tier: 2 }));

function miniGame() {
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [top.id]: topClubs.map((c) => c.id), [second.id]: secondClubs.map((c) => c.id) },
    standings: {
      [top.id]: topClubs.map((club, index) => makeStanding({ competitionId: top.id, clubId: club.id, points: 60 - index })),
      [second.id]: secondClubs.map((club, index) => makeStanding({ competitionId: second.id, clubId: club.id, points: 60 - index })),
    },
  });
  return makeGameState({
    competitions: { [top.id]: top, [second.id]: second },
    clubs: Object.fromEntries([...topClubs, ...secondClubs].map((club) => [club.id, structuredClone(club)])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('promotion and relegation', () => {
  it('creates two semifinals from positions 3–6', () => {
    const game = miniGame();
    const fixtures = generatePromotionSemifinals(game, second.id);
    expect(fixtures).toHaveLength(2);
    expect(fixtures.map((f) => [f.homeClubId, f.awayClubId])).toEqual([
      ['club:second-2', 'club:second-5'],
      ['club:second-3', 'club:second-4'],
    ]);
    expect(fixtures.every((f) => f.week === 35 && f.stage === 'playoff' && f.leg === null)).toBe(true);
  });

  it('creates a final from the semifinal winners and promotes the winner', () => {
    const game = miniGame();
    const season = game.seasons[0];
    const semis = generatePromotionSemifinals(game, second.id);
    for (const semi of semis) {
      const match = makeMatch({
        id: `match:${semi.id}`,
        fixtureId: semi.id,
        homeClubId: semi.homeClubId,
        awayClubId: semi.awayClubId,
        homeScore: 2,
        awayScore: 0,
      });
      semi.status = 'completed';
      semi.matchId = match.id;
      season.matches[match.id] = match;
    }
    const final = generatePromotionFinal(game, second.id)!;
    expect(final).toBeTruthy();
    expect(final.stage).toBe('playoff');
    expect([final.homeClubId, final.awayClubId].every((id) => ['club:second-2', 'club:second-3'].includes(id))).toBe(true);

    const finalMatch = makeMatch({ id: 'match:final', fixtureId: final.id, homeClubId: final.homeClubId, awayClubId: final.awayClubId, homeScore: 1, awayScore: 0 });
    final.status = 'completed';
    final.matchId = finalMatch.id;
    season.matches[finalMatch.id] = finalMatch;
    expect(getPromotionPlayoffWinner(game, second.id)).toBe(final.homeClubId);

    applyPromotionRelegation(game, [[top.id, second.id]]);
    expect(game.competitions[top.id]).toBeDefined();
    // The finished season keeps its historical participant list.
    expect(season.competitionClubs[top.id]).toEqual(topClubs.map((club) => club.id));
    expect(season.competitionClubs[second.id]).toEqual(secondClubs.map((club) => club.id));
    // Current club membership moves instead.
    expect(game.clubs['club:second-0'].competitionId).toBe(top.id);
    expect(game.clubs['club:second-0'].tier).toBe(1);
    expect(game.clubs['club:second-1'].competitionId).toBe(top.id);
    expect(game.clubs[final.homeClubId].competitionId).toBe(top.id);
    expect(game.clubs['club:top-3'].competitionId).toBe(second.id);
    expect(game.clubs['club:top-3'].tier).toBe(2);
    // Tier 2 is the floor: no bottom-three second-division club moves down.
    for (const clubId of ['club:second-3', 'club:second-4', 'club:second-5']) {
      expect(game.clubs[clubId].tier).toBe(2);
      expect(game.clubs[clubId].competitionId).toBe(second.id);
    }
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -- src/sim/season/promotion.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/sim/season/promotion.ts`**

Rules:

- `DOMESTIC_PAIRS` is the five fixed pairs:
  - `eng-premier-league` ↔ `eng-championship`
  - `esp-la-liga` ↔ `esp-laliga-hypermotion`
  - `ita-serie-a` ↔ `ita-serie-b`
  - `ger-bundesliga` ↔ `ger-2-bundesliga`
  - `fra-ligue-1` ↔ `fra-ligue-2`
- `getFinalStandings` returns `sortStandings(season.standings[competitionId] ?? [])`.
- `generatePromotionSemifinals`:
  - Require a tier-2 competition with at least six rows.
  - Semi 1: 3rd home vs 6th; semi 2: 4th home vs 5th.
  - Week 35, date `getWeekDate(season.year, 35, 'midweek')`, `stage: 'playoff'`, `round: 1 | 2`, `leg: null`.
  - Append to `season.fixtures` and return the new fixtures. Do not duplicate if already present.
- `generatePromotionFinal`:
  - Find the two semifinal fixtures and their matches; winners via `getMatchWinner`.
  - Home is the finalist with the better final-table position; week 36, Saturday, `stage: 'playoff'`, `round: 3`, `leg: null`.
  - Append and return the final, or `null` when the semis are not complete.
- `simulatePromotionPlayoffs(state, rng, pairs = DOMESTIC_PAIRS)`:
  - For each supplied pair, resolve the second-division competition. Generate semis if absent, simulate each scheduled semi with `simulateFixture` and a keyed RNG, apply the result.
  - Then generate the final if absent, simulate it, apply the result.
  - Because `stage === 'playoff'` and `leg === null`, `simulateFixture` supplies `mustProduceWinner: true` and a 0–0 aggregate; draws go to extra time and penalties.
- `getPromotionPlayoffWinner`: find the round-3 playoff fixture, read its match, and return `getMatchWinner(match)`.
- `applyPromotionRelegation(state, pairs = DOMESTIC_PAIRS)`:
  - For each supplied pair, resolve both competitions; throw if either is missing. Read the final top and second tables.
  - Relegated = bottom 3 of the top league. Promoted = top 2 of the second league plus the play-off winner. Require exactly three unique promoted clubs.
  - Update each club’s `competitionId`, `tier`, `reputation` (±3, clamped 1–99), `transferBudget` (×0.8 or ×1.25, rounded, minimum 100,000), and append a `PromotionRecord` with the correct `type`.
  - Do **not** mutate the finished season’s `competitionClubs`; it is the historical participant list. The new season builds its own list from the updated club `competitionId` values in Task 21.
  - Never move a tier-2 bottom-three club down; tier 2 is the lowest simulated tier.
  - Validate that both final tables have `competition.teamCount` rows, the six moving clubs are distinct, and no club appears in two pairs. Throw otherwise.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run test -- src/sim/season/promotion.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/sim/season/promotion.ts src/sim/season/promotion.test.ts
git commit -m "feat: add promotion, relegation, and play-offs"
```

### Task 20: Player development, contracts, retirements, and youth intake

**Files:**
- Create: `src/sim/season/lifecycle.ts`, `src/sim/season/lifecycle.test.ts`
- Test: `src/sim/season/lifecycle.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Player`, `Staff`, `Club`; `getAge`; `getOverallRating`; `getClubPlayers`, `currentSeason`; `generateYouthPlayer`, `generateClubStaff`; `Rng`.
- Produces: `developPlayers(state, rng)`, `processContracts(state, rng)`, `processRetirements(state, rng)`, `processYouthIntake(state, rng)`, `ensureClubStaff(state, rng)`, `finalizeSeasonHistory(state)`.

- [ ] **Step 1: Write the failing lifecycle tests**

`src/sim/season/lifecycle.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { createRng, type Rng } from '../rng';
import { developPlayers, ensureClubStaff, finalizeSeasonHistory, processContracts, processRetirements, processYouthIntake } from './lifecycle';

function constantRng(value: number): Rng {
  return {
    next: () => value,
    int: (min, max) => Math.floor(value * (max - min + 1)) + min,
    chance: (probability) => value < probability,
    pick: (items) => items[0],
    shuffle: (items) => [...items],
    weighted: (items) => items[0].value,
  };
}

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const club = makeClub({ id: 'club:a', name: 'A', competitionId: competition.id, reputation: 60 });

function gameWith(players: ReturnType<typeof makePlayer>[], staff: ReturnType<typeof makeStaff>[] = []) {
  const season = makeSeason({ id: 'season:2025-26', year: 2025, competitionClubs: { [competition.id]: [club.id] } });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: structuredClone(club) },
    players: Object.fromEntries(players.map((player) => [player.id, player])),
    staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('lifecycle', () => {
  it('develops young players and declines old ones', () => {
    const young = makePlayer({ id: 'player:young', clubId: club.id, birthDate: '2007-01-01', attributes: { pace: 50, shooting: 50, passing: 50, dribbling: 50, defending: 50, physical: 50, goalkeeping: 5, potential: 92 } });
    const old = makePlayer({ id: 'player:old', clubId: club.id, birthDate: '1990-01-01', attributes: { pace: 80, shooting: 70, passing: 70, dribbling: 70, defending: 60, physical: 80, goalkeeping: 5, potential: 80 } });
    const game = gameWith([young, old]);
    developPlayers(game, createRng('develop'));
    const youngAfter = game.players['player:young'];
    const oldAfter = game.players['player:old'];
    const sum = (player: typeof young) => Object.entries(player.attributes).filter(([key]) => key !== 'potential').reduce((total, [, value]) => total + value, 0);
    expect(sum(youngAfter)).toBeGreaterThanOrEqual(sum(young));
    expect(oldAfter.attributes.pace).toBeLessThanOrEqual(old.attributes.pace);
    expect(youngAfter.value).toBeGreaterThan(0);
  });

  it('renews or releases expiring contracts and moves releases to free agency', () => {
    const expiring = makePlayer({ id: 'player:expiring', clubId: club.id, birthDate: '2000-01-01', contractUntilSeason: 2026, salary: 100_000 });
    const game = gameWith([expiring]);
    processContracts(game, constantRng(0.999));
    expect(game.players['player:expiring'].clubId).toBeNull();
    expect(game.seasons[0].freeAgentPlayerIds).toContain('player:expiring');
    expect(Object.values(game.players).every((player) => player.clubId === null || player.contractUntilSeason > 2026)).toBe(true);
  });

  it('retires old players and removes them from clubs', () => {
    const veteran = makePlayer({ id: 'player:veteran', clubId: club.id, birthDate: '1985-01-01' });
    const game = gameWith([veteran]);
    processRetirements(game, constantRng(0));
    expect(game.players['player:veteran'].retired).toBe(true);
    expect(game.players['player:veteran'].clubId).toBeNull();
  });

  it('fills squads to 22–26 and creates staff when missing', () => {
    const players = Array.from({ length: 21 }, (_, index) => makePlayer({ id: `player:${index}`, clubId: club.id, birthDate: '2002-01-01' }));
    const game = gameWith(players);
    processYouthIntake(game, createRng('youth'));
    const count = Object.values(game.players).filter((player) => player.clubId === club.id).length;
    expect(count).toBeGreaterThanOrEqual(22);
    expect(count).toBeLessThanOrEqual(26);
    ensureClubStaff(game, createRng('staff'));
    expect(Object.values(game.staff).filter((member) => member.clubId === club.id)).toHaveLength(2);
  });

  it('archives season stats into club history and resets the current stats', () => {
    const player = makePlayer({
      id: 'player:history',
      clubId: club.id,
      seasonStats: { appearances: 10, goals: 4, assists: 2, yellowCards: 1, redCards: 0, minutes: 900, ratingSum: 70 },
    });
    const game = gameWith([player]);
    finalizeSeasonHistory(game);
    expect(game.players['player:history'].clubHistory).toContainEqual(expect.objectContaining({ seasonId: 'season:2025-26', clubId: club.id, appearances: 10, goals: 4, assists: 2 }));
    expect(game.players['player:history'].seasonStats.appearances).toBe(0);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -- src/sim/season/lifecycle.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/sim/season/lifecycle.ts`**

Rules:

- `developPlayers`:
  - Age at `season.year + 1` July 1.
  - Age ≤ 23: each attribute except `potential` gains `rng.int(0, 3)`, scaled by `(potential - overall) / 40`, clamped 30–95. Increase potential by 0–2 up to 99.
  - Age 24–29: each attribute changes by `rng.int(-1, 1)`; do not reduce below 30.
  - Age ≥ 30: pace and physical lose `rng.int(1, 3)`; technical attributes may gain 0–1. Clamp 30–95.
  - Recompute `value` from overall, age, and club reputation; minimum €50,000. Keep salary until contracts are processed.
- `processContracts`:
  - A contract expires when `contractUntilSeason <= season.year + 1`.
  - For an expiring player, renew with a probability based on age and overall (young/high-rated more likely). A renewal sets `contractUntilSeason = season.year + 2 + rng.int(0, 2)` and raises salary by 10%.
  - Otherwise set `clubId = null` and add the player to `season.freeAgentPlayerIds` without duplicates.
  - Staff contracts follow the same rule; released staff go to `season.freeAgentStaffIds`.
  - Retired players are never renewed.
- `processRetirements`:
  - Outfield players retire with probability `min(0.95, (age - 33) * 0.15)` at age ≥ 34; at age ≥ 38 they always retire.
  - Staff retire at age ≥ 65.
  - Set `retired = true`, `clubId = null`, and remove them from the free-agent lists.
- `processYouthIntake`:
  - For each club, count active players. If count > 26, release the lowest-overall players to free agency until 26.
  - If count < 26, generate enough youth players to reach a target of `min(26, max(22, count + rng.int(1, 2)))`. Use `generateYouthPlayer` with a shared `existingIds` set so IDs never collide.
  - If a club is still below 22, generate additional youth until 22.
  - Youth players have `clubId` set to the club and `retired: false`.
- `ensureClubStaff`: for each club, if the head coach or assistant is missing, load countries/name pools with `loadCountries()` and `loadNamePools()`, generate a replacement with `generateClubStaff`, and assign the missing role. Ensure IDs are unique and no staff member is at two clubs.
- `finalizeSeasonHistory`: for each player with `appearances > 0`, append `{ seasonId, clubId, appearances, goals, assists }` to `clubHistory` (skip if `clubId` is null; replace an existing entry for the same season and club instead of duplicating it), then reset `seasonStats` to zero. Append the current season to each staff member’s `clubHistory` if not already present. Calling it twice for the same season must not duplicate entries or alter already-reset stats.
- All functions mutate `state` in place; tests use `structuredClone` when they need an independent copy.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run test -- src/sim/season/lifecycle.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/sim/season/lifecycle.ts src/sim/season/lifecycle.test.ts
git commit -m "feat: develop players and process off-season contracts"
```

### Task 21: Off-season orchestration and season rollover

**Files:**
- Create: `src/sim/season/offseason.ts`, `src/sim/season/offseason.test.ts`
- Modify: `src/sim/season/lifecycle.ts` only if `finalizeSeasonHistory` is not yet idempotent
- Test: `src/sim/season/offseason.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Transfer`; `currentSeason`, `getClubPayroll`; `advanceWeek` results; `simulatePromotionPlayoffs`, `applyPromotionRelegation`; `developPlayers`, `processContracts`, `processRetirements`, `processYouthIntake`, `ensureClubStaff`, `finalizeSeasonHistory`; `runTransferWeek`, `runStaffMarket`; `generateDomesticFixtures`; `initializeContinentalCompetitions`; `createRng`; `getAge`.
- Produces: `advanceOffseasonWeek(state): Transfer[]`, `startNextSeason(state): Season`, `fillSquadsFromFreeAgents(state): Transfer[]`, `rebuildClubBudgets(state): void`, `collectFreeAgents(state, season): void`.

- [ ] **Step 1: Write the failing off-season test**

`src/sim/season/offseason.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createNewGame } from '../generation/world';
import { getAge } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import { advanceOffseasonWeek, startNextSeason } from './offseason';

const TOP_SIZES: Record<string, number> = {
  'competition:eng-premier-league': 20,
  'competition:esp-la-liga': 20,
  'competition:ita-serie-a': 20,
  'competition:ger-bundesliga': 18,
  'competition:fra-ligue-1': 18,
};
const SECOND_SIZES: Record<string, number> = {
  'competition:eng-championship': 24,
  'competition:esp-laliga-hypermotion': 22,
  'competition:ita-serie-b': 20,
  'competition:ger-2-bundesliga': 18,
  'competition:fra-ligue-2': 18,
};

function setOffseason(game: ReturnType<typeof createNewGame>): void {
  const season = currentSeason(game);
  season.phase = 'offseason';
  season.offseasonWeek = 0;
}

describe('off-season and season rollover', () => {
  it('runs eight explicit off-season weeks and then starts a new season', () => {
    const game = createNewGame('offseason-rollover');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const oldPlayer = Object.values(game.players)[0];
    const oldAge = getAge(oldPlayer.birthDate, '2025-08-09');

    for (let week = 0; week < 8; week += 1) {
      advanceOffseasonWeek(game);
      expect(oldSeason.offseasonWeek).toBe(week + 1);
      expect(oldSeason.phase).toBe('offseason');
    }

    expect(oldSeason.fixtures.filter((fixture) => fixture.stage === 'playoff')).toHaveLength(15);
    expect(() => advanceOffseasonWeek(game)).toThrow(/start next season/i);

    const oldMatchCount = Object.keys(oldSeason.matches).length;
    const nextSeason = startNextSeason(game);

    expect(game.seasons).toHaveLength(2);
    expect(nextSeason.id).toBe('season:2026-27');
    expect(nextSeason.year).toBe(2026);
    expect(nextSeason.phase).toBe('regular');
    expect(nextSeason.currentWeek).toBe(1);
    expect(game.currentSeasonId).toBe(nextSeason.id);
    expect(game.seasons[0]).toBe(oldSeason);
    expect(Object.keys(oldSeason.matches)).toHaveLength(oldMatchCount);
    expect(getAge(oldPlayer.birthDate, '2026-08-09')).toBe(oldAge + 1);

    expect(nextSeason.fixtures).toHaveLength(4046);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === 'competition:uefa-champions-league')).toHaveLength(144);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === 'competition:uefa-europa-league')).toHaveLength(144);

    for (const [competitionId, size] of Object.entries(TOP_SIZES)) {
      expect(nextSeason.competitionClubs[competitionId]).toHaveLength(size);
    }
    for (const [competitionId, size] of Object.entries(SECOND_SIZES)) {
      expect(nextSeason.competitionClubs[competitionId]).toHaveLength(size);
    }
    expect(new Set([
      ...nextSeason.competitionClubs['competition:uefa-champions-league'],
      ...nextSeason.competitionClubs['competition:uefa-europa-league'],
    ]).size).toBe(72);

    const activePlayers = Object.values(game.players).filter((player) => !player.retired);
    const activeStaff = Object.values(game.staff).filter((member) => !member.retired);
    for (const club of Object.values(game.clubs)) {
      const squad = activePlayers.filter((player) => player.clubId === club.id);
      expect(squad.length).toBeGreaterThanOrEqual(22);
      expect(squad.length).toBeLessThanOrEqual(26);
      expect(activeStaff.filter((member) => member.clubId === club.id)).toHaveLength(2);
      expect(club.transferBudget).toBeGreaterThanOrEqual(0);
      expect(club.wageBudget).toBeGreaterThanOrEqual(getClubPayroll(game.players, club.id));
    }
    expect(Object.values(game.clubs).some((club) => club.promotionHistory.length > 0)).toBe(true);
    for (const id of nextSeason.freeAgentPlayerIds) {
      expect(game.players[id].clubId).toBeNull();
      expect(game.players[id].retired).toBe(false);
    }
  }, 120_000);
});
```

Import `getClubPayroll` alongside `currentSeason` in the test.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- src/sim/season/offseason.test.ts`
Expected: FAIL because `offseason.ts` does not exist.

- [ ] **Step 3: Implement `advanceOffseasonWeek` in `src/sim/season/offseason.ts`**

```ts
import type { GameState, Season, Transfer } from '../../domain/types';
import { OFFSEASON_WEEKS } from '../../domain/constants';
import { currentSeason } from '../../domain/selectors';
import { createRng } from '../rng';
import { simulatePromotionPlayoffs } from './promotion';
import { runStaffMarket, runTransferWeek } from '../transfers/ai';
import { finalizeSeasonHistory } from './lifecycle';

export function advanceOffseasonWeek(state: GameState): Transfer[] {
  const season = currentSeason(state);
  if (season.phase !== 'offseason') throw new Error('Cannot advance the off-season during the regular season');
  if (season.offseasonWeek >= OFFSEASON_WEEKS) {
    throw new Error('Off-season complete; start next season');
  }

  if (season.offseasonWeek === 0) {
    if (!season.fixtures.some((fixture) => fixture.stage === 'playoff' && fixture.status === 'completed')) {
      simulatePromotionPlayoffs(state, createRng(`${state.seed}:${season.id}:playoffs`));
    }
    finalizeSeasonHistory(state);
  }

  const week = season.offseasonWeek + 1;
  const rng = createRng(`${state.seed}:${season.id}:offseason:${week}`);
  const transfers = [
    ...runTransferWeek({ state, window: 'offseason', week, rng }),
    ...runStaffMarket(state, rng, 'offseason'),
  ];
  season.offseasonWeek = week;
  state.updatedAt = new Date().toISOString();
  return transfers;
}
```

Rules:

- `simulatePromotionPlayoffs` generates and simulates the five second-division play-offs (two single-match semifinals plus one final each). It is idempotent, so a resumed/imported career cannot duplicate fixtures or replay completed matches.
- Finalize history **after** the play-off matches and **before** the first off-season transfer week, so player `clubHistory` records the club they actually played for that season.
- Each call performs exactly one of the eight weekly steps: week 0 finalizes the season and runs the first transfer week; weeks 1–7 run transfer weeks 2–8. `advanceOffseasonWeek` never calls `startNextSeason`.
- `runTransferWeek` and `runStaffMarket` already append their `Transfer` records to `season.transfers`; this function only collects and returns them for the UI feed. Never append twice.

- [ ] **Step 4: Implement `startNextSeason` in the same file**

```ts
export function fillSquadsFromFreeAgents(state: GameState): Transfer[];
export function rebuildClubBudgets(state: GameState): void;
export function collectFreeAgents(state: GameState, season: Season): void;
export function startNextSeason(state: GameState): Season;
```

Rules for `startNextSeason`:

- Guard `phase === 'offseason'` and `offseasonWeek === OFFSEASON_WEEKS`; otherwise throw `Start next season is only available after all 8 off-season weeks`.
- Resolve `oldSeason` and derive deterministic RNGs from `${state.seed}:${oldSeason.id}:rollover:<purpose>`.
- Require the promotion play-offs to be complete; if the final is missing or unfinished, throw `Off-season play-offs are not complete` rather than simulating them after history was finalized.
- Order:
  1. `developPlayers(state, rng)`.
  2. `processContracts(state, rng)` using the **old** season year, then `processRetirements(state, rng)`.
  3. `fillSquadsFromFreeAgents(state)` so free agents are preferred before new youth; then `processYouthIntake(state, rng)`, then `ensureClubStaff(state, rng)`.
  4. `applyPromotionRelegation(state)` (updates current club membership only).
  5. `rebuildClubBudgets(state)`.
- `fillSquadsFromFreeAgents`:
  - For each club with fewer than 22 active players, sign the best available free agent who fits a position group deficit.
  - Fee 0; salary `max(player.salary, 50_000)`; contract `oldSeason.year + 2`; assign `clubId`; remove from the old and new free-agent lists.
  - Push a `Transfer` with `type: 'player'`, `window: 'offseason'`, `week: 8`, `fromClubId: null`, `toClubId: club.id`, unique ID. Return the records.
  - Never sign a retired player or exceed 22 players through this helper; youth intake handles the rest up to 26.
  - `ensureClubStaff` may also sign free-agent staff when a club has fewer than two staff members; keep the existing role when one is present.
- Do not call `finalizeSeasonHistory` here; it already ran in off-season week 0. If a caller skipped week 0, throw rather than silently losing the season archive. Add a `seasonHistoryFinalized` marker only if needed; otherwise document that `advanceOffseasonWeek` must be the only entry point.
- `rebuildClubBudgets`:
  - `transferBudget = max(tier1 ? 2_000_000 : 500_000, round(club.reputation ** 2 * 2_500 + (tier1 ? 18_000_000 : 4_000_000)))`.
  - `wageBudget = max(round(currentPayroll * 1.3), club.reputation * 80_000)`.
  - Both are finite non-negative integers. Never lower a wage budget below the current payroll.
- Build the next season:
  ```ts
  const nextYear = oldSeason.year + 1;
  const nextSeasonId = `season:${nextYear}-${String(nextYear + 1).slice(-2)}` as SeasonId;
  const competitionClubs = Object.fromEntries(
    Object.values(state.competitions)
      .filter((competition) => competition.type === 'league')
      .map((competition) => [
        competition.id,
        Object.values(state.clubs)
          .filter((club) => club.competitionId === competition.id)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((club) => club.id),
      ]),
  );
  ```
  Validate every domestic list equals `competition.teamCount` and every club appears in exactly one domestic list.
  - `fixtures`: call `generateDomesticFixtures` for each domestic competition with `rng = createRng(`${state.seed}:${nextSeasonId}:${competition.id}`)`.
  - `standings`: `createStandings(competition.id, clubIds)` for every domestic competition.
  - `continentalStages: {}` initially; `initializeContinentalCompetitions` fills UCL/UEL, their standings, stages, and 288 fixtures.
  - `matches: {}`, `transfers: []`.
  - `collectFreeAgents(state, nextSeason)` copies every active player with `clubId === null` and every active staff member with `clubId === null` into the two free-agent ID lists. Sort IDs for deterministic output; de-duplicate.
  - Push the season before calling `initializeContinentalCompetitions`, set `state.currentSeasonId = nextSeason.id`, then call:
    ```ts
    initializeContinentalCompetitions(state, createRng(`${state.seed}:${nextSeasonId}:continental`), oldSeason);
    ```
  - Return the new season. Old seasons remain untouched in `state.seasons`, so old matches and timelines remain browsable.
- Update `state.updatedAt` and ensure the old season remains `phase: 'offseason'` with `offseasonWeek: 8`.

- [ ] **Step 5: Run the test and typecheck**

Run: `npm run test -- src/sim/season/offseason.test.ts`
Expected: PASS. The full test timeout is intentionally generous because it generates a complete world and runs eight transfer weeks.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add src/sim/season/offseason.ts src/sim/season/offseason.test.ts src/sim/season/lifecycle.ts
git commit -m "feat: run the eight-week off-season and start the next season"
```

---

### Task 22: Schema validation, IndexedDB, and JSON export/import

**Files:**
- Create: `src/domain/schema.ts`, `src/domain/schema.test.ts`
- Create: `src/lib/version.ts`, `src/lib/storage.ts`, `src/lib/storage.test.ts`
- Create: `src/lib/exportImport.ts`, `src/lib/exportImport.test.ts`
- Test: the three new test files

**Interfaces:**
- Consumes: all Task 2 domain types; `GameState`; `zod`; `idb`; `APP_VERSION`; `SCHEMA_VERSION`.
- Produces: `APP_VERSION`, `SCHEMA_VERSION`, `gameStateSchema`, `exportEnvelopeSchema`, `assertReferentialIntegrity(state)`, `createExportEnvelope(state, appVersion, exportedAt?)`, `parseExportJson(text)`, `exportFileName(seed, date)`, `downloadCareerExport(state)`, `saveCareer(state, meta?)`, `loadCareer()`, `clearCareer()`, `deleteCareerDatabase()`, `getStorageEstimate()`.

- [ ] **Step 1: Write the failing schema and import-validation tests**

`src/domain/schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makePlayer,
  makeReferee, makeSeason, makeStaff,
} from '../test/fixtures';
import {
  assertReferentialIntegrity, createExportEnvelope, exportEnvelopeSchema,
  gameStateSchema, parseExportJson,
} from './schema';

function validState(): ReturnType<typeof makeGameState> {
  const country = makeCountry({ id: 'country:eng', name: 'England', flagCode: 'gb-eng' });
  const competition = makeCompetition({
    id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
    countryId: country.id, teamCount: 1, tier: 1, type: 'league',
  });
  const club = makeClub({
    id: 'club:a', competitionId: competition.id, countryId: country.id, tier: 1,
  });
  const player = makePlayer({
    id: 'player:a', clubId: club.id, nationalityId: country.id, birthCountryId: country.id,
  });
  const head = makeStaff({ id: 'staff:a', clubId: club.id, role: 'head_coach' });
  const assistant = makeStaff({ id: 'staff:b', clubId: club.id, role: 'assistant' });
  const referee = makeReferee({ id: 'referee:a' });
  const season = makeSeason({
    id: 'season:2025-26',
    competitionClubs: { [competition.id]: [club.id] },
    standings: { [competition.id]: [] },
  });
  return makeGameState({
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: { [head.id]: head, [assistant.id]: assistant },
    referees: { [referee.id]: referee },
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('schema and referential integrity', () => {
  it('accepts a valid career and rejects broken references', () => {
    const state = validState();
    expect(gameStateSchema.safeParse(state).success).toBe(true);
    expect(() => assertReferentialIntegrity(state)).not.toThrow();

    const brokenClub = structuredClone(state);
    brokenClub.players['player:a'].clubId = 'club:missing';
    expect(() => assertReferentialIntegrity(brokenClub)).toThrow(/club:missing/);

    const brokenSeason = structuredClone(state);
    brokenSeason.currentSeasonId = 'season:missing';
    expect(() => assertReferentialIntegrity(brokenSeason)).toThrow(/currentSeasonId|season:missing/i);

    const wrongKey = structuredClone(state);
    wrongKey.players['player:wrong'] = wrongKey.players['player:a'];
    expect(() => gameStateSchema.safeParse(wrongKey).success).toBe(false);
  });

  it('creates and parses a valid export envelope', () => {
    const state = validState();
    const envelope = createExportEnvelope(state, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const parsed = parseExportJson(JSON.stringify(envelope));
    expect(parsed.summary).toMatchObject({
      seed: state.seed,
      seasonId: 'season:2025-26',
      clubs: 1,
      players: 1,
      competitions: 1,
      exportedAt: '2026-10-29T12:00:00.000Z',
      appVersion: '0.1.0',
    });
    // Parse through JSON so optional fields that serialize as undefined are compared fairly.
    expect(parsed.envelope.career).toEqual(JSON.parse(JSON.stringify(state)));
  });

  it('rejects invalid JSON, newer schemas, and broken references', () => {
    const envelope = createExportEnvelope(validState(), '0.1.0');
    expect(() => parseExportJson('{not json')).toThrow(/valid JSON/i);
    expect(() => parseExportJson(JSON.stringify({ ...envelope, schemaVersion: 2 }))).toThrow(/newer|unsupported/i);

    const broken = structuredClone(envelope);
    broken.career.clubs['club:a'].competitionId = 'competition:missing';
    expect(() => parseExportJson(JSON.stringify(broken))).toThrow(/competition:missing/);
  });
});
```

- [ ] **Step 2: Run the schema test to verify it fails**

Run: `npm run test -- src/domain/schema.test.ts`
Expected: FAIL because `schema.ts` does not exist.

- [ ] **Step 3: Implement `src/lib/version.ts` and `src/domain/schema.ts`**

`src/lib/version.ts`:

```ts
export const APP_VERSION = '0.1.0';
export const SCHEMA_VERSION = 1 as const;
```

`schema.ts` must:

- Export `ImportValidationError extends Error` with `issues: string[]` and a readable message that joins the first five issues.
- Build Zod schemas that mirror every field in `types.ts`. Use `z.record(z.string(), valueSchema)` for maps and `z.object`/`z.array`/`z.enum`/`z.literal` for the rest. Do not duplicate the TypeScript interfaces.
- Attach a top-level `superRefine` to `gameStateSchema` that verifies every record key equals its entity `id` for players, staff, referees, clubs, competitions, and countries. The schema itself must reject mismatched keys; `assertReferentialIntegrity` repeats the check for import diagnostics.
- Mark IDs as `z.string().min(1)`; do not validate prefixes per field except where stated below.
- Enforce these structural constraints:
  - `GameState.schemaVersion` is `z.literal(SCHEMA_VERSION)`; `seasons` has at least one entry.
  - `Match.duration` is `z.union([z.literal(90), z.literal(120)])`; `status === 'completed'`; all scores, stats, ratings, budgets, salaries, values, and attributes are finite non-negative numbers; ratings 0–10; attributes 1–99.
  - `Lineup.starters` has exactly 11 unique IDs, `bench` exactly 7 unique IDs, no overlap, and `captainId` is in `starters`.
  - `Season.currentWeek` is 1–34; `offseasonWeek` is 0–8; `phase` is `regular` or `offseason`. At least one season is `currentSeasonId`.
  - Array IDs inside each season are unique (`fixtures`, `matches` is a record, `transfers`, free-agent lists).
  - `Fixture.homeClubId !== Fixture.awayClubId`; `Match.homeClubId !== Match.awayClubId`; `Match.events` minutes are 1–120.
- Export `gameStateSchema`, `exportEnvelopeSchema` and an `ExportEnvelope` interface:
  ```ts
  export interface ExportEnvelope {
    schemaVersion: typeof SCHEMA_VERSION;
    appVersion: string;
    exportedAt: string;
    seed: string;
    career: GameState;
  }
  ```
- `createExportEnvelope(state, appVersion, exportedAt = new Date().toISOString())` returns exactly those five fields and uses `state.seed` for `seed`.
- `assertReferentialIntegrity(state)` is a separate linear pass; it throws `ImportValidationError` with every issue it finds (cap the message but keep `issues`). It must check:
  - Record keys equal entity `id` values for players, staff, referees, clubs, competitions, countries.
  - Every player/staff `clubId` is null or an existing club; every `nationalityId`, `secondNationalityId`, and `birthCountryId` exists; every club `competitionId` and `countryId` exists; every competition `countryId` is null or exists.
  - Every `currentSeasonId` exists and exactly one season has that ID.
  - Every season's `competitionClubs` references existing competitions and clubs, has no duplicate club within a competition, and every domestic competition has exactly `competition.teamCount` clubs. A club appears in at most one of UCL/UEL.
  - Every fixture and match ID is unique; fixture `seasonId` matches its season; fixture clubs exist; match fixture exists and its clubs match the fixture's clubs; referee, coaches, players in lineups and events exist.
  - Every standings row references an existing club and has no duplicate club per competition.
  - Every transfer `playerId`/`staffId` exists and at least one is present; `fromClubId`/`toClubId` exist or are null; free-agent IDs exist, have `clubId === null`, and are not retired.
  - Every `Match.playerRatings` key exists. A missing player in an old timeline is corruption because players are never deleted, only retired.
- `parseExportJson(text)`:
  ```ts
  export interface ImportSummary {
    seed: string;
    seasonId: string;
    seasonYear: number;
    week: number;
    phase: 'regular' | 'offseason';
    clubs: number;
    players: number;
    competitions: number;
    exportedAt: string;
    appVersion: string;
    bytes: number;
  }
  export interface ImportPreview {
    envelope: ExportEnvelope;
    summary: ImportSummary;
  }
  ```
  - `JSON.parse` errors → `ImportValidationError(['The file is not valid JSON.'])`.
  - `migrateEnvelope(raw)`: accept schema version 1; reject `> 1` with "created by a newer version"; reject older/unknown versions with a readable message. Leave a switch ready for future migrations.
  - Validate via `exportEnvelopeSchema.safeParse`; format Zod issues as `path: message`.
  - Run `assertReferentialIntegrity`.
  - `bytes` is `new TextEncoder().encode(text).byteLength`.
  - Never touch storage in this module.

- [ ] **Step 4: Run the schema test and typecheck**

Run: `npm run test -- src/domain/schema.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Write the failing storage tests**

`src/lib/storage.test.ts`:

```ts
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../test/fixtures';
import { clearCareer, deleteCareerDatabase, loadCareer, saveCareer } from './storage';

function career(label: string) {
  const country = makeCountry({ id: 'country:eng' });
  const competition = makeCompetition({ id: 'competition:mini', teamCount: 1, tier: 1, type: 'league' });
  const club = makeClub({ id: 'club:a', competitionId: competition.id, countryId: country.id });
  const player = makePlayer({ id: `player:${label}`, clubId: club.id, nationalityId: country.id, birthCountryId: country.id });
  const season = makeSeason({ id: 'season:2025-26', competitionClubs: { [competition.id]: [club.id] } });
  return makeGameState({
    seed: label,
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: {},
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  });
}

beforeEach(async () => {
  await deleteCareerDatabase();
});

describe('career storage', () => {
  it('round-trips the current career and keeps the previous save as backup', async () => {
    await saveCareer(career('first'));
    await saveCareer(career('second'));
    const loaded = await loadCareer();
    expect(loaded?.career.seed).toBe('second');
    expect(loaded?.restoredFromBackup).toBe(false);
    expect((await loadCareer())?.meta.lastSavedAt).toBeTruthy();
  });

  it('falls back to the backup when the current record is corrupt', async () => {
    await saveCareer(career('first'));
    await saveCareer(career('second'));
    const db = await openDB('gfd', 1);
    await db.put('career', { corrupt: true } as never, 'current');
    db.close();
    const loaded = await loadCareer();
    expect(loaded?.career.seed).toBe('first');
    expect(loaded?.restoredFromBackup).toBe(true);
  });

  it('clears both records', async () => {
    await saveCareer(career('first'));
    await clearCareer();
    expect(await loadCareer()).toBeNull();
  });
});
```

Note: the mini career has no staff/referees; `loadCareer` must validate schema and referential integrity, so the test factories must produce a valid empty-map state. `makeGameState` must allow that.

- [ ] **Step 6: Implement `src/lib/storage.ts`**

Use `idb`:

```ts
import { openDB, type DBSchema } from 'idb';
import { gameStateSchema, type ImportValidationError } from '../domain/schema';
import type { GameState } from '../domain/types';
import { APP_VERSION, SCHEMA_VERSION } from './version';

interface GfdDB extends DBSchema {
  career: { key: 'current'; value: GameState };
  backup: { key: 'previous'; value: GameState };
  meta: { key: 'app'; value: StorageMeta };
}

export interface StorageMeta {
  appVersion: string;
  schemaVersion: 1;
  lastSavedAt: string;
  seed: string;
}

export interface LoadedCareer {
  career: GameState;
  meta: StorageMeta;
  restoredFromBackup: boolean;
}
```

- `openStorage()` caches a promise to `openDB<GfdDB>('gfd', 1, { upgrade(db) { ... } })`; create `career`, `backup`, `meta` stores.
- `saveCareer(state, meta?)`: in a single readwrite transaction over all three stores, read the existing current value; if present and valid, put it in `backup`; put `state` in `career`; put meta with `lastSavedAt: new Date().toISOString()`, `appVersion`, `schemaVersion: 1`, `seed: state.seed`. `await tx.done`.
- `loadCareer()`: read current. If it passes `gameStateSchema.safeParse` **and** `assertReferentialIntegrity`, return it with meta. If not, read backup, validate it the same way, and return `{ career: backup, meta: metaFor(backup), restoredFromBackup: true }`. If neither is valid, throw `CareerStorageError` with a message telling the user to import an export; never delete data.
- `clearCareer()` clears career, backup, and meta in one transaction.
- `deleteCareerDatabase()` closes the cached DB, resets the promise, and deletes `gfd` (for tests and the Data page's "Delete career" action).
- `getStorageEstimate()` returns `{ usage, quota }` from `navigator.storage.estimate()` when available; otherwise `null`.
- Never use `localStorage` for career data.

- [ ] **Step 7: Write the failing export/import tests**

`src/lib/exportImport.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createExportEnvelope } from '../domain/schema';
import { makeGameState } from '../test/fixtures';
import { exportFileName, serializeExport } from './exportImport';

describe('export helpers', () => {
  it('builds a dated filename and serializes a round-trippable envelope', () => {
    const state = makeGameState({ seed: 'abc123' });
    const envelope = createExportEnvelope(state, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportFileName('abc123', new Date('2026-10-29T12:00:00.000Z'))).toBe('gfd-career-abc123-20261029.json');
    const text = serializeExport(envelope);
    expect(JSON.parse(text)).toEqual(envelope);
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 8: Implement `src/lib/exportImport.ts`**

```ts
export function exportFileName(seed: string, date = new Date()): string;
export function serializeExport(envelope: ExportEnvelope): string;
export function downloadCareerExport(state: GameState): { filename: string; bytes: number };
```

- Sanitize the seed for the filename (`[^a-z0-9-]` → `-`, lowercase) and use UTC `YYYYMMDD`.
- `serializeExport` uses `JSON.stringify(envelope)` with no indentation to keep the file smaller.
- `downloadCareerExport` creates a `Blob` with `application/json`, uses `URL.createObjectURL`, clicks a temporary `<a download>`, then revokes the URL. It returns the filename and byte size.
- Import UI uses `parseExportJson` from `schema.ts` first; only after the user confirms does the store call `saveCareer`.

- [ ] **Step 9: Run all persistence tests and typecheck**

Run: `npm run test -- src/domain/schema.test.ts src/lib/storage.test.ts src/lib/exportImport.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 10: Commit**

```powershell
git add src/domain/schema.ts src/domain/schema.test.ts src/lib/version.ts src/lib/storage.ts src/lib/storage.test.ts src/lib/exportImport.ts src/lib/exportImport.test.ts
git commit -m "feat: validate, persist, and export career data"
```

### Task 23: Simulation worker protocol, client, and Zustand career store

**Files:**
- Create: `src/sim/workerProtocol.ts`, `src/sim/worker.ts`, `src/sim/worker.test.ts`
- Create: `src/lib/simulationClient.ts`, `src/lib/simulationClient.test.ts`
- Create: `src/store/careerStore.ts`, `src/store/careerStore.test.ts`
- Test: the three new test files

**Interfaces:**
- Consumes: `GameState`, `Transfer`; `createNewGame`; `advanceWeek`; `advanceOffseasonWeek`; `startNextSeason`; `loadCareer`, `saveCareer`, `clearCareer`; `currentSeason`; Zustand.
- Produces: `SimulationCommand`, `SimulationRequest`, `SimulationResponse`, `handleSimulationRequest(command)`, `createSimulationClient(workerFactory?)`, `useCareerStore`, `toWorkerState(career)`, `mergeWorkerState(career, workerState)`.

- [ ] **Step 1: Write the failing worker-protocol tests**

`src/sim/worker.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { handleSimulationRequest } from './worker';

describe('simulation worker protocol', () => {
  it('creates a complete new game', () => {
    const response = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-world' });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(Object.keys(response.state.players)).toHaveLength(5148);
    expect(Object.keys(response.state.staff)).toHaveLength(396);
    expect(response.state.seasons[0].fixtures).toHaveLength(4046);
  }, 60_000);

  it('advances one week and returns the updated career snapshot', () => {
    const created = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-week' });
    if (!created.ok) throw new Error(created.error);
    const response = handleSimulationRequest({ id: 2, type: 'advance-week', state: created.state });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.currentWeek).toBe(2);
    expect(Object.keys(season.matches).length).toBeGreaterThan(0);
  }, 60_000);

  it('returns a readable error instead of throwing', () => {
    const response = handleSimulationRequest({
      id: 3,
      type: 'advance-week',
      state: { ...({} as never) },
    });
    expect(response).toMatchObject({ id: 3, ok: false });
    if (!response.ok) expect(response.error).toMatch(/season|not found|undefined/i);
  });
});
```

- [ ] **Step 2: Implement `src/sim/workerProtocol.ts` and `src/sim/worker.ts`**

`workerProtocol.ts`:

```ts
import type { GameState, Transfer } from '../domain/types';

export type SimulationCommand =
  | { type: 'new-game'; seed: string }
  | { type: 'advance-week'; state: GameState }
  | { type: 'advance-offseason'; state: GameState }
  | { type: 'start-season'; state: GameState };

export type SimulationRequest = SimulationCommand & { id: number };

export type SimulationResponse =
  | { id: number; ok: true; state: GameState; transfers?: Transfer[] }
  | { id: number; ok: false; error: string };
```

`worker.ts`:

```ts
/// <reference lib="webworker" />
import { createNewGame } from './generation/world';
import { advanceWeek } from './season/advance';
import { advanceOffseasonWeek, startNextSeason } from './season/offseason';
import type { SimulationRequest, SimulationResponse } from './workerProtocol';

export function handleSimulationRequest(request: SimulationRequest): SimulationResponse {
  try {
    switch (request.type) {
      case 'new-game':
        return { id: request.id, ok: true, state: createNewGame(request.seed) };
      case 'advance-week': {
        advanceWeek(request.state);
        return { id: request.id, ok: true, state: request.state };
      }
      case 'advance-offseason': {
        const transfers = advanceOffseasonWeek(request.state);
        return { id: request.id, ok: true, state: request.state, transfers };
      }
      case 'start-season': {
        startNextSeason(request.state);
        return { id: request.id, ok: true, state: request.state };
      }
    }
  } catch (error) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (event: MessageEvent<SimulationRequest>) => {
  ctx.postMessage(handleSimulationRequest(event.data));
};
```

- [ ] **Step 3: Write the failing simulation-client test**

`src/lib/simulationClient.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { createSimulationClient, type WorkerLike } from './simulationClient';

function fakeWorker() {
  const listeners: Array<(event: MessageEvent | ErrorEvent) => void> = [];
  return {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    addEventListener: (type: 'message' | 'error', listener: (event: MessageEvent | ErrorEvent) => void) => {
      if (type === 'message') listeners.push(listener);
    },
    emit: (data: unknown) => listeners.forEach((listener) => listener({ data } as MessageEvent)),
  } satisfies WorkerLike & { emit: (data: unknown) => void };
}

describe('simulation client', () => {
  it('resolves responses by request id and ignores late responses', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);
    const promise = client.request({ type: 'new-game', seed: 'abc' });
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 1, type: 'new-game' }));
    worker.emit({ id: 1, ok: true, state: { seed: 'abc' } });
    await expect(promise).resolves.toEqual({ id: 1, ok: true, state: { seed: 'abc' } });
    client.dispose();
    expect(worker.terminate).toHaveBeenCalled();
  });

  it('returns engine failures without throwing', async () => {
    const worker = fakeWorker();
    const client = createSimulationClient(() => worker);
    const promise = client.request({ type: 'new-game', seed: 'abc' });
    worker.emit({ id: 1, ok: false, error: 'boom' });
    await expect(promise).resolves.toMatchObject({ ok: false, error: 'boom' });
  });
});
```

The fake worker's `addEventListener` signature is intentionally narrow; adjust `WorkerLike` to match and remove `addEventListenerError`.

- [ ] **Step 4: Implement `src/lib/simulationClient.ts`**

```ts
import type { SimulationCommand, SimulationResponse } from '../sim/workerProtocol';

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(
    type: 'message' | 'error',
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void;
  removeEventListener?(
    type: 'message' | 'error',
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void;
}

export interface SimulationClient {
  request(command: SimulationCommand): Promise<SimulationResponse>;
  dispose(): void;
}
```

- `createSimulationClient(factory = () => new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike)`.
- Keep a `Map<number, { resolve, reject, timeout }>`; increment the ID for every command.
- Post `{ ...command, id }`.
- On `message`, resolve the matching pending request; ignore unknown IDs.
- On `error` event, reject all pending requests with `Simulation worker failed: ...`.
- Timeout each request at 60 seconds with a readable error and delete it.
- `dispose()` rejects pending requests, clears timers, terminates the worker.
- A `request` after dispose rejects immediately.
- The client deliberately returns `SimulationResponse` rather than throwing for engine failures; store decides how to surface them.

- [ ] **Step 5: Write the failing store tests**

`src/store/careerStore.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGameState, makeSeason } from '../test/fixtures';
import { mergeWorkerState, toWorkerState, useCareerStore } from './careerStore';

const request = vi.fn();
vi.mock('../lib/simulationClient', () => ({
  createSimulationClient: () => ({ request, dispose: vi.fn() }),
}));
const saveCareer = vi.fn();
const loadCareer = vi.fn();
const clearCareer = vi.fn();
vi.mock('../lib/storage', () => ({
  saveCareer: (...args: unknown[]) => saveCareer(...args),
  loadCareer: (...args: unknown[]) => loadCareer(...args),
  clearCareer: (...args: unknown[]) => clearCareer(...args),
}));

beforeEach(() => {
  request.mockReset();
  saveCareer.mockReset();
  loadCareer.mockReset();
  clearCareer.mockReset();
  useCareerStore.setState({
    career: null, status: 'ready', error: null, restoredFromBackup: false,
  });
});

describe('career store helpers', () => {
  it('sends only the current season across the worker boundary', () => {
    const oldSeason = makeSeason({ id: 'season:2024-25' });
    const season = makeSeason({ id: 'season:2025-26' });
    const game = makeGameState({ seasons: [oldSeason, season], currentSeasonId: season.id });
    const snapshot = toWorkerState(game);
    expect(snapshot.seasons).toEqual([season]);
    expect(mergeWorkerState(game, { ...snapshot, seasons: [season] }).seasons).toEqual([oldSeason, season]);
  });

  it('merges a worker result without dropping historical seasons', () => {
    const oldSeason = makeSeason({ id: 'season:2024-25', currentWeek: 34 });
    const current = makeSeason({ id: 'season:2025-26', currentWeek: 1 });
    const next = makeSeason({ id: 'season:2026-27', currentWeek: 1 });
    const game = makeGameState({ seasons: [oldSeason, current], currentSeasonId: current.id });
    const workerState = makeGameState({
      seasons: [current, next],
      currentSeasonId: next.id,
    });
    const merged = mergeWorkerState(game, workerState);
    expect(merged.seasons.map((season) => season.id)).toEqual(['season:2024-25', 'season:2025-26', 'season:2026-27']);
    expect(merged.currentSeasonId).toBe(next.id);
  });
});

describe('career store actions', () => {
  it('creates a career, saves it, and exposes it', async () => {
    const state = makeGameState();
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveCareer.mockResolvedValue(undefined);
    await useCareerStore.getState().createCareer('seed-1');
    expect(request).toHaveBeenCalledWith({ type: 'new-game', seed: 'seed-1' });
    expect(saveCareer).toHaveBeenCalledWith(state);
    expect(useCareerStore.getState().career).toEqual(state);
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('keeps the previous career when the worker fails', async () => {
    const state = makeGameState();
    useCareerStore.setState({ career: state });
    request.mockResolvedValue({ id: 1, ok: false, error: 'simulation failed' });
    await useCareerStore.getState().advanceWeek();
    expect(useCareerStore.getState().career).toEqual(state);
    expect(useCareerStore.getState().error).toMatch(/simulation failed/i);
    expect(useCareerStore.getState().status).toBe('ready');
  });
});
```

- [ ] **Step 6: Implement `src/store/careerStore.ts`**

```ts
import { create } from 'zustand';
import type { GameState } from '../domain/types';
import { currentSeason } from '../domain/selectors';
import { createSimulationClient } from '../lib/simulationClient';
import { clearCareer as clearStoredCareer, loadCareer, saveCareer } from '../lib/storage';
import type { SimulationCommand } from '../sim/workerProtocol';

export type CareerStatus = 'loading' | 'ready' | 'simulating' | 'error';

export interface CareerStore {
  career: GameState | null;
  status: CareerStatus;
  error: string | null;
  restoredFromBackup: boolean;
  init(): Promise<void>;
  createCareer(seed: string): Promise<void>;
  advanceWeek(): Promise<void>;
  advanceOffseasonWeek(): Promise<void>;
  startNextSeason(): Promise<void>;
  replaceCareer(career: GameState): Promise<void>;
  clearCareer(): Promise<void>;
  dismissError(): void;
}
```

- `toWorkerState(career)` returns `{ ...career, seasons: [currentSeason(career)] }`.
- `mergeWorkerState(career, workerState)`: collect `workerIds`; keep every existing season not in `workerIds` in original order; append `workerState.seasons`; return `{ ...workerState, seasons: merged }`. This preserves all old timelines and handles both a one-season weekly result and a two-season rollover result.
- Lazily create one `SimulationClient` on first action so importing the store in tests does not construct a real Worker.
- `runCommand(command)`:
  - require a career, else set error "Create or import a career first".
  - set `status: 'simulating'`, clear error.
  - send `toWorkerState(career)` for commands that need state.
  - if response `ok: false`, set `status: 'ready'`, `error: response.error`, leave career untouched.
  - on success, `mergeWorkerState`, set `career`, `await saveCareer(next)`, then `status: 'ready'`. If saving fails, still expose the new career but set `error: 'Career updated in memory but could not be saved. Export it now.'` and `status: 'ready'`.
- `createCareer(seed)`: trim; reject empty seed with a readable error. Worker command `new-game`; save and set career. Do not generate world state on the main thread.
- `init()`: `status: 'loading'`; try `loadCareer()`; if null set ready with career null. If loaded, set career/meta and `restoredFromBackup`. On storage failure set `status: 'error'`, `error`, career null so the Data page can offer import.
- `advanceWeek`, `advanceOffseasonWeek`, `startNextSeason` call `runCommand` with the matching command.
- `replaceCareer(career)`: validate by the caller; save first, then set career/status ready; if save throws, keep old career.
- `clearCareer`: call storage clear, reset career/error.
- `dismissError`: set error null.
- Do not keep worker snapshots in the store; only the merged full career.

- [ ] **Step 7: Run tests and typecheck**

Run: `npm run test -- src/sim/worker.test.ts src/lib/simulationClient.test.ts src/store/careerStore.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add src/sim/workerProtocol.ts src/sim/worker.ts src/sim/worker.test.ts src/lib/simulationClient.ts src/lib/simulationClient.test.ts src/store/careerStore.ts src/store/careerStore.test.ts
git commit -m "feat: run simulation in a worker and manage career state"
```

### Task 24: Design system, domain components, app shell, and routing

**Files:**
- Create: `src/components/ui/Button.tsx`, `Card.tsx`, `Badge.tsx`, `Tabs.tsx`, `DataTable.tsx`, `Modal.tsx`, `Input.tsx`, `Select.tsx`, `EmptyState.tsx`, `PageHeader.tsx`, `ProgressBar.tsx`, `index.ts`
- Create: `src/components/domain/Flag.tsx`, `ClubLogo.tsx`, `CompetitionLogo.tsx`, `FormBadge.tsx`, `PositionBadge.tsx`, `RatingBadge.tsx`, `Money.tsx`, `index.ts`
- Create: `src/app/layout/AppLayout.tsx`, `Sidebar.tsx`, `TopBar.tsx`, `ErrorBanner.tsx`, `AppLayout.test.tsx`
- Create: `src/app/router.tsx`, `src/features/PlaceholderPage.tsx`
- Create: `src/components/domain/domain.test.tsx`, `src/components/ui/Tabs.test.tsx`, `src/components/ui/DataTable.test.tsx`
- Modify: `src/App.tsx`, `src/App.test.tsx`
- Test: the four new test files

**Interfaces:**
- Consumes: React, React Router, Lucide icons, `useCareerStore`, `currentSeason`, `getFlagUrl`, `getClubLogoSrc`, `getCompetitionLogoSrc`, `formatMoney`, `getInitials`, `cn`.
- Produces: reusable primitives; `AppLayout`; `appRoutes: RouteObject[]`; `createAppRouter()`; `App` default export.

- [ ] **Step 1: Implement the UI primitives**

Use Tailwind utility classes with the CSS variables from Task 1. No component library. Every interactive element needs a visible focus ring and a disabled state.

- `Button`: variants `primary`, `secondary`, `ghost`, `danger`; sizes `sm`, `md`; accepts native button props; `type="button"` by default; `aria-busy` when `loading`.
- `Card`: bordered surface with optional `title`, `actions`, and `children`.
- `Badge`: tones `neutral`, `success`, `warning`, `danger`, `info`; children text.
- `Tabs`: `items: Array<{ value: string; label: string; panel: ReactNode }>` with `defaultValue` for uncontrolled use and optional `value`/`onChange` for controlled use; `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, `role="tabpanel"`. Left/Right arrows move focus and activate; in uncontrolled mode the component updates its own state.
- `DataTable<T>`:
  ```ts
  export interface DataTableColumn<T> {
    key: string;
    header: React.ReactNode;
    render: (row: T, index: number) => React.ReactNode;
    align?: 'left' | 'center' | 'right';
    width?: string;
  }
  export interface DataTableProps<T> {
    caption: string;
    columns: Array<DataTableColumn<T>>;
    rows: T[];
    getRowKey: (row: T, index: number) => string;
    emptyMessage?: string;
    onRowClick?: (row: T) => void;
  }
  ```
  Render a real `<table>` with `<caption>` (visually hidden when appropriate), `<th scope="col">`, numeric cells right-aligned with `tabular-nums`, and an empty row spanning all columns. Rows with `onRowClick` are keyboard-activatable only when they contain a dedicated link/button; do not make `<tr>` a button.
- `Modal`: portal dialog with `role="dialog"`, `aria-modal="true"`, labelled by a title ID, Escape to close, backdrop click to close, focus moved to the first focusable element and restored on close.
- `Input`, `Select`: visible `<label>`, `id` via `useId`, error text linked with `aria-describedby`, `aria-invalid`.
- `EmptyState`: icon, title, description, optional action.
- `PageHeader`: title, eyebrow, description, actions.
- `ProgressBar`: `role="progressbar"` with min/max/now and accessible label.
- `index.ts` re-exports all primitives.

- [ ] **Step 2: Implement domain components**

- `Flag`:
  ```tsx
  export interface FlagProps { country: Pick<Country, 'name' | 'flagCode'>; width?: 20 | 40 | 80; className?: string; }
  ```
  Use `getFlagUrl(country.flagCode, width)`, `alt={country.name}`, `loading="lazy"`, `decoding="async"`. On image error, render a text badge with the country code (never an emoji flag). If `flagCode` is empty, render the fallback directly.
- `ClubLogo({ club, size = 24 })`: use `getClubLogoSrc(club)`; if null or the image errors, render a rounded badge with `getInitials(club.shortName || club.name)`, background `club.colors.primary`, text color `club.colors.secondary`; `aria-label={`${club.name} badge`}`. Do not invent an image URL.
- `CompetitionLogo({ competition, size = 28 })`: same fallback pattern with the competition short name.
- `FormBadge({ result })`: `W`/`D`/`L` text plus tone; `aria-label="Win|Draw|Loss"`.
- `PositionBadge({ position })`: text badge; no color-only meaning.
- `RatingBadge({ rating })`: one decimal; tones: ≥7.5 emerald, ≥6.5 neutral, <6.5 danger; text always present.
- `Money({ value, className })`: `<span className="tabular-nums">{formatMoney(value)}</span>`.
- `index.ts` re-exports.

- [ ] **Step 3: Write the failing component tests**

`src/components/domain/domain.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeClub, makeCountry, makeStaff } from '../../test/fixtures';
import { ClubLogo, Flag } from './index';

describe('domain media components', () => {
  it('renders a flagcdn image with an accessible country name', () => {
    render(<Flag country={makeCountry({ name: 'Brazil', flagCode: 'bra' })} />);
    const image = screen.getByRole('img', { name: 'Brazil' });
    expect(image).toHaveAttribute('src', 'https://flagcdn.com/w80/bra.png');
  });

  it('falls back to text when a flag image fails', () => {
    render(<Flag country={makeCountry({ name: 'England', flagCode: 'gb-eng' })} />);
    fireEvent.error(screen.getByRole('img', { name: 'England' }));
    expect(screen.getByText('GB-ENG')).toBeInTheDocument();
  });

  it('shows a text badge for a club without a logo', () => {
    const club = makeClub({ name: 'Arsenal', shortName: 'Arsenal', logo: null, colors: { primary: '#ef0107', secondary: '#ffffff' } });
    render(<ClubLogo club={club} />);
    expect(screen.getByLabelText('Arsenal badge')).toHaveTextContent('ARS');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
```

Remove the unused `makeStaff` import in the final test.

`src/components/ui/DataTable.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable } from './DataTable';

interface Row { id: string; name: string; value: number }

const rows: Row[] = [{ id: 'a', name: 'Alpha', value: 3 }];

describe('DataTable', () => {
  it('renders an accessible table with a caption, scoped headers, and numeric alignment', () => {
    render(
      <DataTable
        caption="Test table"
        rows={rows}
        getRowKey={(row) => row.id}
        columns={[
          { key: 'name', header: 'Name', render: (row) => row.name },
          { key: 'value', header: 'Value', align: 'right', render: (row) => row.value },
        ]}
      />,
    );
    expect(screen.getByRole('table', { name: 'Test table' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('cell', { name: '3' })).toHaveClass('text-right');
  });

  it('renders the empty message across all columns', () => {
    render(
      <DataTable
        caption="Empty"
        rows={[]}
        getRowKey={(row: Row) => row.id}
        emptyMessage="No players found"
        columns={[
          { key: 'name', header: 'Name', render: (row: Row) => row.name },
          { key: 'value', header: 'Value', render: (row: Row) => row.value },
        ]}
      />,
    );
    expect(screen.getByText('No players found')).toHaveAttribute('colspan', '2');
  });
});
```

`src/components/ui/Tabs.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tabs } from './Tabs';

describe('Tabs', () => {
  it('switches panels and supports arrow-key navigation', () => {
    render(<Tabs defaultValue="timeline" items={[
      { value: 'timeline', label: 'Timeline', panel: <p>Events</p> },
      { value: 'lineups', label: 'Lineups', panel: <p>XI</p> },
    ]} />);
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Events')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Timeline' }), { key: 'ArrowRight' });
    expect(screen.getByText('XI')).toBeInTheDocument();
  });
});
```

This test requires `Tabs` to manage its own value if `onChange` does not update it. Document that `Tabs` is a self-contained tab set (internal state initialized from `defaultValue`, optional `value` for controlled use). Simpler signature: `Tabs({ items, defaultValue, value?, onChange? })`; when uncontrolled, arrow keys change internal state. Use `defaultValue` in test.

- [ ] **Step 4: Write the failing app-shell test**

`src/app/layout/AppLayout.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeGameState, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { appRoutes } from '../router';

beforeEach(() => {
  useCareerStore.setState({
    career: null,
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('AppLayout', () => {
  it('renders the primary navigation and an empty-career prompt', () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('link', { name: /skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Players' })).toBeInTheDocument();
    expect(screen.getByText(/create or import a career/i)).toBeInTheDocument();
  });

  it('shows the current season and week when a career is loaded', () => {
    const season = makeSeason({ currentWeek: 12, phase: 'regular' });
    useCareerStore.setState({ career: makeGameState({ seasons: [season], currentSeasonId: season.id }), status: 'ready' });
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByText(/2025\/26/i)).toBeInTheDocument();
    expect(screen.getByText(/week 12/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /simulate week/i })).toBeEnabled();
  });
});
```

- [ ] **Step 5: Implement the app shell**

`Sidebar.tsx`: nav items with Lucide icons:
- Dashboard `/`
- Competitions `/competitions`
- Clubs `/clubs`
- Players `/players`
- Staff `/staff`
- Referees `/referees`
- Transfers `/transfers`
- Fixtures `/fixtures`
- Data `/data`

Use `NavLink`; active classes and `aria-current="page"` (NavLink sets it). Sidebar collapses to a horizontal scroll row below `md`; no hamburger state needed in phase 1.

`TopBar.tsx`:
- Read `career`, `status`, `error` from `useCareerStore`.
- Derive `season = career ? currentSeason(career) : null`.
- Left: season label `2025/26`, phase label (`Week 12`, `Off-season week 3/8`, `Off-season complete`), transfer-window badge when `phase === 'offseason' || (currentWeek >= 18 && currentWeek <= 21)`.
- Center: `<form role="search">` with a labelled input placeholder "Search players, clubs, staff…"; submit navigates to `/search?q=…`. Trim empty queries.
- Right: simulate button:
  - No career: link to `/data` labelled "Create career".
  - Regular: "Simulate week"; calls `advanceWeek`.
  - Off-season week < 8: "Next off-season week"; calls `advanceOffseasonWeek`.
  - Off-season week 8: "Start next season"; calls `startNextSeason`.
  - `status === 'simulating'`: disabled, label "Simulating…", `aria-busy`.
- Add `aria-live="polite"` text for the current phase/transfer state.

`ErrorBanner.tsx`: render `role="alert"` when `error`; dismiss button calls `dismissError`; if `restoredFromBackup`, show a non-error info banner "Loaded the most recent backup because the current save was unreadable."

`AppLayout.tsx`:
- `useEffect(() => { if (status === 'ready' && career === null) void init(); }, [])` — actually always call `init()` once on mount; guard with a module-level or ref flag. Use `useRef(false)`.
- Render skip link, Sidebar, TopBar, error banner, `<main id="main-content" tabIndex={-1}>` with `<Outlet/>` when career exists; otherwise `<EmptyState title="Create or import a career" ... action={<Link to="/data">Open data</Link>} />`.
- While `status === 'loading'`, render a centred "Loading career…" with `ProgressBar` (indeterminate) or skeleton.
- On no career and not loading, show empty state; navigation remains usable.
- Do not redirect automatically, so the Data page is always reachable.

`router.tsx`:
```tsx
export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <PlaceholderPage title="Dashboard" /> },
      { path: 'competitions', element: <PlaceholderPage title="Competitions" /> },
      { path: 'competitions/:competitionId', element: <PlaceholderPage title="Competition" /> },
      { path: 'clubs', element: <PlaceholderPage title="Clubs" /> },
      { path: 'clubs/:clubId', element: <PlaceholderPage title="Club" /> },
      { path: 'players', element: <PlaceholderPage title="Players" /> },
      { path: 'players/:playerId', element: <PlaceholderPage title="Player" /> },
      { path: 'staff', element: <PlaceholderPage title="Staff" /> },
      { path: 'staff/:staffId', element: <PlaceholderPage title="Staff member" /> },
      { path: 'referees', element: <PlaceholderPage title="Referees" /> },
      { path: 'referees/:refereeId', element: <PlaceholderPage title="Referee" /> },
      { path: 'fixtures', element: <PlaceholderPage title="Fixtures" /> },
      { path: 'matches/:matchId', element: <PlaceholderPage title="Match" /> },
      { path: 'transfers', element: <PlaceholderPage title="Transfers" /> },
      { path: 'search', element: <PlaceholderPage title="Search" /> },
      { path: 'data', element: <PlaceholderPage title="Data" /> },
      { path: '*', element: <PlaceholderPage title="Page not found" /> },
    ],
  },
];
export function createAppRouter() { return createBrowserRouter(appRoutes); }
```
Later tasks replace placeholder elements only.

`App.tsx`:
```tsx
import { RouterProvider } from 'react-router-dom';
import { createAppRouter } from './app/router';
const router = createAppRouter();
export default function App() { return <RouterProvider router={router} />; }
```
Update `App.test.tsx` to render `createMemoryRouter(appRoutes, { initialEntries: ['/'] })` inside `RouterProvider` and assert the Dashboard placeholder. Do not use BrowserRouter in tests.

- [ ] **Step 6: Run component tests and typecheck**

Run: `npm run test -- src/components/domain/domain.test.tsx src/components/ui/DataTable.test.tsx src/components/ui/Tabs.test.tsx src/app/layout/AppLayout.test.tsx src/App.test.tsx`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add src/components src/app src/features/PlaceholderPage.tsx src/App.tsx src/App.test.tsx
git commit -m "feat: add dark app shell and reusable UI components"
```

### Task 25: Dashboard and competition pages

**Files:**
- Create: `src/features/queries.ts`, `src/features/queries.test.ts`
- Create: `src/features/dashboard/DashboardPage.tsx`, `DashboardPage.test.tsx`
- Create: `src/features/competitions/CompetitionsPage.tsx`, `CompetitionPage.tsx`, `CompetitionPage.test.tsx`
- Create: `src/features/competitions/KnockoutBracket.tsx`, `PlayoffBracket.tsx`
- Create: `src/components/domain/SeasonSelector.tsx`
- Modify: `src/app/router.tsx`
- Test: `src/features/queries.test.ts`, `src/features/dashboard/DashboardPage.test.tsx`, `src/features/competitions/CompetitionPage.test.tsx`

**Interfaces:**
- Consumes: store career state; domain getters; `sortStandings`, `getMatchWinner`; `formatDate`, `formatMoney`; UI/domain components.
- Produces: read-model queries; `DashboardPage`, `CompetitionsPage`, `CompetitionPage`, `SeasonSelector`, `KnockoutBracket`, `PlayoffBracket`.

- [ ] **Step 1: Add generic entity getters to `src/domain/selectors.ts`**

```ts
export function getSeason(state: GameState, seasonId: SeasonId): Season | null;
export function getCompetition(state: GameState, competitionId: CompetitionId): Competition | null;
export function getClub(state: GameState, clubId: ClubId): Club | null;
export function getPlayer(state: GameState, playerId: PlayerId): Player | null;
export function getStaffMember(state: GameState, staffId: StaffId): Staff | null;
export function getReferee(state: GameState, refereeId: RefereeId): Referee | null;
```

Each returns `state.<map>[id] ?? null`. Append tests to `src/domain/selectors.test.ts`.

- [ ] **Step 2: Write the failing read-model tests**

`src/features/queries.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makePlayer,
  makeSeason, makeStanding,
} from '../test/fixtures';
import {
  getCompetitionProgress, getCompetitionTable, getFeaturedFixtures,
  getTopScorers, getTransferWindowStatus, getUpcomingFixtures,
} from './queries';

const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', teamCount: 4, tier: 1, type: 'league' });
const clubs = Array.from({ length: 4 }, (_, index) => makeClub({
  id: `club:${index}`, name: `Club ${index}`, competitionId: competition.id, reputation: 50 + index,
}));
const players = [
  makePlayer({ id: 'player:a', clubId: clubs[0].id, seasonStats: { appearances: 3, goals: 5, assists: 2, yellowCards: 0, redCards: 0, minutes: 270, ratingSum: 21 } }),
  makePlayer({ id: 'player:b', clubId: clubs[1].id, seasonStats: { appearances: 3, goals: 3, assists: 4, yellowCards: 0, redCards: 0, minutes: 270, ratingSum: 20 } }),
];
const fixtures = [
  makeFixture({ id: 'fixture:1', competitionId: competition.id, week: 1, date: '2025-08-09', homeClubId: clubs[0].id, awayClubId: clubs[1].id, status: 'completed', homeScore: 2, awayScore: 1, matchId: 'match:1' }),
  makeFixture({ id: 'fixture:2', competitionId: competition.id, week: 2, date: '2025-08-16', homeClubId: clubs[2].id, awayClubId: clubs[3].id }),
  makeFixture({ id: 'fixture:3', competitionId: competition.id, week: 2, date: '2025-08-16', homeClubId: clubs[1].id, awayClubId: clubs[0].id }),
];
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  currentWeek: 2,
  competitionClubs: { [competition.id]: clubs.map((club) => club.id) },
  fixtures,
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: clubs[0].id, points: 3, goalsFor: 2, goalsAgainst: 1, played: 1 }),
      makeStanding({ competitionId: competition.id, clubId: clubs[2].id, points: 0 }),
      makeStanding({ competitionId: competition.id, clubId: clubs[3].id, points: 0 }),
      makeStanding({ competitionId: competition.id, clubId: clubs[1].id, points: 0, goalsFor: 1, goalsAgainst: 2, played: 1 }),
    ],
  },
});
const game = makeGameState({
  competitions: { [competition.id]: competition },
  clubs: Object.fromEntries(clubs.map((club) => [club.id, club])),
  players: Object.fromEntries(players.map((player) => [player.id, player])),
  seasons: [season],
  currentSeasonId: season.id,
});

describe('read models', () => {
  it('sorts tables and reports progress', () => {
    expect(getCompetitionTable(season, competition.id).map((row) => row.clubId)).toEqual([
      'club:0', 'club:2', 'club:3', 'club:1',
    ]);
    expect(getCompetitionProgress(season, competition.id)).toEqual({ played: 1, total: 3 });
  });

  it('finds top scorers and assists', () => {
    expect(getTopScorers(game, season.id, competition.id).map((row) => row.playerId)).toEqual(['player:a', 'player:b']);
    expect(getTopScorers(game, season.id, competition.id)[0]).toMatchObject({ goals: 5, assists: 2 });
  });

  it('orders upcoming and featured fixtures by date and reputation', () => {
    expect(getUpcomingFixtures(season, 2).map((fixture) => fixture.id)).toEqual(['fixture:2', 'fixture:3']);
    expect(getFeaturedFixtures(game, season, 2, 1)[0].id).toBe('fixture:2');
  });

  it('reports the transfer window', () => {
    expect(getTransferWindowStatus(season)).toEqual({ open: false, label: 'Window closed' });
    expect(getTransferWindowStatus({ ...season, currentWeek: 18 })).toEqual({ open: true, label: 'Mid-season window open' });
    expect(getTransferWindowStatus({ ...season, phase: 'offseason', offseasonWeek: 3 })).toEqual({ open: true, label: 'Off-season window open' });
  });
});
```

- [ ] **Step 3: Implement `src/features/queries.ts`**

Add:

```ts
export interface ScorerRow { playerId: PlayerId; name: string; clubId: ClubId | null; goals: number; assists: number; appearances: number; }
export function getCompetitionTable(season: Season, competitionId: CompetitionId): Standing[];
export function getCompetitionProgress(season: Season, competitionId: CompetitionId): { played: number; total: number };
export function getCompetitionFixtures(season: Season, competitionId: CompetitionId, week?: number): Fixture[];
export function getUpcomingFixtures(season: Season, week: number): Fixture[];
export function getFeaturedFixtures(state: GameState, season: Season, week: number, limit: number): Fixture[];
export function getRecentMatches(season: Season, limit: number): Match[];
export function getTopScorers(state: GameState, seasonId: SeasonId, competitionId?: CompetitionId, limit = 10): ScorerRow[];
export function getTransferWindowStatus(season: Season): { open: boolean; label: string };
export function getOffseasonProgress(season: Season): { week: number; total: 8; complete: boolean };
export function getChampion(state: GameState, seasonId: SeasonId, competitionId: CompetitionId): ClubId | null;
```

Rules:
- Table uses `sortStandings`.
- Progress: total = fixtures for that competition; played = completed fixture count. Works for domestic and UCL/UEL.
- Fixtures sorted by week, date, id; optional week filter.
- Upcoming: scheduled fixtures for the given week sorted date/id.
- Featured: upcoming for the current week, sort by combined club reputation descending, then date/id; fall back to the next scheduled week if the current week has none.
- Top scorers:
  - Current season (`season.id === state.currentSeasonId`): use `player.seasonStats`; for a competition filter require `season.competitionClubs[competitionId]?.includes(player.clubId ?? '')` and `appearances > 0`.
  - Past season: use `player.clubHistory` entries for that season whose club is in the competition; sum goals/assists/appearances.
  - If no competition filter, include all domestic and European clubs; avoid double-counting history entries.
  - Sort goals desc, assists desc, name asc; tie-break deterministic.
- Transfer status:
  - Off-season: open, label "Off-season window open".
  - Regular week 18–21: open, "Mid-season window open".
  - Otherwise closed, "Window closed".
- Off-season progress: `{ week: season.offseasonWeek, total: 8, complete: season.offseasonWeek >= 8 }`.
- Champion: competition fixtures all completed and at least one fixture; return table[0]?.clubId ?? null. For UCL/UEL use `continentalStages[competitionId] === 'complete'` and table[0] (league phase winner is not the champion). For European competitions, find the `stage === 'final'` fixture with a completed match and return `getMatchWinner(match)`.

- [ ] **Step 4: Write the failing dashboard test**

`src/features/dashboard/DashboardPage.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeClub, makeCompetition, makeGameState, makeSeason, makeStanding } from '../../test/fixtures';
import { DashboardPage } from './DashboardPage';

function setup() {
  const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
  const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
  const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    competitionClubs: { [competition.id]: [a.id, b.id] },
    standings: { [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1 }),
    ] },
  });
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
}

beforeEach(setup);

describe('DashboardPage', () => {
  it('renders the season, league table, and transfer state', () => {
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Mini League')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText(/window closed/i)).toBeInTheDocument();
    expect(screen.getByText(/no transfers yet/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 5: Implement `DashboardPage`**

- If no career, return `null` (the layout shows the empty state).
- `PageHeader` title "Dashboard", eyebrow `2025/26`, description `Week 1 · Regular season`.
- Season status cards:
  - "Season" card: week, phase, fixtures played/total across all competitions.
  - "Transfer window" card from `getTransferWindowStatus`.
  - "Career" card: seed, clubs, players, seasons.
- "Featured this week": up to 6 `getFeaturedFixtures`; each shows competition, date, clubs/logos, score or kickoff, link to match if completed.
- "League tables": for each domestic competition, a `Card` with compact table showing top 4 and bottom 2 (deduplicated when the league has ≤6 teams); columns Pos, Club, P, GD, Pts. Link "View league".
- "Top scorers": `getTopScorers(game, season.id, undefined, 8)`; show player, club, goals, assists; link to player.
- "Latest transfers": last 8 `season.transfers` reverse chronological; show player/staff name, from → to, fee; link to transfers page. Empty state "No transfers yet".
- If off-season: replace "Featured this week" with an "Off-season" card showing progress `offseasonWeek/8`, a `ProgressBar`, latest transfers, and the next action label. Include "Season review" with champion of each competition via `getChampion`; for UCL/UEL show winner.
- Use only grid/stack Tailwind classes; responsive single column below `lg`.

- [ ] **Step 6: Implement competitions list and detail**

`CompetitionsPage`:
- `PageHeader` "Competitions".
- Group all competitions: "Top divisions" (`type === 'league' && tier === 1`), "Second divisions" (`tier === 2`), "European" (`type === 'continental'`).
- Each card: `CompetitionLogo`, name, team count, current leader/champion via `getChampion`, progress, link.
- Add a link to `/fixtures`.

`SeasonSelector`:
```tsx
export function SeasonSelector({ seasons, value, onChange }: {
  seasons: Season[];
  value: SeasonId;
  onChange: (seasonId: SeasonId) => void;
}) {}
```
Use a labelled `<Select>` with label "Season", newest first, option label `2025/26`.

`CompetitionPage`:
- `useParams<{ competitionId: string }>()`, `useSearchParams`, store career.
- If missing career/competition return `EmptyState`.
- `seasons` newest first; selected season from `?season=` or current. `SeasonSelector` writes the query parameter.
- Header: logo, name, country/type, team count; actions: "Fixtures" link.
- Tabs (uncontrolled, `defaultValue="table"`):
  - **Table**:
    - Domestic: full `DataTable` with Pos, Club, P, W, D, L, GF, GA, GD, Pts, Form. Use `ClubLogo` and `Link`. Add a `Zone` column or row accent:
      - tier 1: top 8 "European places" and bottom 3 "Relegation".
      - tier 2: top 2 "Promotion", positions 3–6 "Play-offs"; note "No relegation from the second tier".
    - European: league phase table with 36 rows; note stage; bracket below via `KnockoutBracket`.
    - Second division: `PlayoffBracket` below the table when playoff fixtures exist or after week 34.
  - **Fixtures**: filter by week select ("All weeks" + 1..34); group by week; each row date, home, score, away, status; completed rows link to `/matches/:matchId`.
  - **Stats**: top scorers and assists for the selected competition; table with player, club, apps, goals, assists.
  - **Clubs**: grid of club cards with logo, name, stadium, reputation; link to club page.
- For a domestic competition, table rows come from `season.standings[competitionId]`; if empty, show `EmptyState` "No table data for this season."
- Use `getCompetitionTable`, not raw standings.

`KnockoutBracket`:
- Read all fixtures for the competition with stage not null and not `league_phase`, group by stage (`playoff`, `round_of_16`, `quarter_final`, `semi_final`, `final`) and round; show two-legged ties with both legs and aggregate via match scores; highlight winner with `getMatchWinner`/aggregate. If no fixtures, empty state "Knockout fixtures appear after the league phase."
- No away-goals rule text: "Aggregate level after 180 minutes: extra time, then penalties."

`PlayoffBracket`:
- Show semifinals (3v6, 4v5) and final from `stage === 'playoff'` fixtures for a second division; each single match with winner; note "Single match; level after 90 minutes goes to extra time and penalties."

`src/features/competitions/CompetitionPage.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makeSeason, makeStanding,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionPage } from './CompetitionPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [a.id, b.id] },
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1, goalsFor: 2, goalsAgainst: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1, goalsFor: 1, goalsAgainst: 2 }),
    ],
  },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('CompetitionPage', () => {
  it('shows the league table and switches to the clubs tab', () => {
    render(
      <MemoryRouter initialEntries={['/competitions/competition:mini']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Mini League' })).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    expect(screen.getByRole('link', { name: /Alpha/ })).toBeInTheDocument();
  });
});
```

- [ ] **Step 7: Replace placeholder routes**

In `src/app/router.tsx`, import the new pages and use:
- `index: <DashboardPage />`
- `competitions: <CompetitionsPage />`
- `competitions/:competitionId: <CompetitionPage />`

Leave other placeholders for later tasks.

- [ ] **Step 8: Run tests and typecheck**

Run: `npm run test -- src/features/queries.test.ts src/features/dashboard/DashboardPage.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```powershell
git add src/features/queries.ts src/features/queries.test.ts src/features/dashboard src/features/competitions src/components/domain/SeasonSelector.tsx src/app/router.tsx src/domain/selectors.ts src/domain/selectors.test.ts
git commit -m "feat: add dashboard and competition pages"
```

### Task 26: Club, player, staff, and referee pages

**Files:**
- Create: `src/features/clubs/ClubsPage.tsx`, `ClubPage.tsx`, `ClubPage.test.tsx`
- Create: `src/features/players/PlayersPage.tsx`, `PlayerPage.tsx`, `PlayersPage.test.tsx`
- Create: `src/features/staff/StaffPage.tsx`, `StaffMemberPage.tsx`
- Create: `src/features/referees/RefereesPage.tsx`, `RefereePage.tsx`
- Create: `src/lib/useDebouncedValue.ts`, `src/lib/useDebouncedValue.test.ts`
- Modify: `src/features/queries.ts`, `src/app/router.tsx`
- Test: `src/features/clubs/ClubPage.test.tsx`, `src/features/players/PlayersPage.test.tsx`, `src/lib/useDebouncedValue.test.ts`

**Interfaces:**
- Consumes: `getClubPlayers`, `getClubStaff`, `getOverallRating`, `getAge`, `formatMoney`, query helpers, domain components.
- Produces: club/player/staff/referee list and detail pages; `getClubHonors`, `getPlayerRecentRatings`, `getClubSeasonHistory`, `getRefereeStats`, `useDebouncedValue`.

- [ ] **Step 1: Add query helpers and tests**

Append to `src/features/queries.ts`:

```ts
export interface ClubHonor { seasonId: SeasonId; competitionId: CompetitionId; label: string; }
export interface RecentRating { matchId: MatchId; date: string; competitionId: CompetitionId; rating: number; opponentClubId: ClubId; }
export interface ClubSeasonRow { seasonId: SeasonId; seasonYear: number; competitionId: CompetitionId; position: number; points: number; played: number; }
export interface RefereeStats { matches: number; yellowCards: number; redCards: number; penalties: number; cardsPerMatch: number; }

export function getClubHonors(state: GameState, clubId: ClubId): ClubHonor[];
export function getPlayerRecentRatings(state: GameState, playerId: PlayerId, limit?: number): RecentRating[];
export function getClubSeasonHistory(state: GameState, clubId: ClubId): ClubSeasonRow[];
export function getRefereeStats(state: GameState, refereeId: RefereeId): RefereeStats | null;
```

Rules:
- Honors: a completed domestic season counts when the club is in `season.competitionClubs[competitionId]` and the final sorted standings leader is the club. A European honor counts when the `stage === 'final'` fixture is completed and `getMatchWinner` is the club. Return newest first.
- Recent ratings: iterate seasons newest to oldest, matches newest to oldest; include a match when `match.playerRatings[playerId]` is a number and the player appeared in one of the lineups. Determine opponent from the club opposite the player's side in that match. Stop at `limit` (default 5).
- Club season history: for each season where the club appears in a domestic `competitionClubs` list, find its row in `standings`; position is index + 1 after `sortStandings`; include points/played. Newest first.
- Referee stats: read the `Referee` record; `cardsPerMatch = matches === 0 ? 0 : (yellowCards + redCards) / matches`, rounded to 2 decimals. Return null when missing.

Tests:
- Build a mini season with a completed fixture and standings; assert `getClubSeasonHistory` returns position 1, `getPlayerRecentRatings` returns one rating, `getClubHonors` only when all fixtures are completed, and `getRefereeStats` computes cards per match.

- [ ] **Step 2: Implement `useDebouncedValue`**

```ts
export function useDebouncedValue<T>(value: T, delayMs = 250): T;
```

Use `useEffect` with `setTimeout` and cleanup. Test with `vi.useFakeTimers()`: initial value returns immediately, then advances timers to the debounced value.

- [ ] **Step 3: Implement `ClubsPage`**

- `PageHeader` "Clubs".
- Filters in a `Card`: text search, competition select, sort select (Name, Reputation, Squad size).
- Data from `state.clubs`; squad size from `getClubPlayers` per club (memoize counts in a `Map`).
- `DataTable` columns: Club (logo + link), League, City, Stadium, Reputation, Squad.
- Default sort by name. Search matches name, short name, city.
- Paginate at 50 clubs per page with Previous/Next buttons and a "Page X of Y" label.
- Link each row via the club name; no row-level click.
- URL state is optional; keep local state in phase 1.

- [ ] **Step 4: Implement `ClubPage`**

- `useParams` club ID; if missing return `EmptyState`.
- Header: `ClubLogo size={64}`, name, country flag/name, city, stadium, capacity, founded; league link; staff cards with head coach/assistant links.
- Summary stats: squad size, average overall, payroll (`getClubPayroll`), transfer budget, wage budget, reputation.
- `Tabs` with `defaultValue="squad"`:
  - **Squad**: group active players by `POSITION_GROUP`; each group is a `DataTable` with columns Player (flag/name link), Pos, Age, Overall, Value, Contract. Use `getOverallRating`. The group headings are "Goalkeepers", "Defenders", "Midfielders", "Forwards". Show 26 players when fit.
  - **Fixtures**: current season fixtures involving the club, sorted by week/date; show competition short name, week, opponent, home/away, score/status; completed rows link to match. Add a competition filter.
  - **History**: `getClubSeasonHistory` table (season, competition, position, points, played); honors list from `getClubHonors`; promotion/relegation timeline from `club.promotionHistory` with season, from → to, type. Empty states when a club has only the current season.
- Add a "Back to clubs" link.

`ClubPage.test.tsx`:
- Mini career with one club and two players (one GK, one ST), staff, a completed fixture, standings.
- Render route `/clubs/club:a` with `createMemoryRouter` or `MemoryRouter` + `Routes`.
- Assert club name, "Goalkeepers"/"Forwards", player links, payroll, staff names; switch to History tab and assert season row.

- [ ] **Step 5: Implement `PlayersPage`**

- `PageHeader` "Players" with count "5,148 players" (derived).
- Filter card:
  - search input (debounced 250ms, matches `displayName` and `fullName`, case-insensitive, accent-insensitive via `normalize('NFD').replace(/\p{Diacritic}/gu, '')`).
  - competition select; club select filtered by selected competition (or all); position select; nationality select; age min/max; minimum value.
  - "Reset filters" button.
- Filter active players and retired players? Requirement includes all players; include retired with a status column but default show active only. Add a "Retired" toggle; default off.
- Sort by Name, Overall, Value, Age; default Name.
- Pagination 50 per page. Show total filtered count. Scroll to top on page change.
- `DataTable` columns: Player (flag, name link), Club (logo/name link), Pos, Age, Nat, Overall, Value, Contract.
- Use `useMemo` for filtered/sorted lists; avoid recomputing on every render.
- `PlayersPage.test.tsx`:
  - Mini career with two players and one club; render with MemoryRouter.
  - Assert both names; type a search query that matches one; assert the other disappears after the debounce (use `vi.useFakeTimers` or `waitFor` with real timers).
  - Assert count text updates.

- [ ] **Step 6: Implement `PlayerPage`**

- Header: flag, display name, full name (show "Known as" when different), club link, position badges, age at season start, nationality/second nationality, naturalized marker, value, salary, contract, retired/free-agent badges.
- Attribute card: eight bars (Pace, Shooting, Passing, Dribbling, Defending, Physical, Goalkeeping, Potential) with numeric values and `aria-valuenow`; overall and position rating.
- Season stats card: appearances, goals, assists, yellow/red, minutes, average rating (`getAverageRating`).
- Recent form: `getPlayerRecentRatings`; show date, opponent, rating badge; empty state "No match ratings yet."
- Club history table: season, club, apps, goals, assists. Sort newest first.
- Transfer history table: season, from, to, fee. Resolve club names; `null` displays "Free agent".
- Injury history table: type, weeks out, occurred week; current injury alert.
- Back link to players.

- [ ] **Step 7: Implement staff and referee pages**

`StaffPage`:
- Filters: search, club, role (`head_coach`/`assistant`), nationality.
- DataTable: name link, role label ("Head coach"/"Assistant"), club, nationality flag, age, contract, salary.
- Pagination 50.

`StaffMemberPage`:
- Header with name, role, club link, flag, age, contract, salary.
- Attribute card: Tactics, Motivation, Youth, Negotiation with bars.
- History table from `clubHistory` (season, club, role).
- Back link.

`RefereesPage`:
- DataTable: name link, nationality flag, age, matches, yellow cards, red cards, penalties, cards/match.
- Filters: search, nationality; sort by matches/cards per match.

`RefereePage`:
- Header with name, flag, age.
- Stats cards: matches, yellow cards, red cards, penalties, cards/match.
- Recent matches: current and past seasons where `match.refereeId === referee.id`, newest first, limit 20; link to match; show competition, date, clubs, score, cards from match stats.
- Back link.

- [ ] **Step 8: Replace placeholder routes**

Update `src/app/router.tsx`:
- `clubs` → `ClubsPage`; `clubs/:clubId` → `ClubPage`.
- `players` → `PlayersPage`; `players/:playerId` → `PlayerPage`.
- `staff` → `StaffPage`; `staff/:staffId` → `StaffMemberPage`.
- `referees` → `RefereesPage`; `referees/:refereeId` → `RefereePage`.

- [ ] **Step 9: Run tests and typecheck**

Run: `npm run test -- src/features/clubs/ClubPage.test.tsx src/features/players/PlayersPage.test.tsx src/lib/useDebouncedValue.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 10: Commit**

```powershell
git add src/features/clubs src/features/players src/features/staff src/features/referees src/features/queries.ts src/lib/useDebouncedValue.ts src/lib/useDebouncedValue.test.ts src/app/router.tsx
git commit -m "feat: add club, player, staff, and referee pages"
```

### Task 27: Fixtures and match detail pages

**Files:**
- Create: `src/features/matches/FixturesPage.tsx`, `FixturesPage.test.tsx`
- Create: `src/features/matches/MatchPage.tsx`, `MatchPage.test.tsx`
- Create: `src/features/matches/MatchTimeline.tsx`, `MatchLineups.tsx`, `MatchStats.tsx`
- Modify: `src/features/queries.ts`, `src/app/router.tsx`
- Test: the two new test files

**Interfaces:**
- Consumes: `Match`, `MatchEvent`, `Fixture`, `MatchStats`, `Lineup`; `getMatchWinner`; UI tabs/table/badges; `currentSeason`.
- Produces: fixture browser and match detail with Timeline, Lineups, Statistics tabs.

- [ ] **Step 1: Add match/fixture queries**

Append to `src/features/queries.ts`:

```ts
export interface MatchWithSeason { season: Season; match: Match; }
export interface FixtureFilter {
  seasonId: SeasonId;
  competitionId?: CompetitionId;
  week?: number;
  clubId?: ClubId;
}
export function findMatch(state: GameState, matchId: MatchId): MatchWithSeason | null;
export function getFilteredFixtures(state: GameState, filter: FixtureFilter): Fixture[];
export function getMatchEventLabel(event: MatchEvent, state: GameState): string;
```

Rules:
- `findMatch` scans seasons newest to oldest, then `season.matches[matchId]`; return null if missing.
- `getFilteredFixtures` uses the selected season and optional competition/week/club filters; sort by week, date, id.
- `getMatchEventLabel` resolves player/club names and returns a plain-English label used by both the UI and tests:
  - goal/penalty_goal/own_goal include scorer and score after;
  - cards include player and card type;
  - substitution includes off/on names;
  - injury includes player and detail;
  - neutral events use `detail` when present.
  Keep the function deterministic and free of React.

Add tests for `findMatch` (found/missing), `getFilteredFixtures` (club filter excludes other games), and a goal label containing the scorer and score.

- [ ] **Step 2: Write the failing fixtures-page test**

`src/features/matches/FixturesPage.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { FixturesPage } from './FixturesPage';

const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const fixture = makeFixture({
  id: 'fixture:1', seasonId: 'season:2025-26', competitionId: competition.id,
  week: 1, date: '2025-08-09', homeClubId: a.id, awayClubId: b.id,
  status: 'completed', homeScore: 2, awayScore: 1, matchId: 'match:1',
});
const match = makeMatch({
  id: 'match:1', fixtureId: fixture.id, competitionId: competition.id, week: 1,
  date: fixture.date, homeClubId: a.id, awayClubId: b.id, homeScore: 2, awayScore: 1,
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025, currentWeek: 2,
  competitionClubs: { [competition.id]: [a.id, b.id] },
  fixtures: [fixture], matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('FixturesPage', () => {
  it('lists fixtures and links completed matches', () => {
    render(<MemoryRouter><FixturesPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Fixtures' })).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /2\s*[–-]\s*1|view match/i })).toHaveAttribute('href', '/matches/match:1');
  });
});
```

- [ ] **Step 3: Implement `FixturesPage`**

- `PageHeader` "Fixtures".
- Filters: season select (all seasons, newest first), competition select (All competitions + 12), week select (All weeks + 1–34), club select (All clubs + 198; group by competition in an optgroup or keep simple).
- Default season = current season; default week = current week; default competition = all.
- Group fixtures by date. Each fixture row:
  - competition short name, week;
  - home club logo + name, score (`homeScore–awayScore`) or time/status, away club;
  - if completed and `matchId`, the score is a link to `/matches/:matchId` labelled "View match";
  - status badge "Scheduled"/"Completed".
- Use `getFilteredFixtures`.
- Empty state "No fixtures match these filters."
- Pagination is unnecessary per week/competition, but when "All weeks" is chosen render at most 100 rows with a "Load more" button, or keep all with virtualization? Use a simple "Show 100 more" state to avoid rendering 4,000 rows at once.

- [ ] **Step 4: Write the failing match-page test**

`src/features/matches/MatchPage.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makeMatch, makePlayer, makeReferee, makeSeason, makeStaff,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { MatchPage } from './MatchPage';

const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
const home = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const away = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const homePlayers = ['GK', 'ST', 'CM'].map((position, index) => makePlayer({
  id: `player:h${index}`, clubId: home.id, position: position as never,
  displayName: `Home ${index}`, firstName: 'Home', lastName: String(index),
}));
const awayPlayers = ['GK', 'ST', 'CM'].map((position, index) => makePlayer({
  id: `player:a${index}`, clubId: away.id, position: position as never,
  displayName: `Away ${index}`, firstName: 'Away', lastName: String(index),
}));
const players = Object.fromEntries([...homePlayers, ...awayPlayers].map((player) => [player.id, player]));
const referee = makeReferee({ id: 'referee:1', displayName: 'Ref One' });
const homeCoach = makeStaff({ id: 'staff:h', clubId: home.id, role: 'head_coach', displayName: 'Coach Home' });
const awayCoach = makeStaff({ id: 'staff:a', clubId: away.id, role: 'head_coach', displayName: 'Coach Away' });
const match = makeMatch({
  id: 'match:1', fixtureId: 'fixture:1', competitionId: competition.id, week: 1, date: '2025-08-09',
  homeClubId: home.id, awayClubId: away.id, homeScore: 2, awayScore: 1,
  homeLineup: { formation: '4-3-3', starters: homePlayers.map((p) => p.id), bench: [], captainId: homePlayers[1].id },
  awayLineup: { formation: '4-4-2', starters: awayPlayers.map((p) => p.id), bench: [], captainId: awayPlayers[1].id },
  homeCoachId: homeCoach.id, awayCoachId: awayCoach.id, refereeId: referee.id,
  events: [
    { id: 'event:1', minute: 12, type: 'goal', clubId: home.id, playerId: homePlayers[1].id, relatedPlayerId: homePlayers[2].id, scoreAfter: { home: 1, away: 0 } },
    { id: 'event:2', minute: 45, type: 'half_time', scoreAfter: { home: 1, away: 0 } },
    { id: 'event:3', minute: 67, type: 'yellow_card', clubId: away.id, playerId: awayPlayers[2].id },
    { id: 'event:4', minute: 90, type: 'full_time', scoreAfter: { home: 2, away: 1 } },
  ],
  stats: {
    home: { possession: 55, shots: 12, shotsOnTarget: 5, corners: 4, fouls: 10, offsides: 2, yellowCards: 1, redCards: 0, xg: 1.7 },
    away: { possession: 45, shots: 8, shotsOnTarget: 3, corners: 2, fouls: 12, offsides: 1, yellowCards: 2, redCards: 0, xg: 1.1 },
  },
  playerRatings: Object.fromEntries([...homePlayers, ...awayPlayers].map((player) => [player.id, 7.1])),
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025, competitionClubs: { [competition.id]: [home.id, away.id] },
  matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition }, clubs: { [home.id]: home, [away.id]: away },
      players, staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
      referees: { [referee.id]: referee }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('MatchPage', () => {
  it('shows the score, timeline tabs, lineups, and statistics', () => {
    render(
      <MemoryRouter initialEntries={['/matches/match:1']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Ref One')).toBeInTheDocument();
    expect(screen.getByLabelText('Match score')).toHaveTextContent('2–1');
    expect(screen.getByText(/Home 1/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    expect(screen.getByText('Home 0')).toBeInTheDocument();
    expect(screen.getByText('4-3-3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
    expect(screen.getByText('Possession')).toBeInTheDocument();
    expect(screen.getByText('55%')).toBeInTheDocument();
  });
});
```

The test fixture uses `Referee.name`/`Staff.name`; if those fields are not in the domain types, use `displayName`/`firstName`/`lastName` instead. Check Task 2 and use the actual fields. Adjust the test to the real `Referee`/`Staff` shapes (both have `firstName`, `lastName`, `displayName`).

- [ ] **Step 5: Implement `MatchPage` and the three panels**

`MatchPage`:
- `useParams` matchId; `findMatch`; if missing, `EmptyState` "Match not found" with a link to fixtures.
- Header:
  - competition logo/name link, week and stage label (`stageLabel` helper: `league_phase` → "League phase", `playoff` → "Play-off", etc.).
  - date formatted with `formatDate`.
  - home club link/logo and away club link/logo.
  - score line with `homeScore–awayScore`; penalty score `(4–3 pens)` when present; `duration === 120` label "After extra time"; final/aggregate not required.
  - referee link and coach links.
- Tabs (uncontrolled):
  - Timeline panel `<MatchTimeline match={match} state={state} />`.
  - Lineups panel `<MatchLineups ... />`.
  - Statistics panel `<MatchStats ... />`.
- A "Back to fixtures" link.

`MatchTimeline`:
- Filter events to meaningful types; sort by minute, preserve stable order for same-minute events.
- Neutral events (`half_time`, `full_time`, `extra_time_start`, `extra_time_end`, `penalty_shootout_end`) render as centered dividers with a label.
- Event rows: minute badge, icon (Lucide: Goal, Square, ArrowLeftRight, HeartPulse, StickyNote), sentence from `getMatchEventLabel`, optional score badge.
- Use `role="list"` and `role="listitem"`.
- Empty state "No events recorded."

`MatchLineups`:
- Two-column responsive grid, home and away.
- Each side: club logo/name, formation, coach link; "Starting XI" list of 11 with position badge, player link, captain marker text "(C)"; "Bench" list of 7.
- Resolve missing players with "Unknown player" instead of crashing.
- No pitch graphic.

`MatchStats`:
- `StatRow` component with label, home value, away value, and a two-sided bar. Possession displays `%`; xG one decimal. All rows have accessible text "Home 12, Away 8".
- Include possession, shots, shots on target, corners, fouls, offsides, yellow cards, red cards, xG.
- Use `aria-label` on each bar.

- [ ] **Step 6: Replace placeholder routes**

In `src/app/router.tsx`:
- `fixtures` → `FixturesPage`
- `matches/:matchId` → `MatchPage`

- [ ] **Step 7: Run tests and typecheck**

Run: `npm run test -- src/features/matches/FixturesPage.test.tsx src/features/matches/MatchPage.test.tsx`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add src/features/matches src/features/queries.ts src/app/router.tsx
git commit -m "feat: add fixture browser and match timeline"
```

### Task 28: Transfers, global search, and data management

**Files:**
- Create: `src/features/transfers/TransfersPage.tsx`, `TransfersPage.test.tsx`
- Create: `src/features/search/SearchPage.tsx`, `SearchPage.test.tsx`
- Create: `src/features/data/DataPage.tsx`, `ImportPreviewModal.tsx`, `DataPage.test.tsx`
- Create: `src/lib/normalize.ts`, `src/lib/normalize.test.ts`
- Modify: `src/lib/exportImport.ts`, `src/lib/format.ts`, `src/app/router.tsx`
- Test: the four new test files

**Interfaces:**
- Consumes: `parseExportJson`, `createExportEnvelope`, `downloadCareerExport`, `estimateExportBytes`; `useCareerStore`; `getStorageEstimate`; UI/domain components.
- Produces: transfer browser, grouped global search, data/export/import page.

- [ ] **Step 1: Add export-size estimation**

Append to `src/lib/exportImport.ts`:

```ts
export function estimateExportBytes(state: GameState, appVersion = APP_VERSION): number;
```

It creates the envelope with a fixed `exportedAt` and returns the UTF-8 byte length of `serializeExport`. Add a test: a mini career returns a positive size and grows when a player is added.

- [ ] **Step 2: Write the failing transfers-page test**

`src/features/transfers/TransfersPage.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makePlayer, makeSeason,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { TransfersPage } from './TransfersPage';

const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
const from = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const to = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const player = makePlayer({ id: 'player:a', clubId: to.id, displayName: 'Moved Player' });
const transfer = {
  id: 'transfer:1', seasonId: 'season:2025-26', type: 'player' as const, window: 'midseason' as const,
  week: 18, playerId: player.id, fromClubId: from.id, toClubId: to.id, fee: 5_000_000, salary: 100_000,
};
const season = makeSeason({
  id: 'season:2025-26', year: 2025, currentWeek: 18,
  competitionClubs: { [competition.id]: [from.id, to.id] }, transfers: [transfer],
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition }, clubs: { [from.id]: from, [to.id]: to },
      players: { [player.id]: player }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('TransfersPage', () => {
  it('lists transfers with club names and the window status', () => {
    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Transfers' })).toBeInTheDocument();
    expect(screen.getByText(/mid-season window open/i)).toBeInTheDocument();
    expect(screen.getByText('Moved Player')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Beta').length).toBeGreaterThan(0);
    expect(screen.getByText('€5.0m')).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Implement `TransfersPage`**

- `PageHeader` "Transfers" with description "All player and staff moves across the career."
- Window-status card using `getTransferWindowStatus(currentSeason)` plus total transfer count and total fees.
- Filters: season select (all seasons), window select (All/Mid-season/Off-season), type (All/Players/Staff), club select, search input.
- For each season newest first, group its transfers; within a season sort by `week` descending then `id`. If "All seasons", show season headings.
- `DataTable` columns: Season, Week, Window, Type, Person (player/staff link), From, To, Fee, Salary. Resolve names; null club → "Free agent"; staff link to `/staff/:id`, player to `/players/:id`. Format fees with `formatMoney`.
- Empty state "No transfers match these filters."
- Paginate at 100 rows when all seasons are selected.

- [ ] **Step 4: Write the failing search-page test**

`src/features/search/SearchPage.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { SearchPage } from './SearchPage';

const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', teamCount: 1, tier: 1, type: 'league' });
const club = makeClub({ id: 'club:a', name: 'Alpha Athletic', competitionId: competition.id });
const player = makePlayer({ id: 'player:a', clubId: club.id, displayName: 'Nico Alpha' });
const season = makeSeason({ id: 'season:2025-26', competitionClubs: { [competition.id]: [club.id] } });

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition }, clubs: { [club.id]: club },
      players: { [player.id]: player }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('SearchPage', () => {
  it('groups matching clubs and players', () => {
    render(<MemoryRouter initialEntries={['/search?q=alpha']}><SearchPage /></MemoryRouter>);
    expect(screen.getByText('Clubs')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Athletic' })).toBeInTheDocument();
    expect(screen.getByText('Players')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nico Alpha/ })).toBeInTheDocument();
  });
});
```

- [ ] **Step 5: Implement `SearchPage`**

- Read `q` from `useSearchParams`; trim and debounce 200ms.
- If empty, `EmptyState` "Search the database" with examples.
- Group matches:
  - Clubs: name/shortName/city/stadium.
  - Players: displayName/fullName; include club name in the link text or secondary text.
  - Staff: displayName/fullName; role/club.
  - Referees: displayName/fullName.
  - Competitions: name/shortName.
- Limit 20 per group; show "Showing 20 of N" when truncated.
- Each result is a `Link` to its detail page; players/staff/referees show `Flag` and current club.
- Empty result `EmptyState` "No results for “…”."
- Search is accent-insensitive and case-insensitive. Extract the helper used by `PlayersPage` to `src/lib/normalize.ts` as `normalizeText(value: string): string` (NFD decomposition, strip `\p{Diacritic}`, lowercase, trim). `src/lib/normalize.test.ts` asserts `normalizeText('  Kylian Mbappé ') === 'kylian mbappe'` and that two differently accented spellings compare equal. Refactor `PlayersPage` to import it.

- [ ] **Step 6: Write the failing data-page test**

`src/features/data/DataPage.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGameState, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { DataPage } from './DataPage';

const replaceCareer = vi.fn();
beforeEach(() => {
  const season = makeSeason({ id: 'season:2025-26' });
  useCareerStore.setState({
    career: makeGameState({ seed: 'seed-123', seasons: [season], currentSeasonId: season.id }),
    status: 'ready', error: null, restoredFromBackup: false,
    init: async () => undefined,
    replaceCareer,
  });
  replaceCareer.mockReset();
});

describe('DataPage', () => {
  it('shows the career summary and rejects an invalid import without replacing it', async () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);
    expect(screen.getByDisplayValue('seed-123')).toBeInTheDocument();
    expect(screen.getByText(/1 club/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/import career file/i);
    const file = new File(['{not json'], 'broken.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/not valid json/i));
    expect(replaceCareer).not.toHaveBeenCalled();
  });
});
```

The test's mini career has only one competition, so the summary should not hard-code 198; assert the actual counts `1 club`, `1 player`, `1 competition` or use regex based on the state. Adjust the assertion to the mini state's counts.

- [ ] **Step 7: Implement `DataPage` and `ImportPreviewModal`**

`DataPage`:
- `PageHeader` "Data".
- Career card: seed (read-only input so the test can find it), season label, week/phase, counts rendered as singular/plural labels (`1 club`, `1 player`, `1 competition`, etc.), created/updated dates.
- Export card:
  - Button "Export career JSON" calls `downloadCareerExport(career)`; on success set a status message with filename and formatted size.
  - Show `estimateExportBytes(career)` using `formatBytes` helper (add to `format.ts`) and a warning above 50 MB.
  - Over 50 MB: warning "Large career: export may take several seconds and the file may be too large to share easily."
- Import card:
  - `<label htmlFor="import-file">Import career file</label>` + `<input id="import-file" type="file" accept="application/json,.json" />`.
  - Drop zone with `onDragOver`/`onDrop`; same pipeline.
  - On file: `const text = await file.text(); const preview = parseExportJson(text); setPending(preview);`
  - On error: set `importError` and render `role="alert"`; do **not** call store.
  - `ImportPreviewModal` shows seed, season, week, phase, clubs, players, competitions, app/schema versions, exportedAt, file size; buttons "Cancel" and "Replace current career".
  - Confirm: `await replaceCareer(preview.envelope.career); navigate('/');` and close. If the store save fails, keep the modal open and show the error.
  - While reading/importing, disable controls and show a progress state.
- New career card:
  - Seed input default `crypto.randomUUID()` (fallback `Date.now().toString(36)` if unavailable), "Create new career" button.
  - If a career exists, open a confirmation modal "This replaces your current career. Export first if you want to keep it." Confirm calls `createCareer(seed)`.
  - Show validation error for an empty seed.
- Danger zone:
  - "Delete career" opens a confirmation modal; confirm calls `clearCareer()` and `deleteCareerDatabase()`, then shows the empty state.
- Storage card: `getStorageEstimate()` on mount; show usage/quota and percentage; show `navigator.storage.persisted()` if available; button "Request persistent storage" calls `navigator.storage.persist()`.
- About card: app version, schema version, season data 2025/26, disclaimer that all people are fictional, logo sources from `assets-manifest.json`, no backend.
- All UI in English; never show raw stack traces.

`ImportPreviewModal`:
```tsx
export interface ImportPreviewModalProps {
  preview: ImportPreview;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}
```
Use `Modal` and a description list; confirm button is danger-styled because it overwrites.

- [ ] **Step 8: Replace placeholder routes**

Update `src/app/router.tsx`:
- `transfers` → `TransfersPage`
- `search` → `SearchPage`
- `data` → `DataPage`

- [ ] **Step 9: Run tests and typecheck**

Run: `npm run test -- src/features/transfers/TransfersPage.test.tsx src/features/search/SearchPage.test.tsx src/features/data/DataPage.test.tsx src/lib/exportImport.test.ts src/lib/normalize.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 10: Commit**

```powershell
git add src/features/transfers src/features/search src/features/data src/features/players src/lib/exportImport.ts src/lib/normalize.ts src/lib/normalize.test.ts src/lib/format.ts src/app/router.tsx
git commit -m "feat: add transfers, search, and data management pages"
```

### Task 29: Full-career integration, accessibility, performance, and README

**Files:**
- Create: `src/test/fullCareer.test.ts`, `src/test/performance.test.ts`, `src/components/ui/Modal.test.tsx`, `README.md`
- Modify: `package.json`, `eslint.config.js`
- Test: the three new test files plus the complete suite

**Interfaces:**
- Consumes: every prior task.
- Produces: end-to-end proof, performance measurement, accessibility linting, project documentation.

- [ ] **Step 1: Add the full-career integration test**

`src/test/fullCareer.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { getClubPlayers, currentSeason } from '../domain/selectors';
import { createExportEnvelope, parseExportJson } from '../domain/schema';
import { findMatch, getChampion } from '../features/queries';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';
import { advanceOffseasonWeek, startNextSeason } from '../sim/season/offseason';

const DOMESTIC_IDS = [
  'competition:eng-premier-league', 'competition:eng-championship',
  'competition:esp-la-liga', 'competition:esp-laliga-hypermotion',
  'competition:ita-serie-a', 'competition:ita-serie-b',
  'competition:ger-bundesliga', 'competition:ger-2-bundesliga',
  'competition:fra-ligue-1', 'competition:fra-ligue-2',
];
const UCL = 'competition:uefa-champions-league';
const UEL = 'competition:uefa-europa-league';

describe('full career', () => {
  it('simulates a season, plays the off-season, starts the next season, and survives export/import', () => {
    const game = createNewGame('e2e-career');
    const oldSeason = currentSeason(game);

    for (let week = 0; week < 34; week += 1) advanceWeek(game);
    expect(oldSeason.phase).toBe('offseason');
    expect(oldSeason.currentWeek).toBe(34);
    expect(oldSeason.offseasonWeek).toBe(0);

    for (const competitionId of DOMESTIC_IDS) {
      const fixtures = oldSeason.fixtures.filter((fixture) => fixture.competitionId === competitionId);
      expect(fixtures.every((fixture) => fixture.status === 'completed')).toBe(true);
      const expectedMatches = (fixtures.length / 2) * 2;
      expect(oldSeason.standings[competitionId].reduce((sum, row) => sum + row.played, 0)).toBe(expectedMatches);
      expect(getChampion(game, oldSeason.id, competitionId)).toMatch(/^club:/);
    }
    expect(oldSeason.continentalStages[UCL]).toBe('complete');
    expect(oldSeason.continentalStages[UEL]).toBe('complete');
    expect(getChampion(game, oldSeason.id, UCL)).toMatch(/^club:/);
    expect(getChampion(game, oldSeason.id, UEL)).toMatch(/^club:/);
    expect(oldSeason.transfers.some((transfer) => transfer.window === 'midseason')).toBe(true);

    const oldMatchId = Object.keys(oldSeason.matches)[0];
    const oldEvents = oldSeason.matches[oldMatchId].events;

    for (let week = 0; week < 8; week += 1) {
      advanceOffseasonWeek(game);
      expect(oldSeason.offseasonWeek).toBe(week + 1);
    }
    expect(oldSeason.fixtures.filter((fixture) => fixture.stage === 'playoff')).toHaveLength(15);

    const nextSeason = startNextSeason(game);
    expect(game.seasons.map((season) => season.id)).toEqual([oldSeason.id, nextSeason.id]);
    expect(nextSeason.fixtures).toHaveLength(4046);
    expect(findMatch(game, oldMatchId)?.season.id).toBe(oldSeason.id);
    expect(findMatch(game, oldMatchId)?.match.events).toEqual(oldEvents);
    expect(Object.values(game.clubs).filter((club) => club.promotionHistory.length > 0)).toHaveLength(30);

    for (const club of Object.values(game.clubs)) {
      const squad = getClubPlayers(game.players, club.id);
      expect(squad.length).toBeGreaterThanOrEqual(22);
      expect(squad.length).toBeLessThanOrEqual(26);
    }

    const envelope = createExportEnvelope(game, '0.1.0', '2026-10-29T12:00:00.000Z');
    const text = JSON.stringify(envelope);
    const parsed = parseExportJson(text);
    expect(parsed.envelope.career).toEqual(JSON.parse(text).career);
    expect(findMatch(parsed.envelope.career, oldMatchId)?.match.events).toEqual(oldEvents);

    advanceWeek(game);
    expect(currentSeason(game).id).toBe(nextSeason.id);
    expect(Object.keys(currentSeason(game).matches).length).toBeGreaterThan(0);
  }, 300_000);
});
```

If the fixed seed produces no mid-season transfer, change the seed rather than weakening the assertion. The goal is to prove the window actually runs.

- [ ] **Step 2: Add the performance test**

`src/test/performance.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';

describe('phase-1 performance', () => {
  it('creates a world and simulates one week within the interaction budget', () => {
    const createStart = performance.now();
    const game = createNewGame('perf-career');
    const createMs = performance.now() - createStart;

    const weekStart = performance.now();
    advanceWeek(game);
    const weekMs = performance.now() - weekStart;

    console.info(`createNewGame: ${createMs.toFixed(0)} ms; advanceWeek: ${weekMs.toFixed(0)} ms`);
    expect(weekMs).toBeLessThan(5_000);
  }, 120_000);
});
```

Record the measured numbers in the final response. The 5-second guard is deliberately looser than the 3-second product target to avoid flaky CI; investigate manually if it approaches the guard.

- [ ] **Step 3: Add accessibility linting and a modal keyboard test**

```powershell
npm install -D eslint-plugin-jsx-a11y
```

Update `eslint.config.js` to include `jsxA11y.flatConfigs.recommended`. Fix all reported violations; do not disable rules globally. If a third-party or intentional exception is needed, add a narrow inline disable with a comment.

`src/components/ui/Modal.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

describe('Modal', () => {
  it('is a labelled dialog and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Confirm import" onClose={onClose}>
        <button type="button">Confirm</button>
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Confirm import' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
```

- [ ] **Step 4: Write `README.md`**

Include:
- Title and one-paragraph description: local-first men’s football simulation; 10 European leagues, UCL/UEL, real clubs/logos, fictional people.
- Feature list matching the spec: 198 clubs, 5,148 generated players, 36-team UCL/UEL, 34-week calendar, AI transfers, promotion/relegation, full historical timelines, JSON export/import.
- Fictional-content disclaimer and logo/data source note. State that the project is non-commercial and club logos remain the property of their owners; missing logos fall back to text badges.
- Quick start:
  ```powershell
  npm install
  npm run dev
  ```
- Scripts table: `dev`, `build`, `preview`, `lint`, `test`, `test:watch`, `typecheck`.
- How to play: create career → simulate week → transfer windows at weeks 18–21 → off-season 8 steps → new season; no user transfers.
- Data and save model: IndexedDB `gfd`, autosave, backup, export envelope fields, import validation, file size growth.
- Architecture map: `src/domain`, `src/data`, `src/sim`, `src/store`, `src/features`, `src/components`.
- Determinism and test strategy.
- Performance notes and targets.
- Known limitations: no national teams, tier 2 is the lowest, no user-controlled transfers, no 2D pitch, logos may fall back, initial export 15–30 MB and grows.
- Deployment: static `dist/` to Vercel/Netlify/Cloudflare Pages; no backend or environment variables.
- Browser support: modern desktop Chrome/Firefox/Safari with Web Workers and IndexedDB.

- [ ] **Step 5: Run the complete verification suite**

```powershell
npm run lint
npm run typecheck
npm run test
npm run build
```

Expected: all commands pass. The full test suite includes the 34-week integration test and may take several minutes; do not reduce the timeout or skip it.

- [ ] **Step 6: Run the manual smoke checklist**

Start `npm run dev` and check:
- First load shows the create/import career prompt; creating a career with the default seed reaches the dashboard.
- Dashboard shows 10 domestic league tables, top scorers, transfer state, and featured fixtures.
- Simulating a week updates tables, results, player stats, and the match detail.
- Week 17/18 shows the mid-season transfer-window badge and transfer records.
- Competition page tabs work for a top league, a second division, UCL, and UEL; the UCL/UEL bracket appears after the league phase.
- Club → player → back navigation works; player history/transfer/injury sections render.
- Staff and referee lists/profile pages render.
- Fixtures page can select an older season and open an old match; all three match tabs render.
- Data page exports a JSON file; re-importing it shows the preview and restores the career.
- A malformed JSON import shows an error and leaves the current career unchanged.
- Off-season shows 8 progress steps; after step 8, “Start next season” creates a new season and old matches remain browsable.
- Keyboard-only check: skip link, tab arrows, modal Escape/focus, visible focus rings.
- Narrow viewport (375px): tables scroll horizontally without breaking the layout.

- [ ] **Step 7: Commit**

```powershell
git add README.md package.json package-lock.json eslint.config.js src/test src/components/ui/Modal.test.tsx
git commit -m "test: verify full career flow and document the project"
```

---

## Plan Self-Review

- **Spec coverage:** all ten domestic competitions, UCL/UEL, 34-week calendar, two transfer windows, promotion/relegation and play-offs, player/staff/referee generation, match timelines, full history, IndexedDB, export/import, English dark UI, and accessibility are each owned by a task.
- **Schedule congestion:** Task 10 tests one match per date and two rest days; Task 11 keeps European rounds on separate weeks from domestic midweek rounds for the clubs involved.
- **Import corruption:** Task 22 validates envelope schema, referential integrity, newer/unknown versions, and storage falls back to the previous save; the Data page confirms before overwriting.
- **Generation invariants:** Tasks 3–9 cover 198 clubs, 26-player squads, position quotas, foreign/naturalized ratios, display-name length, flagcdn codes, and logo fallbacks.
- **Match edge cases:** Tasks 13–15 cover red cards, second yellows, injuries, exhausted substitutions, emergency goalkeepers, extra time, and penalty shootouts.
- **Off-season/transfer invariants:** Tasks 18–21 cover budget floors, squad-size bounds, free-agent priority, unique club membership, 3-up/3-down, and no tier-3 relegation.
- **History:** old seasons are never mutated by promotion or rollover; Task 21 preserves finished-season `competitionClubs`, and Task 29 proves an old match timeline survives a new season and export/import.
- **Execution order:** tasks are sequential; later tasks consume the exact exported names from earlier tasks. No task requires a file that is created later.

