# Matchday Briefing Dashboard Design

**Date**: 2026-11-21
**Topic**: Rebuild `/dashboard` as a one-screen football briefing
**Size**: small change (single page + one local preference)

---

## 1. Intent and the Why

The dashboard currently renders a league table for all 104 leagues, plus generic stat cards, a featured-fixture list, a scorer filter, and a transfer list. It duplicates the Competitions page and is tens of thousands of pixels long. The user's complaint is concrete: the page is **too long and messy**.

The chosen direction is **Matchday Briefing / Front Page**: open the dashboard, see the biggest result of the last matchday, the other results, what is next, and one pinned league. No full-world table dump.

---

## 2. Goals, Non-Goals, Anti-Goals

### Goals

- A regular-season dashboard that fits roughly one desktop screen (1440 × 900) without hiding core data.
- Lead with the biggest completed match of the latest played week, followed by last results and next fixtures.
- Show exactly **one** league table: the user's pinned focus league.
- Let the user pin the focus league; default to Premier League when present; persist the choice in `localStorage`.
- Show top scorers and transfer-window status without a competition filter.
- A compact off-season state: focus-league champion, off-season progress, latest moves. No 122-competition champion list.
- Keep the existing app shell, dark-green palette, Inter typography, and UI primitives.

### Non-Goals

- No generated news copy or editorial narrative. Every line is derived from game data.
- No favorite clubs, new stats pages, new domain fields, or simulation changes.
- No competition filter on the scorer card.
- No "elsewhere around the world" panel; the Competitions page owns the global overview.
- No storage-schema migration for the focus league (it is a UI preference, not career data).

### Anti-Goals

- Never render more than one league table on the dashboard.
- No invented headlines, scores, or transfer claims.
- Do not remove visibility of results, fixtures, table, scorers, or transfers compared with today.

---

## 3. Constraints

- React 19, TypeScript, Tailwind CSS 4, existing CSS variables in `src/styles/index.css`.
- Reuse `PageHeader`, `Card`, `Badge`, `ProgressBar`, `ClubLogo`, `Flag`, and existing query functions.
- `localStorage` is unavailable or throws in some contexts; reading/writing must be guarded.
- Tests use Vitest + Testing Library; the existing `DashboardPage.test.tsx` will be rewritten for the new structure.
- The dashboard must remain correct when the career has no leagues, no matches, no scorers, or no transfers.

---

## 4. Approaches Considered

### Page shape

1. **Front Page (selected)** — a lead result with large scoreline, then compact results/fixtures, a single focus table, scorers, and transfers. Strong hierarchy; closest to a football front page; removes the table dump without losing data.
2. **Scoreboard** — three large score tiles at the top, results and table below. More visual, but repeats scores and makes four results harder to scan.
3. **Briefing Sheet** — a dense results table with small type. Fastest to scan, but dry and closest to the current data-dump feeling.

The user selected **Front Page** from browser mockups.

### Focus league behavior

1. **Pinned by the user (selected)** — stable, predictable, "my dashboard". Defaults to Premier League, stored locally.
2. **Automatic most-interesting league** — changes every week and makes the page feel arbitrary.

The user selected **pinned**.

---

## 5. What Gets Built

### Page header

- Title: `Matchday briefing`.
- Eyebrow: season label (e.g. `2025/26`).
- Description: `Week 30 · Regular season` or `Off-season week 3 of 8`.
- Actions:
  - Focus-league control: a visible `Following` label plus a compact native `<select>` listing leagues, styled as a chip with a chevron. Hidden when the career has no leagues.
  - World name badge (kept from current page).
  - `Switch world` button (kept).

### Regular-season body

Two columns on large screens: main `minmax(0, 1.6fr)`, rail `minmax(0, 1fr)`. Single column on small screens.

#### Main column

1. **Lead story** (`Card`, no title)
   - Pick the completed match from the **latest played week** with the highest combined club reputation. Tie-break: later date, then id.
   - Kicker: `FT · <competition> · Week <n> · <date>`.
   - Large scoreline with both crests and club names. Penalty shootout scores shown as `(4–3 pens)` when present.
   - Scorers from match events (`goal`, `penalty_goal`, `own_goal`), ordered by minute, max 6. Own goals labelled `OG`.
   - `Match report →` link to `/matches/:matchId`.
   - If no match has been played yet, the lead becomes the biggest upcoming fixture for the current week: kicker `Next up`, `v` instead of a score, date, link to the competition page.
   - The headline is the scoreline, not invented prose.

2. **Last results** (`Card`)
   - Up to 4 matches from the same latest played week, sorted by combined reputation, excluding the lead match.
   - One compact row each: competition abbreviation, home team + crest, score, away crest + team. Whole row links to the match.
   - Header: `Last results` with a muted `Week <n>` note; action `All fixtures →` to `/fixtures`.
   - Empty: `No matches played yet.`

3. **Next up** (`Card`)
   - `getFeaturedFixtures(game, season, currentWeek, 3)` — biggest scheduled fixtures for the current week, falling back to the next week with fixtures.
   - Row: date, `Home v Away`, competition abbreviation. Links to the competition page.
   - Header: `Next up` with the fixture week; action `All fixtures →`.
   - Empty: `No fixtures scheduled.`

#### Rail

