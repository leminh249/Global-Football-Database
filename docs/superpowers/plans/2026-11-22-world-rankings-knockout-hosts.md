# Per-World FIFA Rankings, Knockout Redesign & Hosted Tournaments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each world its own seeded FIFA starting order, make the knockout bracket a round-by-round view, and let Euro/World Cup draw hosts and groups early with matches played at host stadiums.

**Architecture:** All changes stay inside the existing local-first React/Zustand/IndexedDB app. Simulation changes are deterministic (`createRng` with `${state.seed}:...` seeds) and all new persisted fields are optional so legacy saves migrate cleanly. The knockout redesign is a scoped component change inside the incumbent Tailwind dark design system.

**Tech Stack:** TypeScript 6, React 19, Zustand 5, Zod 4, Tailwind CSS 4, Vitest 5, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-22-world-rankings-knockout-hosts-design.md`

## Global Constraints

- `SEASON_WEEKS = 34`, `OFFSEASON_WEEKS = 8`, `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]` unchanged.
- All randomness uses `createRng(seed: string)` from `src/sim/rng.ts`; no `Math.random()` in simulation.
- New fields `NationalTeam.stadium?`, `NationalTeam.city?`, `Fixture.venueHostId?`, `Season.tournamentDraws?`, `TournamentDraw`, `InternationalStrengthContext.isVenueHost?` are optional — old saves must parse.
- Host/venue scope is **only** `competition:fifa-world-cup` and `competition:uefa-euro`.
- Keep the literal strings `"Knockout bracket"` and `"Aggregate level after 180 minutes: extra time, then penalties."` — tests assert them.
- Tailwind tokens only: `var(--surface)`, `var(--surface-2)`, `var(--border)`, `var(--accent)`, `var(--muted)`, emerald winner tint. No new visual world, no new dependencies.
- Run `npm run typecheck` and `npx vitest run <files>` per task; full `npm run test && npm run build` at the end.

## Review Focus

1. Same seed reproduces the same FIFA order, different seeds differ — pinned in Task 1 (`squads.test.ts`).
2. Legacy saves without `tournamentDraws`/`stadium`/`venueHostId` parse and bootstrap — pinned in Task 2 (`venues.test.ts` using `parseGameState`).
3. Sparse worlds (<4 active teams, no clubs for stadium derivation) skip draws/venues without throwing — pinned in Tasks 2 & 3.
4. A venue host playing as the nominal away side still receives home advantage; teams at a neutral host do not — pinned in Task 4 (`strength.test.ts`).
5. Existing bracket copy and single-round data keep working with the new round selector — pinned in Task 5 (`KnockoutBracket.test.tsx` + existing `CompetitionPage.test.tsx`).

---

### Task 1: Seed-derived FIFA starting order per world

**Files:**
- Modify: `src/sim/international/squads.ts:135-182`
- Test: `src/sim/international/squads.test.ts`

**Interfaces:**
- Consumes: `seedFifaPoints(rank)` from `./rankings`, `createRng(seed)` from `../rng`, `GameState.seed`, `Country.fifaRank`.
- Produces: `bootstrapNationalTeams(state, onDate)` unchanged signature; ranks assigned from a shuffled points array seeded by `${state.seed}:fifa-seed`; `country.fifaRank` synchronized.

- [ ] **Step 1: Write failing tests in `src/sim/international/squads.test.ts`**
  - `fifa starting order differs across seeds`: build two otherwise identical states with `seed: 'world-1'` / `'world-2'`, call `bootstrapNationalTeams`, assert the arrays of `fifaRank` by `countryId` are not equal.
  - `fifa starting order is reproducible`: same seed twice → identical arrays; ranks are a permutation `1..N` of the points curve.
  - `country fifaRank matches national team`: for each senior NT, `state.countries[nt.countryId].fifaRank === nt.fifaRank`.
  - `bootstrap is idempotent`: second call leaves ranks unchanged.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/squads.test.ts`
Expected: FAIL (orders still identical).

- [ ] **Step 3: Implement in `src/sim/international/squads.ts`**
  - Import `createRng`. In `bootstrapNationalTeams`, when creating NTs (i.e. before `refreshNationalTeamSquads`), build `const points = Array.from({ length: countries.length }, (_, i) => seedFifaPoints(i + 1))`, shuffle with `createRng(`${state.seed}:fifa-seed`).shuffle(points)`, and assign `points[index]` to the country at sorted position `index`.
  - Extend `createEmptyNationalTeam(countryId, tier, rank, points)` to accept explicit points; rank = `index + 1`. Write `state.countries[country.id].fifaRank = rank`.
  - Only assign when the NT does not already exist (preserve existing saves).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/squads.test.ts src/sim/international/rankings.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

