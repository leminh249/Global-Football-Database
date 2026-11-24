# International Tournaments: Hosts, Multi-Stadium Venues, Pot Draw & Slot Schedule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend host selection (1–4 hosts), multi-stadium venue assignment, pot-based group draws with randomized non-Pot-1 slots (`X2..XN`), and fixed slot-based group schedules to all 7 senior international tournaments, while removing guest teams (making Copa América 10 CONMEBOL teams in 2 groups of 5).

**Architecture:** Persist optional `venueStadium`/`venueCity` on `Fixture` and optional `pots` on `TournamentDraw` for full backward compatibility with existing saves. Centralize the 7 drawn tournament IDs in `competitions.ts`, build a per-country multi-stadium pool in `venues.ts`, update `tournaments.ts` for pot+slot draws and fixed slot-based matchdays, and surface the Draw tab (with Hosts, Pots, and `A1..AN` slot labels) for all 7 senior competitions.

**Tech Stack:** TypeScript, React, Vitest, Testing Library, Zod.

**Spec:** `docs/superpowers/specs/2026-11-24-international-tournaments-draw-venues-design.md`

## Global Constraints

- Scope is strictly the 7 senior `international_tournament` competitions: `competition:fifa-world-cup`, `competition:uefa-euro`, `competition:afc-asian-cup`, `competition:conmebol-copa-america`, `competition:caf-afcon`, `competition:concacaf-gold-cup`, `competition:ofc-nations-cup`.
- Do NOT alter U-20/U-19 youth tournaments, regional cups (AFF, WAFF, SAFF, EAFF, CAFA), World Cup Qualifiers, or friendlies.
- New fields (`Fixture.venueStadium`, `Fixture.venueCity`, `TournamentDraw.pots`) must be optional so legacy saves pass `gameStateSchema` and render cleanly.
- All randomness must use the seeded `Rng` passed into simulation functions (deterministic across runs).
- World Cup 32-team draws must preserve FIFA confederation constraints (max 2 UEFA, max 1 other confederation per group).

## Review Focus

- **Legacy saves without new fields:** Fixtures with only `venueHostId` and draws without `pots` must parse in `gameStateSchema` and render via `getFixtureVenueLabel` / `TournamentDrawPanel` without error (pinned in Tasks 1, 2, 4).
- **Small host nations with 0–1 clubs (e.g. OFC):** `deriveCountryVenues` must return valid fallback venue(s) with non-empty `stadium` and `city` (pinned in Task 2).
- **Co-hosts exceeding `groupCount` (3–4 hosts in 2-group Copa América / OFC Nations Cup):** All co-hosts remain in `draw.hosts`, only the first `groupCount` take Pot 1 (`A1`, `B1`), and extra co-hosts are placed in later pots with zero duplicate team IDs (pinned in Task 3).
- **Deactivated team after March draw reveal:** `revalidateDraw` must replace inactive teams in both `draw.groups` and `draw.pots` (pinned in Task 3).
- **World Cup slot randomization vs. confederation rules:** Randomizing slots `X2..X4` must keep Pot 1 in `X1` and never violate FIFA confederation limits (pinned in Task 3).

---

### Task 1: Domain Types, Schema & Senior Competition Definitions

**Files:**
- Modify: `src/domain/types.ts:370-380`, `src/domain/types.ts:464-470`
- Modify: `src/domain/schema.ts:340-346`, `src/domain/schema.ts:504-510`
- Modify: `src/sim/international/competitions.ts:173-184`, `src/sim/international/competitions.ts:406-415`, `src/sim/international/competitions.ts:555-568`
- Modify: `src/sim/international/index.ts:130-136`
- Test: `src/sim/international/competitions.test.ts`

**Interfaces:**
- Consumes: `CompetitionId` from `src/domain/types.ts`
- Produces:
  - `Fixture.venueStadium?: string`, `Fixture.venueCity?: string` in `src/domain/types.ts`
  - `TournamentDraw.pots?: NationalTeamId[][]` in `src/domain/types.ts`
  - `DRAWN_TOURNAMENT_IDS: ReadonlySet<CompetitionId>` and `isDrawnTournament(competitionId: CompetitionId): boolean` exported from `src/sim/international/competitions.ts` and re-exported from `src/sim/international/index.ts`

- [ ] **Step 1: Write failing tests in `src/sim/international/competitions.test.ts`**