4. **Focus league** (`Card`)
   - Table for the pinned league: top 5 plus bottom 2; show all rows when the league has 7 or fewer clubs.
   - Columns: position, club (crest + name), played, points. Goal difference is intentionally dropped to keep the rail narrow.
   - Leader position uses the accent; the gap before the bottom group is a dashed divider.
   - Header: `Focus league` + `View league →` to `/competitions/:id`.
   - Empty: `No table data yet.`

5. **Top scorers** (`Card`)
   - `getTopScorers(game, season.id, undefined, 5)` — all competitions.
   - Row: rank, club crest, player name (link), club short name, goals and assists.
   - Header note: `All competitions`. No filter control.
   - Empty: `No goals scored yet.`

6. **Transfers** (`Card`)
   - Status from `getTransferWindowStatus` as a badge.
   - One sentence explaining the next window when closed (e.g. `Mid-season window opens in week 18`, `Off-season window opens after week 34`).
   - When the window is open, show the latest 3 moves; reuse the existing transfer row rendering.
   - Header: `Transfers` + `All transfers →` to `/transfers`.

### Off-season body

- Header description becomes the off-season week.
- Lead card shows the focus-league champion: crest, club name, points, and `Champions` kicker; link to the competition. If no champion is decided, show `Season complete`.
- Main column replaces results/next-up with one **Off-season** card: progress bar, next action (`Advance off-season week` or `Start next season`), and the latest 3 moves.
- Rail stays the same: final focus table, top scorers (query already falls back to season history), transfer window.
- No list of every competition's champion. The Competitions page already shows champion/leader per competition.

### Focus-league preference

- Storage key: `gfd.focusLeague`.
- Read once on mount inside a `try/catch`; validate against league competitions that have clubs in the current season.
- Fallback order: `competition:eng-premier-league`, then the first tier-1 league with clubs, then the first league with clubs.
- On change: update local state and write to `localStorage`; storage failure is ignored.
- If a stored id is invalid for the current world, display the fallback without overwriting the stored value until the user changes it.

### Selection rules

- **Latest played week**: maximum `week` across `season.matches` (completed matches only). This is normally `currentWeek - 1`, because `advanceWeek` simulates the current week then increments.
- **Lead**: highest `(home reputation + away reputation)` among that week's matches.
- **Results list**: the same week sorted the same way, lead removed, capped at 4.
- **Next up**: existing `getFeaturedFixtures` query, capped at 3.
- Labels always state the week so results and upcoming fixtures are not confused.

### Code shape

- Keep the page in `src/features/dashboard/DashboardPage.tsx` with small local components: `LeadStory`, `ResultRow`, `FixtureRow`, `FocusLeagueCard`, `ScorersCard`, `TransfersCard`, `OffseasonCard`.
- Remove `StatCard`, `LeagueTableCard`, the 104-league loop, the scorer competition filter, and the full season-review list.
- Keep/adapt `TransferRows` for the compact move list.
- Use `useMemo` for the season-derived model (latest week, lead, results, upcoming, table, scorers, transfers) so changing the focus league does not rescan every match and player unnecessarily.
- No new query exports unless reuse proves awkward.

### Styling

- Existing tokens only; no new palette, no decorative gradients.
- Tabular numbers for scores, table values, and scorer totals.
- Type scale does the hierarchy: large scoreline, quiet kickers, compact rows.
- `min-w-0` + truncation for long club and player names.
- Visible `focus-visible` rings on every interactive element.
- Mobile: single column, table scrolls horizontally if needed, rows truncate rather than wrap.

---

## 6. Edge Cases

- **Week 1 / no matches**: lead shows the biggest upcoming fixture; results card shows its empty message.
- **No leagues in the career**: focus select and focus card are hidden; everything else still renders.
- **Dormant league** (`teamCount === 0`): excluded from the focus options.
- **Penalty shootout**: lead shows the shootout score.
- **Own goal**: scorer line includes `OG`.
- **Cup/continental match as lead**: competition name is shown; no extra stage map is added to the dashboard.
- **Off-season without a champion**: lead degrades to `Season complete`.
- **No scorers or transfers**: each card has a one-line empty state.
- **Very long names**: truncated with the full name in a `title` attribute.
- **`localStorage` unavailable**: selection works for the session with the default; no crash.

---

## 7. Testing

- Rewrite `DashboardPage.test.tsx` to cover:
  - `Matchday briefing` heading and season/week description.
  - Exactly one league table, matching the pinned league.
  - Lead scoreline, last results, and next fixtures from fixtures/matches.
  - Top scorers shown without a competition filter.
  - Transfer window status.
  - Changing the focus league switches the table and writes `gfd.focusLeague`.
  - `Switch world` still calls `exitToCareerHub`.
- Keep the existing query tests untouched; no query behavior changes.
- Run `npm test` (or the repository's test command) and the type check/build after implementation.

---

## 8. Decisions Left to the Builder

- Exact Tailwind spacing and responsive breakpoints inside the two-column shell.
- Whether the compact transfer row reuses `TransferRows` directly or a trimmed variant.
- Exact wording of the next-window sentence.
- Whether the lead card uses a top accent rule; keep it only if it reads as intentional, not decorative.

---

## 9. Out of Scope

- New simulation or standings logic.
- Global champion overview on the dashboard.
- Following multiple leagues or clubs.
- Match previews, news generation, or editorial copy.
- Changes to the Competitions, Fixtures, or Transfers pages.
