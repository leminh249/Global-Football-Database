# Matchday Briefing Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 104-league dashboard dump with a one-screen Matchday Briefing: one lead scoreline, last results, next fixtures, one pinned league table, top scorers, and transfer status.

**Architecture:** Put all selection rules (latest played week, lead match, results, upcoming fixtures, focus-league fallback, transfer note) in a pure `dashboardModel.ts` module. `DashboardPage.tsx` becomes presentation only. The focus league is a UI preference stored in `localStorage`, not career data.

**Tech Stack:** React 19, TypeScript, Tailwind CSS 4, React Router 7, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-21-dashboard-matchday-briefing-design.md`

## Global Constraints

- Scorelines use the en dash `–` (e.g. `3–1`), never a hyphen.
- The dashboard renders **exactly one** `<table>`: the focus-league table.
- Focus-league storage key is exactly `gfd.focusLeague`; default id is `competition:eng-premier-league`.
- If the saved focus id is invalid for the current world, display the fallback without crashing; do not overwrite storage until the user changes the selection.
- `localStorage` access must be wrapped in `try/catch`; a blocked storage must not break rendering.
- Keep the existing palette tokens and Inter typography. No new dependencies.
- The working tree contains unrelated modified files. Stage only the dashboard files listed in each task; never use `git add -A`.
- Delete the 104-league loop, generic stat cards, scorer competition filter, and full season-review list.

## Review Focus

- **Stored focus id from another world or a deleted league:** the dashboard must fall back to the default/first league and keep rendering.
- **Blocked or throwing `localStorage`:** selection works for the session with the default; no crash.
- **New season with no completed matches:** the lead becomes the biggest upcoming fixture, results shows its empty message, and nothing crashes.
- **Career with no leagues:** focus select and focus card are hidden; the rest of the dashboard still renders.
- **Very long club/player names in the narrow rail:** names truncate and expose the full value via `title`; the layout does not overflow.

---

### Task 1: Pure dashboard model and focus preference

**Files:**
- Create: `src/features/dashboard/dashboardModel.ts`
- Test: `src/features/dashboard/dashboardModel.test.ts`

**Interfaces:**
- Consumes: `GameState`, `Season`, `Match`, `Fixture`, `Competition`, `Standing`, `Transfer`, `ClubId`, `CompetitionId`, `MatchId` from `../../domain/types`; `currentSeason` from `../../domain/selectors`; `getCompetitionTable`, `getFeaturedFixtures`, `getTopScorers`, `getTransferWindowStatus`, `getOffseasonProgress`, `getChampion` from `../queries`; `ScorerRow` type from `../queries`.
- Produces:
  - `FOCUS_LEAGUE_STORAGE_KEY = 'gfd.focusLeague'`
  - `DEFAULT_FOCUS_LEAGUE_ID = 'competition:eng-premier-league'`
  - `interface DashboardModel { latestWeek: number | null; leadMatch: Match | null; leadFixture: Fixture | null; results: Match[]; upcoming: Fixture[]; leagues: Competition[]; focusCompetition: Competition | null; focusTable: Standing[]; scorers: ScorerRow[]; transfers: Transfer[]; championId: ClubId | null; transferStatus: { open: boolean; label: string }; transferNote: string; offseasonProgress: { week: number; total: 8; complete: boolean } }`
  - `buildDashboardModel(game: GameState, storedFocusId: string | null): DashboardModel`
  - `getLeagueOptions(game: GameState, season: Season): Competition[]`
  - `resolveFocusLeagueId(game: GameState, season: Season, storedId: string | null): CompetitionId | null`
  - `getLatestPlayedWeek(season: Season): number | null`
  - `getLeadMatch(game: GameState, season: Season): Match | null`
  - `getWeekResults(game: GameState, season: Season, week: number, excludeMatchId: MatchId | null, limit: number): Match[]`
  - `describeTransferWindow(season: Season): string`
  - `readStoredFocusLeague(): string | null`
  - `writeStoredFocusLeague(id: CompetitionId): void`

- [ ] **Step 1: Write failing tests for league options, focus resolution, and storage guards**

Create `src/features/dashboard/dashboardModel.test.ts` with fixtures from `../../test/fixtures` and `import { describe, expect, it, vi } from 'vitest';`. Cover:

```ts
it('lists only leagues that have clubs in the season, tier first then name', () => {
  const game = makeGameState({
    competitions: {
      'competition:tier-2': makeCompetition({ id: 'competition:tier-2', name: 'B League', type: 'league', tier: 2, teamCount: 2 }),
      'competition:tier-1': makeCompetition({ id: 'competition:tier-1', name: 'A League', type: 'league', tier: 1, teamCount: 2 }),
      'competition:empty': makeCompetition({ id: 'competition:empty', name: 'Empty League', type: 'league', tier: 1, teamCount: 0 }),
      'competition:cup': makeCompetition({ id: 'competition:cup', name: 'Cup', type: 'cup', tier: null, teamCount: 8 }),
    },
  });
  const season = makeSeason({
    competitionClubs: {
      'competition:tier-2': ['club:b1', 'club:b2'],
      'competition:tier-1': ['club:a1', 'club:a2'],
      'competition:empty': [],
    },
  });

  expect(getLeagueOptions(game, season).map((c) => c.id)).toEqual([
    'competition:tier-1',
    'competition:tier-2',
  ]);
});