`git add src/sim/international/squads.ts src/sim/international/squads.test.ts && git commit -m "feat(sim): seed FIFA starting order per world"`

---

### Task 2: National team venue fields

**Files:**
- Create: `src/sim/international/venues.ts`
- Create: `src/sim/international/venues.test.ts`
- Modify: `src/domain/types.ts:275-289`
- Modify: `src/domain/schema.ts:277-291`
- Modify: `src/sim/international/squads.ts:135-182`
- Modify: `src/sim/international/index.ts:40-68`

**Interfaces:**
- Consumes: `GameState`, `CountryId`, `Club.stadium/city/capacity`, `NationalTeam`.
- Produces: `deriveNationalTeamVenue(state: GameState, countryId: CountryId): { stadium: string; city: string }` — highest-capacity club in that country, else `${country.name} National Stadium` / `country.name`.
- Produces: optional `NationalTeam.stadium?: string`, `NationalTeam.city?: string`.

- [ ] **Step 1: Write failing tests in `src/sim/international/venues.test.ts`**
  - `derives stadium from the country's largest club` (two clubs, larger capacity wins).
  - `falls back to a national stadium when no clubs exist`.
  - `legacy state without venue fields parses`: `parseGameState(makeGameState({ nationalTeams: { ...NT without stadium } }))` succeeds.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/venues.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**
  - Add optional `stadium`/`city` to `NationalTeam` in `types.ts` and `z.string().optional()` to `nationalTeamSchema`.
  - Create `venues.ts` with `deriveNationalTeamVenue` using `Object.values(state.clubs)`.
  - In `squads.ts`, pass the derived venue into `createEmptyNationalTeam`.
  - In `index.ts`, make `buildNationalTeamClubAdapter` use `nt.stadium ?? \`\${country?.name ?? ''} National Stadium\`` and `nt.city ?? country?.name ?? ''`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/venues.test.ts src/domain/schema.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

`git add src/sim/international/venues.ts src/sim/international/venues.test.ts src/domain/types.ts src/domain/schema.ts src/sim/international/squads.ts src/sim/international/index.ts && git commit -m "feat(sim): give national teams home stadiums"`

---

### Task 3: Early draw for World Cup and Euro

**Files:**
- Modify: `src/domain/types.ts:423-439,291-302`
- Modify: `src/domain/schema.ts:474-489`
- Modify: `src/sim/international/tournaments.ts:279-372`
- Modify: `src/sim/season/advance.ts:258-328`
- Test: `src/sim/international/tournaments.test.ts`

**Interfaces:**
- Consumes: `getSummerTournamentsForYear`, `selectParticipants`, `pickTournamentHosts`, `drawWorldCupGroups`, `buildGroups`, `getWorldCupHostIds`, `resolveWorldCupQualifiedTeams`.
- Produces:
  - `TournamentDraw = { hosts: NationalTeamId[]; groups: Record<string, NationalTeamId[]> }`
  - `Season.tournamentDraws?: Record<CompetitionId, TournamentDraw>`
  - `revealSummerTournamentDraws(state: GameState, season: Season, rng: Rng): void`
  - `initializeSummerTournaments` consumes an existing draw and does not redraw it.

- [ ] **Step 1: Write failing tests in `src/sim/international/tournaments.test.ts`**
  - `reveal creates World Cup hosts and groups without fixtures`: call after week 25 setup, assert `season.tournamentDraws['competition:fifa-world-cup']` has 1–4 hosts and 8 groups (or scaled), and `season.fixtures` has no `group_stage` fixtures for that competition.
  - `reveal is idempotent`: second call does not change groups.
  - `initialize consumes the revealed draw`: after `initializeSummerTournaments`, every group fixture's `group` and participants match the revealed draw; groups differ from a fresh draw using a different rng.
  - `sparse world skips draw`: 3 active teams → no `tournamentDraws` entry, no throw.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/tournaments.test.ts`
Expected: FAIL (`revealSummerTournamentDraws` not exported).

- [ ] **Step 3: Implement**
  - Add `TournamentDraw` and `Season.tournamentDraws?` to `types.ts`; add optional zod schema (`z.record(z.string(), z.object({ hosts: z.array(idSchema), groups: z.record(z.string(), z.array(idSchema)) }))`).
  - In `tournaments.ts`, add `revealSummerTournamentDraws`: iterate only the WC and Euro specs for `season.year + 1`; skip when `season.tournamentDraws?.[id]` exists or `state.competitions[id]` is missing; resolve participants (WC via `resolveWorldCupQualifiedTeams`, Euro via `selectParticipants(..., new Set())`); skip when `< 4`; determine hosts (WC via existing host logic, Euro via `pickTournamentHosts`); build groups via existing draw helpers; store draw + `tournamentHosts`. Do **not** create fixtures or standings.
  - In `initializeSummerTournaments`, read `season.tournamentDraws?.[spec.competitionId]`; when present, use its `groups`, `participants` (flattened) and `hosts` instead of drawing again; keep the current path as fallback for legacy saves.
  - In `advance.ts`, import `revealSummerTournamentDraws`; after the week's fixtures are simulated (after the `for (const fixture of fixtures)` loop) and when `week === 25 && state.nationalTeams`, call it with `createRng(`${state.seed}:${season.id}:summer-draws`)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/tournaments.test.ts src/sim/international/integration.test.ts src/domain/schema.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