Add tests asserting:
```ts
it('marks all 7 senior international tournaments as drawn and excludes regional/u20/qualifiers', () => {
  const expectedDrawn = [
    'competition:fifa-world-cup',
    'competition:uefa-euro',
    'competition:afc-asian-cup',
    'competition:conmebol-copa-america',
    'competition:caf-afcon',
    'competition:concacaf-gold-cup',
    'competition:ofc-nations-cup',
  ];
  for (const id of expectedDrawn) {
    expect(isDrawnTournament(id)).toBe(true);
  }
  expect(isDrawnTournament('competition:aff-championship')).toBe(false);
  expect(isDrawnTournament('competition:fifa-u20-world-cup')).toBe(false);
  expect(isDrawnTournament('competition:wcq-uefa')).toBe(false);
});

it('configures Copa America as 10 CONMEBOL teams in 2 groups of 5 with no guests', () => {
  const copaComp = INTERNATIONAL_COMPETITIONS.find((c) => c.id === 'competition:conmebol-copa-america');
  expect(copaComp?.teamCount).toBe(10);
  const copaSpec = getSummerTournamentsForYear(2028).find((s) => s.competitionId === 'competition:conmebol-copa-america');
  expect(copaSpec?.targetTeams).toBe(10);
  expect(copaSpec?.groupSize).toBe(5);
  expect(copaSpec?.allowGuestsFrom).toBeUndefined();
});
```
Also add a schema test in `src/sim/international/competitions.test.ts` verifying `gameStateSchema.safeParse` accepts both legacy (no `venueStadium`/`venueCity`/`pots`) and populated (`venueStadium`, `venueCity`, `pots`) fixtures and draws.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/competitions.test.ts`
Expected: FAIL (`isDrawnTournament` not exported, Copa América `teamCount`/`targetTeams` is 16 with `allowGuestsFrom`).

- [ ] **Step 3: Update types, schema, and `competitions.ts` / `index.ts`**

- In `src/domain/types.ts`: add `venueStadium?: string; venueCity?: string;` to `Fixture`; add `pots?: NationalTeamId[][];` to `TournamentDraw`.
- In `src/domain/schema.ts`: add `venueStadium: z.string().min(1).optional(), venueCity: z.string().min(1).optional()` to `fixtureSchema`; add `pots: z.array(z.array(idSchema)).optional()` to `tournamentDraws` value schema.
- In `src/sim/international/competitions.ts`:
  - Update `competition:conmebol-copa-america` in `INTERNATIONAL_COMPETITIONS` to `teamCount: 10`.
  - Update `competition:conmebol-copa-america` in `getSummerTournamentsForYear` to `targetTeams: 10`, `groupSize: 5`, removing `allowGuestsFrom`.
  - Export `DRAWN_TOURNAMENT_IDS` (the 7 senior `international_tournament` IDs) and `isDrawnTournament(competitionId: CompetitionId): boolean`.
- Re-export `DRAWN_TOURNAMENT_IDS` and `isDrawnTournament` from `src/sim/international/index.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/competitions.test.ts`
Expected: PASS

---

### Task 2: Multi-Stadium Host Venues & Display Label

**Files:**
- Modify: `src/sim/international/venues.ts:1-29`
- Modify: `src/features/display.ts:38-44`
- Test: `src/sim/international/venues.test.ts`
- Test: `src/features/competitions/TournamentDrawPanel.test.tsx`

**Interfaces:**
- Consumes: `Fixture.venueStadium`, `Fixture.venueCity` (Task 1)
- Produces:
  - `VenueInfo = { stadium: string; city: string }`
  - `deriveCountryVenues(state: GameState, countryId: CountryId, limit?: number): VenueInfo[]` in `src/sim/international/venues.ts`
  - `pickFixtureVenue(state: GameState, hosts: readonly NationalTeamId[], home: NationalTeamId, away: NationalTeamId, rng: Rng): { venueHostId: NationalTeamId; venueStadium: string; venueCity: string } | null` in `src/sim/international/venues.ts`

- [ ] **Step 1: Write failing tests in `src/sim/international/venues.test.ts` and `src/features/competitions/TournamentDrawPanel.test.tsx`**

In `venues.test.ts`:
- `deriveCountryVenues` returns distinct stadiums sorted by club capacity descending (up to `limit`, default 10), deduplicating identical stadium names.
- `deriveCountryVenues` falls back cleanly for a country with 0 clubs (returns `[{ stadium: '<Name> National Stadium', city: '<Name>' }]`) and for a country with 1 club (returns that club's stadium without crashing).
- `pickFixtureVenue` returns `null` when `hosts` is empty, prefers a playing host as `venueHostId`, and across multiple calls with different seeds picks more than one distinct stadium when the host country has multiple clubs.

In `TournamentDrawPanel.test.tsx`:
- `getFixtureVenueLabel` returns `'${venueStadium} · ${venueCity}'` when `fixture.venueStadium` is set (overriding `host.stadium`), and still falls back to `host.stadium · host.city` for legacy fixtures without `venueStadium`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sim/international/venues.test.ts src/features/competitions/TournamentDrawPanel.test.tsx`
Expected: FAIL (`deriveCountryVenues` / `pickFixtureVenue` not exported; `getFixtureVenueLabel` ignores `venueStadium`).