it('prefers a valid stored focus, then the default league, then the first option', () => {
  const gameWithDefault = makeGameState({
    competitions: {
      'competition:tier-1': makeCompetition({ id: 'competition:tier-1', name: 'A League', type: 'league', tier: 1, teamCount: 2 }),
      'competition:eng-premier-league': makeCompetition({ id: 'competition:eng-premier-league', name: 'Premier League', type: 'league', tier: 1, teamCount: 20 }),
      'competition:tier-2': makeCompetition({ id: 'competition:tier-2', name: 'B League', type: 'league', tier: 2, teamCount: 2 }),
    },
  });
  const seasonWithDefault = makeSeason({
    competitionClubs: {
      'competition:tier-1': ['club:a1', 'club:a2'],
      'competition:eng-premier-league': ['club:p1', 'club:p2'],
      'competition:tier-2': ['club:b1', 'club:b2'],
    },
  });

  expect(resolveFocusLeagueId(gameWithDefault, seasonWithDefault, 'competition:tier-2')).toBe('competition:tier-2');
  expect(resolveFocusLeagueId(gameWithDefault, seasonWithDefault, 'competition:missing')).toBe('competition:eng-premier-league');
  expect(resolveFocusLeagueId(gameWithDefault, seasonWithDefault, null)).toBe('competition:eng-premier-league');
});

it('falls back to the first league when the default is absent', () => {
  expect(resolveFocusLeagueId(game, season, 'competition:missing')).toBe('competition:tier-1');
});

it('returns null when the career has no leagues with clubs', () => {
  // Build a game whose competitions contain only a cup, and a season with no league entries.
  expect(resolveFocusLeagueId(gameWithNoLeagues, seasonWithNoLeagues, null)).toBeNull();
});