`git add src/domain/types.ts src/domain/schema.ts src/sim/international/tournaments.ts src/sim/season/advance.ts src/sim/international/tournaments.test.ts && git commit -m "feat(sim): reveal World Cup and Euro draws before summer"`

---

### Task 4: Venue assignment and host home advantage

**Files:**
- Modify: `src/domain/types.ts:334-352`
- Modify: `src/domain/schema.ts:323-341`
- Modify: `src/sim/international/venues.ts`
- Modify: `src/sim/international/tournaments.ts:337-370,409-471`
- Modify: `src/sim/match/strength.ts:11-22,64-76`
- Modify: `src/sim/season/advance.ts:136-162`
- Test: `src/sim/match/strength.test.ts`, `src/sim/international/venues.test.ts`

**Interfaces:**
- Consumes: `Fixture`, `NationalTeamId`, `Rng`, `InternationalStrengthContext`.
- Produces:
  - `Fixture.venueHostId?: NationalTeamId`
  - `pickVenueHost(hosts: readonly NationalTeamId[], home: NationalTeamId, away: NationalTeamId, rng: Rng): NationalTeamId | null` — prefer a host in the pair, else `rng.pick(hosts)`; null when no hosts.
  - `InternationalStrengthContext.isVenueHost?: boolean`; home multiplier applies when `input.isHome && !intl?.isNeutralVenue` **or** `intl?.isVenueHost`.

- [ ] **Step 1: Write failing tests**
  - In `strength.test.ts`: `venue host as away side gets home multiplier` — identical lineups, `isVenueHost: true` on the away side produces overall ≈ 1.035× the neutral side; `neutral venue gets no bonus`.
  - In `venues.test.ts`: `prefers a host in the fixture` and `falls back to a rotating/random host` and `returns null with no hosts`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/match/strength.test.ts src/sim/international/venues.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**
  - Add optional `venueHostId` to `Fixture` and `z.string().optional()` to `fixtureSchema`.
  - Add `pickVenueHost` to `venues.ts`.
  - In `tournaments.ts`, set `venueHostId` on every group fixture and every knockout fixture of WC/Euro using the competition's hosts from `season.tournamentHosts[spec.competitionId]`; for two-legged ties, give both legs the same host (out of scope for change to `isNeutralVenue`).
  - In `strength.ts`, extend `InternationalStrengthContext` and compute the multiplier as described.
  - In `advance.ts`, set `isVenueHost: fixture.venueHostId === homeNt.id` / `=== awayNt.id` in each side's `internationalContext`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/match/strength.test.ts src/sim/international/venues.test.ts src/sim/international/tournaments.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

`git add src/domain/types.ts src/domain/schema.ts src/sim/international/venues.ts src/sim/international/tournaments.ts src/sim/match/strength.ts src/sim/season/advance.ts src/sim/match/strength.test.ts src/sim/international/venues.test.ts && git commit -m "feat(sim): play hosted matches at host stadiums"`

---

### Task 5: Round-by-round knockout bracket

**Files:**
- Modify: `src/features/competitions/KnockoutBracket.tsx`
- Create: `src/features/competitions/KnockoutBracket.test.tsx`

**Interfaces:**
- Consumes: `KnockoutBracketProps { game, season, competitionId }`, existing `buildTie`, `Tie`, `TieCard`, `LegRow`.
- Produces: same props; local `useState<number>` active round; rounds derived in `STAGES` order.