- [ ] **Step 3: Implement multi-stadium venue selection and display label**

- In `src/sim/international/venues.ts`:
  - Export `VenueInfo`, `deriveCountryVenues(state, countryId, limit = 10)` (sorts country clubs by `capacity` desc then `id`, deduplicates by `stadium`, slices to `limit`; if empty, returns `[deriveNationalTeamVenue(state, countryId)]`).
  - Export `pickFixtureVenue(state, hosts, home, away, rng)` using `pickVenueHost` for `venueHostId`, then picking a venue from `deriveCountryVenues(state, host.countryId)` via `rng.pick(venues)`.
- In `src/features/display.ts`:
  - Update `getFixtureVenueLabel(game, fixture)` to check `fixture.venueStadium` first (`fixture.venueCity ? `${fixture.venueStadium} · ${fixture.venueCity}` : fixture.venueStadium`), otherwise preserve existing `venueHostId` fallback.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/venues.test.ts src/features/competitions/TournamentDrawPanel.test.tsx`
Expected: PASS

---

### Task 3: Pot Draw with Randomized Group Slots & Fixed Slot-Based Schedule

**Files:**
- Modify: `src/sim/international/tournaments.ts:212-693`, `src/sim/international/tournaments.ts:730-796`, `src/sim/international/tournaments.ts:865-1017`
- Test: `src/sim/international/tournaments.test.ts`

**Interfaces:**
- Consumes: `isDrawnTournament` (Task 1), `pickFixtureVenue` (Task 2), `TournamentDraw.pots`, `Fixture.venueStadium`, `Fixture.venueCity` (Task 1)
- Produces:
  - `season.tournamentDraws[compId]` with `{ hosts, groups, pots }` for all 7 drawn senior tournaments
  - Fixed slot-based group fixtures for drawn tournaments (4-team and 5-team groups) with `venueHostId`, `venueStadium`, `venueCity`

- [ ] **Step 1: Write / update tests in `src/sim/international/tournaments.test.ts`**

- Update the old host-scoping test (around line 321) so it asserts all 7 senior drawn tournaments (`fifa-world-cup`, `uefa-euro`, `afc-asian-cup`, `conmebol-copa-america`, `caf-afcon`, `concacaf-gold-cup`, `ofc-nations-cup`) receive 1–4 hosts, `tournamentDraws`, and fixture `venueHostId`/`venueStadium`/`venueCity`, while regional/U20 cups do not get `tournamentDraws`.
- Replace the old Copa América CONCACAF-guest test (around line 478) with a test asserting Copa América has 10 CONMEBOL teams only (0 CONCACAF teams), 2 groups of 5 (`A`, `B`), 20 group fixtures total (10 per group), and progresses top 2 per group to Semi-Finals.
- Add tests for:
  1. **Pot draw & randomized slots**: `draw.pots` is populated; every Pot 1 team sits at index `0` (`X1`) of its group; across multiple seeds, Pot 2 teams land in varying slots (`X2`, `X3`, `X4`) rather than always index `1`.
  2. **World Cup confederation constraints + slot randomization**: 32-team World Cup draw still satisfies max 2 UEFA / max 1 other confederation per group while randomizing slots `X2..X4`.
  3. **Co-hosts > groupCount**: When a 2-group tournament (e.g. OFC Nations Cup / Copa América) draws 3 or 4 hosts, all hosts stay in `draw.hosts`, only 2 occupy `A1`/`B1`, and all participants are unique across `groups` and `pots`.
  4. **Fixed 4-team group schedule**: For a drawn 4-team group `[t1, t2, t3, t4]`, MD1 (`round === 1`) has `[t1, t2]` and `[t3, t4]`, MD2 (`round === 2`) has `[t1, t3]` and `[t2, t4]`, MD3 (`round === 3`) has `[t4, t1]` and `[t2, t3]`.
  5. **Fixed 5-team group schedule (Copa América)**: For a drawn 5-team group `[t1, t2, t3, t4, t5]`, rounds 1–5 match `MD1: (1v2, 3v4)`, `MD2: (1v3, 2v5)`, `MD3: (4v1, 3v5)`, `MD4: (1v5, 2v4)`, `MD5: (2v3, 4v5)`.
  6. **Multiple host stadiums**: Across group fixtures of a drawn tournament whose host has multiple clubs, more than one distinct `venueStadium` is used.
  7. **Revalidate draw keeps `pots` in sync**: Deactivating a drawn team before summer replaces it in both `draw.groups` and `draw.pots`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/tournaments.test.ts`