it('reads and writes the focus league, swallowing storage errors', () => {
  window.localStorage.clear();
  writeStoredFocusLeague('competition:tier-2');
  expect(readStoredFocusLeague()).toBe('competition:tier-2');

  const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  expect(readStoredFocusLeague()).toBeNull();
  getItem.mockRestore();

  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  expect(() => writeStoredFocusLeague('competition:tier-1')).not.toThrow();
  setItem.mockRestore();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/features/dashboard/dashboardModel.test.ts`
Expected: FAIL because `dashboardModel.ts` does not exist.

- [ ] **Step 3: Implement league options, focus resolution, storage, and transfer copy**

In `src/features/dashboard/dashboardModel.ts`:

- `getLeagueOptions`: filter `competition.type === 'league'`, `competition.teamCount > 0`, and `(season.competitionClubs[competition.id]?.length ?? 0) > 0`; sort by `(tier ?? 99)`, then `name.localeCompare`.
- `resolveFocusLeagueId`: valid stored id → stored; default id when present → default; else first option or `null`.
- `readStoredFocusLeague` / `writeStoredFocusLeague`: guard `typeof window === 'undefined'`, then `try/catch` around `window.localStorage`.
- `describeTransferWindow`: off-season → `Off-season window open until the new season starts.`; week `< 18` → `Mid-season window opens in week 18.`; week `18..21` → `Clubs can complete moves this week.`; otherwise → `Off-season window opens after week 34.`

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/features/dashboard/dashboardModel.test.ts`
Expected: PASS.

- [ ] **Step 5: Add failing tests for the dashboard model**

Add a fixture with `currentWeek: 3`, two leagues, clubs of different reputation, matches in weeks 1 and 2 (the week-2 matches are the lead `Alpha v Beta` and the only result `Gamma v Delta`; the week-1 match must not appear), scheduled fixtures in week 3, standings with `club:a1` first in `competition:tier-1`, six players with descending goal totals, and four transfers. Assert:

```ts
it('selects the latest played week and its strongest match as the lead', () => {
  const model = buildDashboardModel(game, null);
  expect(model.latestWeek).toBe(2);
  expect(model.leadMatch?.id).toBe('match:strong');
});

it('returns the other matches of that week, lead excluded and capped', () => {
  const model = buildDashboardModel(game, null);
  expect(model.results.map((m) => m.id)).toEqual(['match:second']);
});

it('returns the biggest scheduled fixtures for the current week', () => {
  const model = buildDashboardModel(game, null);
  expect(model.upcoming.map((f) => f.id)).toEqual(['fixture:next-1', 'fixture:next-2']);
});

it('uses the strongest upcoming fixture as the lead when nothing has been played', () => {
  const model = buildDashboardModel(gameWithNoMatches, null);
  expect(model.leadMatch).toBeNull();
  expect(model.leadFixture?.id).toBe('fixture:next-1');
  expect(model.upcoming.map((f) => f.id)).toEqual(['fixture:next-2']);
});

it('builds the focus table, five scorers, three transfers, and the transfer note', () => {
  const model = buildDashboardModel(game, null);
  expect(model.focusCompetition?.id).toBe('competition:tier-1');
  expect(model.focusTable[0]?.clubId).toBe('club:a1');
  expect(model.scorers).toHaveLength(5);
  expect(model.transfers).toHaveLength(3);
  expect(model.transferNote).toBe('Mid-season window opens in week 18.');
});
```

- [ ] **Step 6: Run the tests to verify they fail**

Run: `npx vitest run src/features/dashboard/dashboardModel.test.ts`
Expected: FAIL because `buildDashboardModel` is not implemented.

- [ ] **Step 7: Implement `buildDashboardModel`**

- `latestWeek`: max `week` across `Object.values(season.matches)`, or `null`.
- `leadMatch`: strongest match of `latestWeek` by combined club reputation; tie-break later date, then id.
- `results`: same week sorted the same way, lead excluded, `limit = 4`.
- `featured = getFeaturedFixtures(game, season, season.currentWeek, 4)`.
- If `leadMatch` is null, `leadFixture = featured[0] ?? null` and `upcoming = featured.slice(1, 4)`; otherwise `leadFixture = null` and `upcoming = featured.slice(0, 3)`.
- `leagues`, `focusCompetition`, `focusTable` via the helpers above.
- `scorers = getTopScorers(game, season.id, undefined, 5)`.
- `transfers`: sort by `week` descending, then id, take 3.
- `championId = getChampion(game, season.id, focusId)` when a focus exists.
- `transferStatus`, `transferNote`, `offseasonProgress` from the existing queries and `describeTransferWindow`.

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npx vitest run src/features/dashboard/dashboardModel.test.ts`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/features/dashboard/dashboardModel.ts src/features/dashboard/dashboardModel.test.ts
git commit -m "feat(dashboard): add matchday briefing model"
```

---

### Task 2: Rewrite the dashboard for the regular season

**Files:**
- Modify: `src/features/dashboard/DashboardPage.tsx` (replace the page body)
- Modify: `src/features/dashboard/DashboardPage.test.tsx` (replace the suite)

**Interfaces:**
- Consumes: `buildDashboardModel`, `readStoredFocusLeague`, `writeStoredFocusLeague` from `./dashboardModel`; `currentSeason` from `../../domain/selectors`; `ClubLogo` from `../../components/domain`; `Badge`, `Button`, `Card`, `PageHeader` from `../../components/ui`; `cn`, `formatDate`, `formatSeasonLabel` from `../../domain/format`; `getClubDisplay` from `../display`; `getTransferPerson` / `getTransferClubName` from `../transfers/transferDisplay`.
- Produces: the rendered `Matchday briefing` page; no exports beyond `DashboardPage`.

- [ ] **Step 1: Replace the page test with the regular-season suite**

Set up two leagues and one continental competition:

```ts
const mini = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
const other = makeCompetition({ id: 'competition:other', name: 'Other League', shortName: 'Other', teamCount: 2, tier: 2, type: 'league' });
const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'UEFA Champions League', shortName: 'UCL', teamCount: 2, tier: null, type: 'continental' });
```

Use clubs `Alpha` (reputation 80, Mini), `Beta` (70, Mini), `Gamma` (60, Other), `Delta` (50, Other). Use players `League Ace` (Alpha, 5 goals) and `UCL Hero` (Beta, 2 goals). Set `competitionClubs` for all three competitions, `standings` for both leagues (Alpha first in Mini), `currentWeek: 3`, matches in week 2 (`Alpha 3–1 Beta`, `Gamma 0–0 Delta`, plus an older week-1 match), and scheduled fixtures in week 3 (`Alpha v Gamma`, `Beta v Delta`). Give the lead match a goal event for League Ace and an own-goal event so the scorer line can be checked.

The suite must assert:

```ts
expect(screen.getByRole('heading', { name: 'Matchday briefing' })).toBeInTheDocument();
expect(screen.getAllByRole('table')).toHaveLength(1);

const lead = screen.getByRole('article', { name: 'Lead story' });
expect(within(lead).getByText('3–1')).toBeInTheDocument();
expect(within(lead).getByText('Alpha')).toBeInTheDocument();
expect(within(lead).getByText(/OG/)).toBeInTheDocument();

const results = screen.getByRole('heading', { name: 'Last results' }).closest('section')!;
expect(within(results).getByText('Gamma')).toBeInTheDocument();
expect(within(results).queryByText('Alpha')).not.toBeInTheDocument();

expect(screen.getByRole('heading', { name: 'Next up' })).toBeInTheDocument();
const next = screen.getByRole('heading', { name: 'Next up' }).closest('section')!;
expect(within(next).getByText('Alpha')).toBeInTheDocument();
expect(within(next).getByText('Gamma')).toBeInTheDocument();
expect(screen.getByText('League Ace')).toBeInTheDocument();
expect(screen.getByText('UCL Hero')).toBeInTheDocument();
expect(screen.queryByLabelText('Top scorers competition')).not.toBeInTheDocument();
expect(screen.getByText(/window closed/i)).toBeInTheDocument();
expect(screen.getByText('Mid-season window opens in week 18.')).toBeInTheDocument();
```

Add the focus-switch test:

```ts
fireEvent.change(screen.getByLabelText('Focus league'), { target: { value: 'competition:other' } });
const focus = screen.getByRole('heading', { name: 'Focus league' }).closest('section')!;
expect(within(focus).getByText('Gamma')).toBeInTheDocument();
expect(within(focus).queryByText('Alpha')).not.toBeInTheDocument();
expect(window.localStorage.getItem('gfd.focusLeague')).toBe('competition:other');
```

Keep the `Switch world` test from the current suite. Clear `window.localStorage` in `beforeEach`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
Expected: FAIL against the old 104-league page.

- [ ] **Step 3: Rewrite `DashboardPage.tsx`**

At the top of the component:

```ts
const game = useCareerStore((state) => state.career);
const currentWorldName = useCareerStore((state) => state.currentWorldName);
const exitToCareerHub = useCareerStore((state) => state.exitToCareerHub);
const navigate = useNavigate();
const [storedFocus, setStoredFocus] = useState(() => readStoredFocusLeague());
const model = useMemo(() => (game ? buildDashboardModel(game, storedFocus) : null), [game, storedFocus]);
if (!game || !model) return null;

const season = currentSeason(game);
const offseason = season.phase === 'offseason';
```

Render `PageHeader` with title `Matchday briefing`, eyebrow `formatSeasonLabel(season.year)`, the existing phase description, and actions:

- Focus control: `<label>` with visible `Following`, a native `<select id="focus-league" aria-label="Focus league">` listing `model.leagues`, and a `ChevronDown` icon. On change: `setStoredFocus(value)` and `writeStoredFocusLeague(value)`. Hide when `model.leagues.length === 0`.
- Existing world-name `Badge` and `Switch world` button.

Body: `grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]`.

Main column:

1. `LeadStory`:
   - Off-season: focus champion if `model.championId`; crest, club name, `Champions` kicker, points/played from `model.focusTable`, link to the competition. Otherwise `Season complete`.
   - Match: `FT` kicker with competition short name, week, date; 3-column score block with `ClubLogo size={40}`, club names, and `text-4xl sm:text-5xl` scoreline; penalties when present; goal scorers joined with ` · `; `Match report →` link.
   - Upcoming lead: `Next up` kicker, `v` instead of the score, date, `View competition →` link.
   - Wrap the content in `<article aria-label="Lead story">`.
2. `Last results` `Card`: rows for `model.results`, each a link to `/matches/:id` with competition short name, home crest/name, en-dash score, away crest/name. Action `All fixtures →` to `/fixtures`. Empty `No matches played yet.`
3. `Next up` `Card`: rows for `model.upcoming` (date, `Home v Away`, competition short name), link to the competition. Action `All fixtures →`. Empty `No fixtures scheduled.`

Rail:

4. `Focus league` `Card` when `model.focusCompetition` exists:
   - Top 5 + bottom 2 (all when ≤7 rows), dashed row before the bottom group.
   - Columns `#`, `Club`, `P`, `Pts`; leader position accent; club link to `/clubs/:id`; `View league →` to `/competitions/:id`.
   - Empty `No table data yet.`
5. `Top scorers` `Card`: top 5 from `model.scorers`; rank, `ClubLogo size={16}`, player link, club short name, `${goals}G` and `${assists}A`; action note `All competitions`; empty `No goals scored yet.`
6. `Transfers` `Card`: `Badge` for `model.transferStatus`, `model.transferNote`, and when `model.transferStatus.open` show the latest 3 moves using `TransferRows` (keep that helper from the current file). Action `All transfers →` to `/transfers`.

Delete `StatCard`, `LeagueTableCard`, `FeaturedFixture`, the scorer `Select`, the 104-league loop, and the full season-review list.

Use `tabular-nums` for scores, table values, and scorer totals; keep `focus-visible` rings on every link, button, and the focus select; use `min-w-0` + truncation for names. The body stacks below `lg`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the type check**

Run: `npm run typecheck`
Expected: PASS (no unused imports left behind).

- [ ] **Step 6: Commit**

```bash
git add src/features/dashboard/DashboardPage.tsx src/features/dashboard/DashboardPage.test.tsx
git commit -m "feat(dashboard): render matchday briefing"
```

---

### Task 3: Off-season and empty states

**Files:**
- Modify: `src/features/dashboard/DashboardPage.tsx`
- Modify: `src/features/dashboard/DashboardPage.test.tsx`

**Interfaces:**
- Consumes: the `DashboardModel` fields and existing `ProgressBar` from `../../components/ui`.
- Produces: the off-season branch and empty-state rendering.

- [ ] **Step 1: Add failing tests for the off-season and empty states**

Extend `DashboardPage.test.tsx`:

- **Off-season:** build the season with `phase: 'offseason'`, `offseasonWeek: 3`, and all Mini League fixtures completed with Alpha top of the table (keep the scheduled week-3 fixtures outside Mini so the Mini season is complete). Assert:
  - `screen.getByText('Champions')`
  - `screen.getAllByText('Alpha').length` is at least 1
  - `screen.getByText(/advance off-season week/i)`
  - `screen.queryByRole('heading', { name: 'Next up' })` is null
  - `screen.queryByRole('heading', { name: 'Last results' })` is null
  - `screen.queryByRole('heading', { name: 'Season review' })` is null
  - the focus table is still present
- **No completed matches:** `matches: {}`, `currentWeek: 1`, scheduled week-1 fixture `Alpha v Gamma`. Assert the lead article contains `v` and `Alpha`, `No matches played yet.` is visible, and no crash.
- **No leagues:** competitions contain only the continental competition. Assert `screen.queryByLabelText('Focus league')` is null, `screen.queryByRole('heading', { name: 'Focus league' })` is null, and `Matchday briefing` still renders.
- **Long names:** set Alpha's name to a 60-character string. Assert `screen.getAllByTitle(longName).length` is at least 1 and the page renders.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
Expected: FAIL on the off-season and empty-state assertions.

- [ ] **Step 3: Implement the branches**

- If `offseason`: replace results/next-up with one `Off-season` `Card` containing a `ProgressBar` (`value={model.offseasonProgress.week}`, `max={model.offseasonProgress.total}`, label `Off-season progress`), the next action text (`Start next season` when complete, otherwise `Advance off-season week`), and the latest 3 moves via `TransferRows`. Do not render `Last results`, `Next up`, or the old season-review list.
- Lead: champion branch described in Task 2; fallback `<h2>Season complete</h2>`.
- No leagues: the focus `Card` and select are already conditional; verify.
- Add `title={club.name}` / `title={player.name}` on truncated names.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the full suite and type check**

Run: `npm test`
Expected: PASS.

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/features/dashboard/DashboardPage.tsx src/features/dashboard/DashboardPage.test.tsx
git commit -m "feat(dashboard): handle off-season and empty states"
```

---

## Self-Review Notes

- **Spec coverage:** page header, regular-season body, off-season body, focus persistence, selection rules, styling, and every edge case in the spec map to Tasks 1–3.
- **No new query behavior:** the model composes existing queries only.
- **One table:** both the tests and the page enforce it.
- **Scoreline headline:** the lead uses the en-dash score as the largest type; no editorial copy.
- **Dirty tree safety:** every commit stages only the dashboard files it changed.
