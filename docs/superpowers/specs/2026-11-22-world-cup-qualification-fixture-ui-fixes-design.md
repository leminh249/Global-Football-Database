# World Cup qualification + international fixture UI fixes

Date: 2026-11-22
Status: Proposed (awaiting approval)

## 1. Intent & why

User reported three issues after the international subsystem landed:

1. Intercontinental playoff looked like "2 legs" in WC qualification.
2. FIFA World Cup / international cup knockout fixtures showed no AET or penalties when drawn.
3. International cup fixtures had no round labels ("Group stage", "Round of 16", …) and there was no way to search/filter fixtures by them.

User clarifications: the intercontinental playoff stays **one match per tie**; WC qualification must be checked against the 2022 FIFA World Cup and its qualification rules; hosts stay **1–4 teams**, randomness must be purposeful, and the host must be in **Group A**; qualification groups must be split sensibly and contain **only nations with a full called-up squad**.

## 2. Findings (root-cause investigation)

### 2.1 Intercontinental playoff — not a leg-count bug
`src/sim/international/qualifiers.ts:363-422` already creates **one fixture per tie** (`leg: null`, neutral venue). Four half-slot confederations produce two ties. The approved spec (`2026-11-21-national-teams-and-international-competitions-design.md:171`) explicitly says "2 single-leg intercontinental playoffs". Both ties reuse `round: 1`, which makes them look like two legs of one tie, and there is no "Tie 1 / Tie 2" label.

Real gap vs 2022 (`en.wikipedia.org/wiki/2022_FIFA_World_Cup_qualification`): the 2022 playoff pairings were **fixed by confederation** — AFC 5th v CONMEBOL 5th, CONCACAF 4th v OFC 1st — while `qualifiers.ts:395` does `rng.shuffle(playoffTeams)`, producing arbitrary cross-confederation pairings.

### 2.2 AET/penalties — display bug, not simulation bug
`src/sim/match/engine.ts:795-830` already plays extra time and a shootout when `knockout.mustProduceWinner` is set; `advance.ts:26-31` sets it for every knockout stage with `leg === null`. `FixturesPage.tsx:55-106` calls `formatMatchScore` and renders the `AET` / `X–Y pens` suffix.

But `src/features/competitions/CompetitionPage.tsx:460-505` (the Fixtures tab of every competition, including the World Cup) prints only `fixture.homeScore–awayScore` plus an `FT` badge and never loads the `Match`, so the suffix is lost. `KnockoutBracket.tsx:155-187` shows penalties but not AET.

### 2.3 Round labels & filtering — missing feature
No stage label on any fixture row. `FixtureFilter` (`src/features/queries.ts:63-68`, `:589-602`) only supports season/competition/week/club. Three hand-maintained stage-label maps already exist (`CompetitionPage.tsx:50-62`, `MatchPage.tsx:22-33`, `KnockoutBracket.tsx:11-21`) with inconsistent wording.

### 2.4 2022 alignment check — already correct, keep as-is
- `WORLD_CUP_SLOTS` (`competitions.ts:40-47`): UEFA 13, CAF 5, AFC 4+1, CONMEBOL 4+1, CONCACAF 3+1, OFC 0+1 + hosts = 32. Matches 2022.
- Host selection (`qualifiers.ts:53-96`): rotating confederation, top-80 nations, top-6 pool, seeded shuffle, count via `pickHostCount` (1–4, `competitions.ts:284-290`). Purposeful, not uniform random.
- World Cup draw (`tournaments.ts:111-194`): 4 pots by FIFA rank, seeded shuffle, backtracking for confederation constraints (max 1 per group, UEFA max 2), hosts seeded into groups A–D in order — **primary host is in Group A / position A1**, matching Qatar 2022.
- `resolveWorldCupQualifiedTeams` (`qualifiers.ts:424-482`): hosts first, hosts deducted from their confederation's direct slots, playoff winners, then rank-based surplus reallocation.
- Qualification groups (`qualifiers.ts:160-179, 222-255`): `getActiveSeniorTeams` filters `active`, which `squads.ts:212-266` sets only when a nation has ≥ `MIN_NT_SQUAD` (21) called-up players **and** a keeper. `partitionIntoGroups` snake-seeds by FIFA rank into ~4-team groups and scales the group count to the number of eligible teams, so small/inactive nations never form a group. Already correct; lock down with a test.

## 3. Goals / non-goals

Goals: fix the two UI defects; make playoff pairings follow the 2022 confederation matchups with RNG only for nominal home/tie order; add round labels and a stage+text filter; lock the verified 2022 behaviours down with regression tests.

Non-goals: replacing the approved simplified confederation formats with the exact 2022 AFC/CAF/CONCACAF/CONMEBOL/UEFA multi-round structures (notably the UEFA second round / 3 play-off paths); 48-team 2026 format; changing host count or World Cup draw logic.

## 4. Approaches

- **A. Targeted fixes reusing existing helpers (selected).** Reuse `formatMatchScore`, `FixtureFilter`, `getMatchWinner`, and add one shared stage-label helper. Smallest change that fixes all reported symptoms and preserves the approved design.
- **B. Rebuild qualification to mirror every 2022 confederation round.** Faithful but a large rewrite that conflicts with the approved compressed/one-season WCQ format and the 211-team graceful-scaling rule. Rejected.

## 5. Changes

1. `src/features/competitions/CompetitionPage.tsx` — `FixtureRow` loads the match via `season.matches[fixture.matchId]` and renders `formatMatchScore(...).score` + suffix, same as `FixturesPage`.
2. `src/features/competitions/KnockoutBracket.tsx` — show `AET` on single-leg ties that went to extra time (penalties already shown).
3. New shared `getFixtureStageLabel(stage)` helper (put beside existing display helpers); use it in both fixture rows and the filter options; replace the three inconsistent maps where they consume the same enum.
4. `src/features/matches/FixturesPage.tsx` + `src/features/queries.ts` — add a `stage` filter to `FixtureFilter` and a Stage/Round select + free-text search (team or competition name) to the fixtures page. Show the stage label on international-cup fixture rows.
5. `src/sim/international/qualifiers.ts` — keep single-leg playoffs; pair candidates by 2022 confederation matchups (AFC↔CONMEBOL, CONCACAF↔OFC) using RNG only for nominal home side; number ties 1/2; resolve winners with shared `getMatchWinner`; populate `cycle.playoffWinners`.
6. Tests: playoff is one leg + fixed pairings; hosts 1–4 / primary host in Group A / pots + confederation constraints; 32 qualifiers with correct confederation counts; every WCQ group member is active with ≥21 called-up players and group sizes scale sensibly; AET + pens rendering in competition fixtures; stage filter + search.

## 6. Left to the builder

Exact wording of the stage labels stays English, consistent with the existing app UI.