Expected: FAIL on the new/updated assertions.

- [ ] **Step 3: Implement pot+slot draw, fixed slot schedule, and multi-stadium venues in `src/sim/international/tournaments.ts`**

- Replace local `DRAWN_TOURNAMENTS` with `isDrawnTournament` from `./competitions`.
- Update `drawWorldCupGroups` and `buildGroups` to return `{ groups: Record<string, NationalTeamId[]>; pots: NationalTeamId[][] }`:
  - Pot 1 = `hosts.slice(0, groupCount)` + highest-ranked remaining teams up to `groupCount`.
  - Remaining pots = chunks of `groupCount` from remaining teams ordered by FIFA rank.
  - After assigning 1 team per pot to each group (keeping World Cup confederation backtracking), shuffle the non-Pot-1 members of each group (`group.slice(1)`) using `rng.shuffle` so Pot 2..N teams occupy random slots `X2..XN` while Pot 1 stays fixed at `X1`.
- Update `revalidateDraw` to replace any inactive team consistently across both `groups` and `pots`.
- Add `generateFixedSlotGroupRounds(members: NationalTeamId[])` returning the exact 4-team (3 rounds) and 5-team (5 rounds) slot pairings, and use it in `initializeSummerTournaments` whenever `isDrawn` is true and `members.length` is 4 or 5 (falling back to `singleRoundRobin` otherwise).
- In `initializeSummerTournaments` and `scheduleKnockoutRound(state, season, ...)`, call `pickFixtureVenue(state, hosts, home, away, createRng(`${fixtureId}:venue`))` and populate `venueHostId`, `venueStadium`, `venueCity`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/tournaments.test.ts src/sim/international/qualifiers.test.ts`
Expected: PASS

---

### Task 4: Draw Tab for All 7 Senior Tournaments & Pots / Slot Labels UI

**Files:**
- Modify: `src/features/competitions/CompetitionPage.tsx:1195`
- Modify: `src/features/competitions/TournamentDrawPanel.tsx:1-97`
- Test: `src/features/competitions/TournamentDrawPanel.test.tsx`
- Test: `src/features/competitions/CompetitionPage.test.tsx`

**Interfaces:**
- Consumes: `isDrawnTournament` (Task 1), `TournamentDraw.pots` (Task 1)
- Produces: Draw tab visible on all 7 senior international competitions; `TournamentDrawPanel` rendering Hosts, Pots (when present), and Groups with `A1`, `A2`, ... slot badges.

- [ ] **Step 1: Write failing tests in `TournamentDrawPanel.test.tsx` and `CompetitionPage.test.tsx`**

- In `TournamentDrawPanel.test.tsx`:
  - Assert `TournamentDrawPanel` renders slot labels `A1`, `A2`, `B1`, `B2` next to group teams.
  - Assert `TournamentDrawPanel` renders `Pot 1`, `Pot 2` sections when `draw.pots` is present, and still renders cleanly when `draw.pots` is omitted (legacy save).
- In `CompetitionPage.test.tsx`:
  - Assert the `Draw` tab is shown for continental senior tournaments (e.g. `competition:conmebol-copa-america`, `competition:ofc-nations-cup`, `competition:afc-asian-cup`) and hidden for regional cups (e.g. `competition:aff-championship`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.test.tsx`
Expected: FAIL (slot labels / Pots not rendered; Draw tab missing for Copa/OFC/Asian Cup).

- [ ] **Step 3: Implement UI updates in `CompetitionPage.tsx` and `TournamentDrawPanel.tsx`**

- In `src/features/competitions/CompetitionPage.tsx`: import `isDrawnTournament` from `../../sim/international` and replace the hardcoded `hasDrawTab` check with `isDrawnTournament(competition.id)`.
- In `src/features/competitions/TournamentDrawPanel.tsx`:
  - Add a **Pots** section rendered when `draw.pots && draw.pots.length > 0`, showing `Pot 1`, `Pot 2`, ... with each team's logo and link.
  - In **Groups**, render each team's slot label (`${groupName}${idx + 1}`, e.g. `A1`, `A2`, `A3`, `A4`) as a compact monospace badge next to the team logo/name.

- [ ] **Step 4: Run full verification suite**

Run:
- `npx vitest run src/sim/international/ src/features/competitions/TournamentDrawPanel.test.tsx src/features/competitions/CompetitionPage.test.tsx`
- `npx tsc --noEmit`
Expected: All tests PASS and TypeScript compiles with 0 errors.