- [ ] **Step 1: Write failing tests in `src/features/competitions/KnockoutBracket.test.tsx`**
  - `only the selected round is rendered`: two rounds of fixtures, assert first round's team visible, second round's team absent, then click the round pill/button for round 2 and assert it appears.
  - `defaults to the latest round with a completed match`.
  - `keeps the hint copy and empty state`: hint text present; with no fixtures the "Knockout fixtures appear after the league phase." message is shown.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/competitions/KnockoutBracket.test.tsx`
Expected: FAIL (no round selector).

- [ ] **Step 3: Rewrite the render layer of `KnockoutBracket.tsx`**
  - Keep `STAGES`, `Tie`, `matchFor`, `buildTie`, `tieLabel`, `ClubRow`, `LegRow`, `TieCard` logic; keep the hint paragraph verbatim.
  - Flatten the existing `stages` array into `rounds: { key: string; label: string; ties: Tie[] }[]` in stage order; add `const [activeIndex, setActiveIndex] = useState(0)` and clamp to `rounds.length - 1`.
  - Render a header row: round pills labelled `${group.label} · Tie/Final` or simply stage label + round number, previous/next buttons, and `Round X of Y`; active pill uses `border-[var(--accent)] text-[var(--text)]`, inactive muted (matching `Tabs`).
  - Render only `rounds[activeIndex].ties` in `grid gap-4 md:grid-cols-2 xl:grid-cols-3`; enlarge tie cards to `p-4`, `ClubLogo size={24}`, `text-base` names/scores, keep emerald winner row.
  - Keep the existing empty state when `rounds.length === 0` and hide the selector then.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/features/competitions/KnockoutBracket.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: PASS (existing `"Knockout bracket"` assertions still pass).

- [ ] **Step 5: Commit**

`git add src/features/competitions/KnockoutBracket.tsx src/features/competitions/KnockoutBracket.test.tsx && git commit -m "feat(ui): show one knockout round at a time"`

---

### Task 6: Draw tab and venue display

**Files:**
- Create: `src/features/competitions/TournamentDrawPanel.tsx`
- Create: `src/features/competitions/TournamentDrawPanel.test.tsx`
- Modify: `src/features/competitions/CompetitionPage.tsx:818-843`
- Modify: `src/features/matches/FixturesPage.tsx:36-130`
- Modify: `src/features/matches/MatchPage.tsx:155-165`
- Modify: `src/features/competitions/CompetitionPage.tsx:459-502` (`FixtureRow`)

**Interfaces:**
- Consumes: `season.tournamentDraws`, `season.tournamentHosts`, `NationalTeamLogo`/`getClubDisplay`, `Fixture.venueHostId`.
- Produces: a `Draw` tab item on `CompetitionPage` only when a draw exists for the competition; a small `Stadium · City` line in fixture rows and the match centre when `venueHostId` resolves; "Neutral venue" otherwise.

- [ ] **Step 1: Write failing tests in `TournamentDrawPanel.test.tsx`**
  - `shows hosts with stadiums and every group`: render with a WC draw of 2 hosts and groups A/B; assert both host names, their stadium strings, `Group A`, `Group B`, and all team names.
  - `shows a pending message before the draw`: no `tournamentDraws` → "Draw will be revealed after the March international break."
  - `fixture row shows venue`: render a competition fixture with `venueHostId` and a host NT with `stadium`, assert the stadium text appears.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/competitions/TournamentDrawPanel.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**
  - Create `TournamentDrawPanel({ game, season, competition })`: host strip (flag via `NationalTeamLogo`, country name, `stadium · city`) and a responsive grid of group cards; empty state copy as above.
  - In `CompetitionPage`, add a `draw` tab before `fixtures` when `season.tournamentDraws?.[competition.id]` exists; keep other tabs unchanged.
  - Add a shared inline venue label helper in `src/features/display.ts` if useful, or inline: `resolve host = game.nationalTeams?.[fixture.venueHostId]`; render `${nt.stadium ?? 'National Stadium'} · ${nt.city ?? ''}` in competition fixture rows, `FixturesPage.FixtureRow`, and `MatchPage` (replacing the bare "Neutral venue" line when a venue host exists).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.test.tsx src/features/matches/FixturesPage.test.tsx src/features/matches/MatchPage.test.tsx src/features/matches/InternationalViews.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

`git add src/features/competitions/TournamentDrawPanel.tsx src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.tsx src/features/matches/FixturesPage.tsx src/features/matches/MatchPage.tsx src/features/display.ts && git commit -m "feat(ui): show tournament draw and host venues"`

---

### Task 7: Full verification

- [ ] **Step 1: Run all checks**

Run: `npm run typecheck && npm run test && npm run build`
Expected: 0 TypeScript errors, all tests PASS, clean production build.

- [ ] **Step 2: Fix any failures in the owning task's files, re-run that task's targeted tests, then re-run the full suite.**

- [ ] **Step 3: Commit any fixes.**

`git add -u && git commit -m "fix: address verification findings"`

*Self-review complete: every spec requirement has an owning task; no new dependencies or config; all new persisted fields are optional; each review-focus input has a pinned test.*
