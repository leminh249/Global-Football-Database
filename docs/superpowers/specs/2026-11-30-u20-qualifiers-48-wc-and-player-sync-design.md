# U-20 Continental Qualifiers, 48-Team FIFA U-20 World Cup, Senior Call-Ups & Player Profile Sync

**Date:** 2026-11-30  
**Status:** Approved (updated with user preference on OVR/form-based senior call-ups)  
**Target branch:** `master`

---

## 1. Intent & Why

Currently, U-20 international football in Global Football Database has four major gaps compared to the senior international layer:

1. **No continental U-20 qualifiers:** All six continental U-20 championships directly pick top FIFA-ranked U-20 teams instead of running qualification campaigns, leaving most U-20 national teams idle during regular-season international breaks.
2. **Outdated 24-team FIFA U-20 World Cup:** The tournament still uses a 24-team (6×4) format, whereas the user wants a modern **48-team** tournament modeled on the [2026 FIFA U-17 World Cup](https://en.wikipedia.org/wiki/2026_FIFA_U-17_World_Cup) (12 groups of 4, Round of 32 knockout, no intercontinental play-offs, random 1–4 hosts).
3. **Senior call-ups ignore coach youth trust:** Although U-20-aged players are technically in the senior eligibility pool, `computeCallUpScore` only weights OVR/form/fitness and ignores the senior head coach's `youth` attribute and player `potential`, so top U-20 talents rarely receive senior call-ups.
4. **Incomplete U-20 stats sync on Player pages:** `u20Assists` is neither tracked nor synced through simulation deltas, `PlayerPage` omits U-20 assists, U-20 team badge/link, and combined international totals, and `PlayersPage` hides U-20 stats whenever a player also has senior caps.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Add U-20 qualification competitions across **all 6 confederations** feeding into the even-summer continental U-20 finals, with OFC using a lightweight preliminary for only the weakest teams when the active OFC pool is small (2 weakest teams when 1 excess team).
- Expand **UEFA U-19** (8 → 16) and **CAF U-20** (12 → 16) finals, and adjust **CONMEBOL U-20** finals (10 → 8) so every confederation has real qualification stakes and enough finals teams to award all 48-team U-20 World Cup berths directly from continental U-20 finals.
- Upgrade **FIFA U-20 World Cup** to **48 teams** (12 groups of 4 → top 2 + 8 best 3rd-place teams → Round of 32 → R16 → QF → SF → 3rd place & Final), matching the 2026 FIFA U-17 World Cup slot allocation (**UEFA 11, CAF 10, AFC 9, CONCACAF 8, CONMEBOL 7, OFC 3**, no intercontinental play-offs) with **1–4 random host nations**.
- Enable senior national team head coaches to actively call up U-20 talents based on the coach's `youth` attribute and player `potential`/form, while preventing double-booking in the same international window and respecting senior cap-tying.
- Fully track and sync U-20 appearances, goals, assists, ratings, and honors across simulation (`apply.ts`), worker deltas (`delta.ts`), schema (`schema.ts`), queries (`queries.ts`), `PlayerPage`, and `PlayersPage`.
- Commit all verified work to `master`.

### Non-Goals
- Do **not** add intercontinental play-offs to the FIFA U-20 World Cup.
- Do **not** change the senior FIFA World Cup (remains 32 teams with existing WCQ & intercontinental play-offs).
- Do **not** add a new U-17 tier; the 2026 FIFA U-17 World Cup is the structural template applied to the existing U-20 tier.
- Do **not** change `OFFSEASON_WEEKS` (remains 8 weeks, which fits 3 group matchdays + 5 knockout rounds exactly).

### Anti-Goals
- Breaking existing saved careers or failing Zod schema validation when loading pre-update saves.
- Allowing a U-20 player called up to the senior national team to play for both Senior and U-20 during the same break/tournament window.
- Exceeding a confederation's World Cup quota with random co-hosts (e.g., never assign 4 OFC hosts when OFC has 3 slots).
- Mixing qualifier tables/scorers into continental finals standings or Team of the Tournament.

---

## 3. Constraints

- **Calendar:** Regular-season international breaks are fixed at `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]` (2 matchdays per break = 8 matchdays/season). Off-season is fixed at `OFFSEASON_WEEKS = 8`.
- **Determinism:** All draws, host selections, and match simulations must use `createRng(...)` with deterministic seeds.
- **Backward Compatibility:** New `Player` and `InternationalCycleState` fields must be optional in TypeScript and Zod (`schema.ts`). `registerInternationalCompetitions` must safely register the 6 new U-20 qualifier competitions and update competition metadata on loaded saves.
- **Worker Delta Sync:** Any new player field (`u20Assists`) must be included in `INTERNATIONAL_PLAYER_FIELDS` in `src/sim/delta.ts` so Web Worker simulation stays in sync with the UI.

---

## 4. Approaches Considered

### Approach A — Six Dedicated U-20 Continental Qualifier Competitions *(Chosen)*
- Add 6 dedicated `international_u20` competitions (`format: 'u20_qualifier'`), one per confederation (`competition:u20q-uefa`, `u20q-afc`, `u20q-caf`, `u20q-concacaf`, `u20q-conmebol`, `u20q-ofc`), running during regular-season international breaks of even-summer seasons.
- **Pros:** Mirrors the existing senior `WCQ → Finals` architecture; cleanly separates qualifier standings, fixtures, top scorers, and Team of the Tournament from continental finals; integrates naturally with `CompetitionPage` and `QualificationPathwayPanel`.
- **Cons:** Adds 6 competition entries to the Competitions directory and ~150–200 U-20 qualifier matches per even-summer season (fast to simulate in the engine).

### Approach B — Integrated Preliminary Stage Inside Existing Continental U-20 Competitions
- Keep only the 6 existing continental U-20 competition IDs and attach regular-season preliminary fixtures to them before transitioning to `group_stage` in summer.
- **Pros:** Fewer competition IDs in the Competitions list.
- **Cons:** Mixes qualifier and finals standings, fixtures, top scorers, and Team of the Tournament under one `competitionId`, conflicting with existing `CompetitionPage`, `queries.ts`, and `teamOfTournament.ts` assumptions.

**Decision:** User selected **Approach A**.

---

## 5. Detailed Design

### 5.1 Competition Catalog & Formats (`competitions.ts`, `types.ts`, `schema.ts`)

Add two `CompetitionFormat` values:
- `'world_cup_48'` (for `competition:fifa-u20-world-cup`)
- `'u20_qualifier'` (for the 6 continental U-20 qualifier competitions)

Update existing competitions in `INTERNATIONAL_COMPETITIONS`:
- `competition:fifa-u20-world-cup`: `teamCount: 48`, `format: 'world_cup_48'` (and include in `DRAWN_TOURNAMENT_IDS` so hosts, pots, and groups are revealed after March break Week 25 via `TournamentDrawPanel`).
- `competition:uefa-u19-championship`: `teamCount: 16` (4 groups of 4 → QF → SF → 3rd/Final)
- `competition:afc-u20-asian-cup`: `teamCount: 16` (4 groups of 4 → QF → SF → 3rd/Final)
- `competition:caf-u20-afcon`: `teamCount: 16` (4 groups of 4 → QF → SF → 3rd/Final)
- `competition:concacaf-u20-championship`: `teamCount: 12` (3 groups of 4 → SF → 3rd/Final)
- `competition:conmebol-u20-championship`: `teamCount: 8` (2 groups of 4 → SF → 3rd/Final)
- `competition:ofc-u19-championship`: `teamCount: 8` (2 groups of 4 → SF → 3rd/Final)

Add 6 new U-20 qualifier competitions (`type: 'international_u20'`, `format: 'u20_qualifier'`, `tier: 1`):
- `competition:u20q-uefa` — `UEFA U-19 Championship Qualifiers` (`UEFA U-19 Q`, `teamCount: 54`)
- `competition:u20q-afc` — `AFC U-20 Asian Cup Qualifiers` (`AFC U-20 Q`, `teamCount: 46`)
- `competition:u20q-caf` — `CAF U-20 AFCON Qualifiers` (`CAF U-20 Q`, `teamCount: 54`)
- `competition:u20q-concacaf` — `CONCACAF U-20 Championship Qualifiers` (`CONCACAF U-20 Q`, `teamCount: 35`)
- `competition:u20q-conmebol` — `CONMEBOL U-20 Championship Qualifiers` (`CONMEBOL U-20 Q`, `teamCount: 10`)
- `competition:u20q-ofc` — `OFC U-19 Championship Qualifiers` (`OFC U-19 Q`, `teamCount: 4`)

Add lookup map `U20Q_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId>` and `U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId>`.

Update `U20_WORLD_CUP_SLOTS`:
```ts
export const U20_WORLD_CUP_SLOTS: Record<Confederation, number> = {
  UEFA: 11,
  CAF: 10,
  AFC: 9,
  CONCACAF: 8,
  CONMEBOL: 7,
  OFC: 3,
};
```
Total = `11 + 10 + 9 + 8 + 7 + 3 = 48`.

Update `registerInternationalCompetitions(state)` so loaded older saves receive the 6 new `u20q-*` competitions and updated `teamCount`/`format` on the modified U-20 competitions (only updating a competition's `teamCount`/`format` if the current season has no already-generated fixtures for that competition, preventing mid-tournament corruption).

---

### 5.2 Random 1–4 Host Selection (`tournaments.ts`, `competitions.ts`)

- **FIFA U-20 World Cup (odd summers):**
  - Select **1–4 random active non-sanctioned U-20 nations** from a randomly selected (or rotating-confederation) confederation without restricting to `HOST_CAPABLE_COUNTRY_IDS` or top-6 FIFA rank:
    - Pick a confederation randomly from confederations that have active U-20 teams (using `rng`, avoiding repeating the immediately preceding U-20 WC host confederation when possible).
    - Choose `hostCount = Math.min(pickHostCount(rng), U20_WORLD_CUP_SLOTS[conf], confActiveU20.length)` so 1–4 random countries are chosen and hosts never exceed the confederation's World Cup quota (e.g., max 3 in OFC).
    - Shuffle `confActiveU20` with `rng.shuffle` and take `hostCount` teams.
  - Hosts count inside their confederation's `U20_WORLD_CUP_SLOTS[conf]` quota, so the total participant count is always **48** (or graceful scaled fallback in sparse test worlds).
- **Continental U-20 Finals (even summers):**
  - Pre-select **1–4 random host nations** at the start of an even-summer season (before U-20 qualifiers are drawn) from ALL active non-sanctioned U-20 teams of that confederation:
    - For UEFA / AFC / CAF / CONCACAF / CONMEBOL: `hostCount = Math.min(pickHostCount(rng), Math.min(4, Math.floor(targetTeams / 2)), confActiveU20.length)`, picked via `rng.shuffle(confActiveU20)`.
    - For OFC: pick `hostCount = Math.min(pickHostCount(rng), Math.min(4, Math.max(1, targetTeams - 2)), confActiveU20.length)` from the stronger active OFC teams (excluding the bottom 2 weakest teams when `confActiveU20.length > targetTeams`) so the preliminary qualifier always contests the weakest teams.
  - Store in `season.tournamentHosts[finalsCompId]` so hosts receive automatic finals berths and do not need to be eliminated in qualifiers.

---

### 5.3 U-20 Continental Qualifiers Engine (`src/sim/international/u20Qualifiers.ts`)

Create a focused module `src/sim/international/u20Qualifiers.ts` invoked on **even-summer seasons** (`(season.year + 1) % 2 === 0`):
- Initialized in `ensureInternationalState` (for inaugural even-summer seasons like 2025/26) and `startNextSeason` (for subsequent even-summer seasons like 2027/28, 2029/30...).
- Advanced/synced after each international break week (`4, 8, 14, 25`) in `advanceWeek`.

#### Format per Confederation
For each confederation `conf`, let `hosts = season.tournamentHosts[finalsCompId] ?? []`, `nonHosts = activeU20(conf).filter(t => !hosts.includes(t.id))` (sorted by FIFA rank ascending), and `slotsNeeded = Math.max(0, finalsTargetTeams - hosts.length)`.

1. **UEFA, AFC, CAF, CONCACAF:**
   - All `nonHosts` enter the qualifier group stage (if `nonHosts.length <= slotsNeeded`, all qualify directly without needing elimination, though if `nonHosts.length >= 4` we still run a seeding group stage if desired—actually if `nonHosts.length <= slotsNeeded`, pass them directly so sparse test worlds stay fast and clean).
   - Otherwise, partition `nonHosts` via rank-seeded pots into `groupCount = Math.min(10, Math.max(2, Math.ceil(nonHosts.length / 5)))` groups of 4–6 teams.
   - Schedule a **single round-robin** per group (3–5 matchdays) across the international break slots (`week 4 MD1/MD2`, `week 8 MD1/MD2`, `week 14 MD1` — finishes by week 14!).
   - On completion (all fixtures in `u20q-*` completed), rank all non-host teams across groups using `rankTeamsByGroupTier(standings, completedFixtures)` (which applies FIFA bottom-team normalization for unequal group sizes) and store `[...hosts, ...topNonHosts.slice(0, slotsNeeded)]` in `state.internationalCycle.u20ContinentalQualifiers[`${conf}:${evenSummerYear}`]`.
2. **CONMEBOL (10 nations → 8-team finals):**
   - `nonHosts` split into 2 seeded groups of 4–5 (single round-robin, 3–5 matchdays across weeks 4, 8, 14).
   - Top `slotsNeeded` (`8 - hosts.length`) teams via `rankTeamsByGroupTier` join `hosts` in the 8-team CONMEBOL U-20 Championship.
3. **OFC (small pool → 8-team finals):**
   - Let `excess = nonHosts.length - slotsNeeded`.
   - If `excess <= 0`: all `nonHosts` qualify directly alongside `hosts` (no elimination matches needed; immediately record qualified list).
   - If `excess === 1` (e.g., 9 active teams for 8 spots): top `slotsNeeded - 1` non-hosts receive direct byes; the **2 weakest non-host teams** play a **2-legged home-and-away play-off** (`stage: 'playoff'`, `leg: 1` on Week 4 MD1 and `leg: 2` on Week 4 MD2) for the final berth. Winner joins hosts + bye teams.
   - If `excess >= 2` (e.g., 10–11 active teams for 8 spots): top `slotsNeeded - 1` non-hosts receive direct byes; the **bottom `excess + 1` weakest non-host teams** (3 teams if 10 total, 4 teams if 11 total) play a **single round-robin preliminary group** (`stage: 'group_stage'`, 3 matchdays across Week 4 MD1/MD2 and Week 8 MD1) with the group winner taking the final berth!
   - Record qualified teams into `state.internationalCycle.u20ContinentalQualifiers[`OFC:${evenSummerYear}`]`.

#### Pre-update Saves Loaded Mid-Season (Builder-Check Resolution — Agent Call)
- When `ensureInternationalState` runs on a loaded pre-update save during an even-summer season:
  - Only initialize U-20 qualifiers if `season.phase === 'regular' && season.currentWeek <= 4` and no U-20 qualifier fixtures exist yet.
  - If the save is already past Week 4 (or in midseason/offseason), skip U-20 qualifier initialization for that underway season so no past-week unplayable fixtures are generated; that summer's continental U-20 finals fall back gracefully to FIFA rank, and U-20 qualifiers start cleanly at the next even-summer `startNextSeason`.

#### Exclusion from Team of the Tournament & Coach Reviews (Builder-Check Resolution — Agent Call)
- Although `u20q-*` competitions use `type: 'international_u20'` (so they appear under both Youth and International filters), they have `format: 'u20_qualifier'`.
- Exclude `competition.format === 'u20_qualifier'` in `src/sim/season/teamOfTournament.ts` and `src/sim/international/coachReview.ts` (matching how senior `wc_qualifier` is excluded), so qualifiers never generate spurious TOT XIs or trigger false post-tournament sackings of qualified U-20 coaches.

#### U-20 Cohort Alignment (`u20EditionYear`) (Builder-Check Resolution — Agent Call)
- Align regular-season international break refreshes (`advance.ts`) with `offseason.ts:160`: use `const summerYear = season.year + 1; const u20EditionYear = summerYear % 2 === 0 ? summerYear + 1 : summerYear;` (e.g., 2025/26 qualifiers and Summer 2026 continental finals both use the 2027 U-20 WC cohort, born 2007–2011). Because Season 1 U19 academy generation creates players aged 16–18 (born 2007–2009, 3+ GKs/club), the entire U19 pool is eligible from Day 1 and the same cohort progresses smoothly from qualifiers → continental finals → U-20 World Cup.

#### Feeding Continental U-20 Finals → FIFA U-20 World Cup
- In `tournaments.ts` (`selectParticipantsWithoutHosts` for `kind === 'u20_continental'`):
  - Read `state.internationalCycle?.u20ContinentalQualifiers?.[`${conf}:${summerYear}`]` first, falling back to FIFA-ranked active U-20 teams only if qualifiers were not run (e.g., sparse synthetic tests or pre-update saves).
- When a `u20_continental` finals completes (`advanceSummerTournamentStages`):
  - Rank all finalists thoroughly so every confederation's full World Cup quota (up to 11 for UEFA, 10 for CAF, 9 for AFC, 8 for CONCACAF, 7 for CONMEBOL, 3 for OFC) is deterministically ordered by actual tournament performance:
    1. Champion (`final` winner)
    2. Runner-up (`final` loser)
    3. 3rd place (`third_place` winner)
    4. 4th place (`third_place` loser)
    5. Quarter-final losers (ordered by group-stage record via `sortCrossGroupStandings`)
    6. Remaining group-stage teams (ordered by group tier via `rankTeamsByGroupTier`)
  - Store this full ordered list in `state.internationalCycle.u20Qualifiers[`${conf}:${summerYear + 1}`]`.
  - Notice: for 16-team finals (UEFA/CAF/AFC), this ranks all 16 teams cleanly (covering 11/10/9 slots); for 12-team CONCACAF, ranks all 12 (covering 8 slots); for 8-team CONMEBOL, ranks all 8 (covering 7 slots); for 8-team OFC, ranks all 8 (covering 3 slots).

---

### 5.4 48-Team FIFA U-20 World Cup Engine (`tournaments.ts`, `knockoutBracket.ts`, `participants.ts`)

1. **Participant Resolution (`resolveU20WorldCupParticipants`):**
   - Target sizes (graceful scaling for sparse worlds): `48 → 32 → 24 → 16 → 12 → 8 → 4`.
   - Select 1–4 random hosts (`selectU20WorldCupHosts`) if not already stored in `season.tournamentHosts['competition:fifa-u20-world-cup']`.
   - For each confederation in `U20_CONFEDERATION_ORDER`, fill up to `U20_WORLD_CUP_SLOTS[conf]` (counting any hosts from that confederation toward the quota) from `u20Qualifiers[`${conf}:${summerYear}`]`, then active U-20 fallback if needed.
   - No intercontinental play-offs.
2. **48-Team Draw (`drawWorldCup48Groups`):**
   - 12 groups (`A`–`L`), 4 teams per group, 4 pots of 12 teams.
   - Place the 1–4 hosts in Pot 1 and assign them to separate groups (`A`, `B`, `C`, `D`...).
   - Fill remaining Pot 1 slots by FIFA rank; shuffle into remaining groups.
   - Draw Pots 2, 3, 4 via backtracking with confederation constraint: **at most 1 team per confederation per group** (always feasible since max confederation quota is UEFA = 11 ≤ 12 groups; includes minimum-conflict fallback for exotic custom worlds).
   - Randomize non-Pot-1 slot positions (`randomizeNonPot1Slots`) and use `generateFixedSlotGroupRounds` for the 3 group matchdays.
   - Reveal draw after Week 25 in `revealSummerTournamentDraws` (since `fifa-u20-world-cup` is added to `DRAWN_TOURNAMENT_IDS`). Note: in `revealSummerTournamentDraws`, handle `spec.kind === 'u20_world_cup'` using `resolveU20WorldCupParticipants`!
   - Also fix `revalidateDraw` in `tournaments.ts` so it checks the competition's tier (`'u20'` vs `'senior'`) when replacing an inactive team!
3. **48-Team Knockout Bracket (`build48TeamBracket` in `knockoutBracket.ts`):**
   - From 12 groups of 4:
     - Top 2 per group = 24 teams (`1A`–`1L`, `2A`–`2L`).
     - 8 best 3rd-place teams = `getBestRankedTierRows(standings, 2, 8).filter(r => r.qualified)`.
   - Construct 16 Round of 32 pairs (`round_of_32`) arranged so:
     - Top half (ties 1–8) and Bottom half (ties 9–16) separate every group's 1st and 2nd placed teams onto opposite halves (so same-group top-2 cannot meet again until the Final).
     - The 8 designated group winners (`1A, 1B, 1C, 1D, 1E, 1F, 1G, 1H` or balanced across halves: e.g. top half `1A, 1B, 1D, 1E` + bottom half `1G, 1H, 1J, 1K`) face the 8 advancing 3rd-place teams via backtracking/matching so **no group winner ever faces a 3rd-place team from its own group**.
     - The remaining 4 group winners (`1C, 1F, 1I, 1L`) face 4 runners-up from different groups on the appropriate half; the remaining 8 runners-up pair against runners-up from different groups.
   - In `advanceSummerTournamentStages`:
     - When `numGroups === 12`: schedule `round_of_32` at `nextOffWeek` (week 4) and set `continentalStages[compId] = 'round_of_32'`.
     - Add handler `if (currentStage === 'round_of_32')`: pair adjacent winners into 8 `round_of_16` ties at `nextOffWeek` (week 5).
     - Existing `round_of_16` (week 5) → `quarter_final` (week 6) → `semi_final` (week 7) → `final` + `third_place` (week 8) handles the rest seamlessly!

---

### 5.5 Senior National Team Call-Ups for U-20 Players (`squads.ts`, `advance.ts`)

1. **Coach Selection Based on Form & OVR (`squads.ts`):**
   - Extend `computeCallUpScore(player, context?)` where optional `context?: { tier: NationalTeamTier; coachYouth?: number; onDate?: string }`:
     - Base score remains `ovr * 0.55 + formScore * 0.25 + fitnessScore * 0.2 - fatiguePenalty` (already driven by **OVR, form, and fitness**, never inflated by raw `potential`).
     - When `context?.tier === 'senior'` and the player is U-20-aged (`getAge(player.birthDate, context.onDate) <= 20`):
       - The senior head coach decides strictly on **current OVR and form** modulated by their `attributes.youth` willingness (1–99):
         - A youth-minded coach (`coachYouth >= 60`) applies a modest form-and-OVR-gated trust factor (e.g., when `player.form >= 6.5`, up to `+3` scaled by `(coachYouth - 50) / 50` and `(player.form - 6.0)` and `ovr / 80`), while a veteran-biased coach (`coachYouth < 45`) applies a slight caution discount (e.g., up to `-2` when `player.form < 7.0`), so selection always stays grounded in actual **form + OVR** rather than unfulfilled potential.
   - Pass the senior team's head coach's `attributes.youth` into `selectNationalSquad` inside `refreshNationalTeamSquads`.
2. **Cap-Tying & Window Exclusivity (Includes Builder-Check Resolution — Agent Call):**
   - In `isPlayerEligibleForNationalTeam` and `buildEligiblePlayerBuckets` for `tier === 'u20'`:
     - If `player.capTiedCountryId` is set (they already played a competitive senior match for a nation), they are only U-20 eligible for `player.capTiedCountryId` (never their second nationality).
   - **Scoped `claimedSenior` in summer off-season:**
     - During regular-season FIFA breaks, all active senior teams have WCQ or friendly fixtures, so all active senior teams keep `claimedSenior` priority over U-20 (no double-booking).
     - During **summer off-season** (`offseason.ts`), pass `seniorBlockingTeamIds` (the set of senior teams actually participating in that summer's tournaments) into `refreshNationalTeamSquads` so **idle** senior teams (e.g., UEFA/CONMEBOL/AFC/OFC senior teams during an odd-year U-20 World Cup summer) do **not** lock their U-20 wonderkids out of playing in the U-20 World Cup or continental U-20 finals!
     - Any U-20 player not blocked by an active senior tournament remains eligible for U-20—even if they have previous senior caps.

---

### 5.6 Player Profile, Players List & Delta Sync (`types.ts`, `schema.ts`, `apply.ts`, `delta.ts`, `queries.ts`, `PlayerPage.tsx`, `PlayersPage.tsx`)

1. **Data & Simulation Sync:**
   - Add `u20Assists?: number` to `Player` in `src/domain/types.ts` and `u20Assists: countSchema.optional()` in `src/domain/schema.ts`.
   - In `src/sim/season/apply.ts`: when `isU20`, record `p.u20Assists = (p.u20Assists ?? 0) + (assistsByPlayer.get(pid) ?? 0)` alongside `u20Caps` and `u20Goals`.
   - In `src/sim/delta.ts`: add `'u20Assists'` to `INTERNATIONAL_PLAYER_FIELDS` and `internationalFields()`.
   - In `src/features/queries.ts`:
     - Extend `getPlayerInternationalTotals` to accumulate and return `u20Assists` as well as `totalCaps` (`internationalCaps + u20Caps`), `totalGoals` (`internationalGoals + u20Goals`), and `totalAssists` (`internationalAssists + u20Assists`).
     - Verify `buildInternationalIndex` counts all `isNationalTeamId` matches (including the 6 new `u20q-*` qualifier competitions, continental U-20 finals, and 48-team U-20 World Cup) into `playerYears`, `playerTeamIds`, and `playerHonors`.
2. **Player Profile UI (`src/features/players/PlayerPage.tsx`):**
   - In `PlayerInternationalStatsCard`:
     - Show team links for both Senior NT (`nt:senior:...`) and U-20 NT (`nt:u20:...`) when the player has U-20 appearances, U-20 honors, or is in an active U-20 squad.
     - Present clear Senior, U-20, and Total stats:
       - **Senior:** Senior Caps, Senior Goals, Senior Assists, Senior Avg Rating
       - **U-20:** U-20 Caps, U-20 Goals, U-20 Assists, U-20 Avg Rating
       - **Total International (Senior + U-20):** Total Caps, Total Goals, Total Assists (shown cleanly in a compact summary strip so both combined and per-tier numbers are immediately visible).
     - Keep `International honors` showing both Senior and U-20 tournament placements (with tier emblem and tournament links) and `International history` table listing year-by-year Senior and U-20 appearances/goals/assists/ratings.
3. **Players Directory UI (`src/features/players/PlayersPage.tsx`):**
   - In the `Intl` column, display both Senior and U-20 caps/goals when a player has both (e.g., `12 (4) · U20 6 (2)`), or whichever tier(s) are non-zero, alongside the international honors badge.

---

### 5.7 Competition & Pathway UI (`CompetitionPage.tsx`, `QualificationPathwayPanel.tsx`, `competitionFilters.ts`, `KnockoutBracket.tsx`)

- `CompetitionPage.tsx`:
  - Support `format === 'u20_qualifier'` (group tables + qualified badges + OFC preliminary playoff bracket when OFC runs a 2-team play-off).
  - Support `format === 'world_cup_48'` (12 group tables A–L, best-3rd-placed ranking table showing top 8 advancing to R32, updated subtitle copy, and R32→Final knockout bracket).
  - Update `confederationLabel` to recognize `u20q-*` slugs (`uefa`, `afc`, `caf`, `concacaf`, `conmebol`, `ofc`).
- `QualificationPathwayPanel.tsx`:
  - Extend `hasQualificationPathway` and render pathway views for:
    - `competition:fifa-u20-world-cup` (48 teams, 1–4 hosts, 6 confederation quotas, no intercontinental play-offs, links to all 6 continental U-20 finals).
    - All 6 continental U-20 finals (linking back to their `u20q-*` qualifier and forward to the FIFA U-20 World Cup).
    - All 6 `u20q-*` qualifiers (explaining group format or OFC weakest-team preliminary, linking to the continental U-20 finals).
- `KnockoutBracket.tsx`:
  - Already includes `round_of_32` in `STAGES` and treats `international_u20` as single-leg (note: for `u20_qualifier` OFC 2-legged play-off, treat `format === 'u20_qualifier'` as two-legged when legs exist).

---

## 6. Left to the Builder

- Exact CSS spacing/visual polish of the Senior / U-20 / Total breakdown in `PlayerInternationalStatsCard` (matching existing Tailwind design tokens and responsive grid).
- Exact tie-ordering layout inside `build48TeamBracket` provided it satisfies: (a) 16 unique R32 ties covering all 24 top-2 teams + 8 best 3rd-place teams, (b) no same-group matchups in R32, (c) same-group 1st and 2nd placed on opposite bracket halves.
- Helper refactoring between `qualifiers.ts` and `u20Qualifiers.ts` to avoid duplicating group partitioning / standing creation utilities.
- Updating existing unit/integration tests whose snapshots or assertions assume 24-team U-20 WC, 8-team UEFA U-19, 12-team CAF U-20, 10-team CONMEBOL U-20, or `isDrawnTournament('competition:fifa-u20-world-cup') === false`.
