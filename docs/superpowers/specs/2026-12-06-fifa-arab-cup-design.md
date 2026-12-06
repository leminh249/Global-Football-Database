# FIFA Arab Cup & Mid-Season Regional Tournaments Design

**Date:** 2026-12-06  
**Status:** Draft (pending user approval)  
**Scope:** Project — national team simulation, scheduling, host selection, alternate squads, UI, and tests.

---

## 1. Intent & Why

Add the **FIFA Arab Cup** to the national-team simulation based on the real-world FIFA Arab Cup structure ([Wikipedia: FIFA Arab Cup](https://en.wikipedia.org/wiki/FIFA_Arab_Cup)), and align all sub-confederation regional cups (`AFF`, `WAFF`, `SAFF`, `EAFF`, `CAFA`) with realistic **mid-season (November–December)** scheduling rather than the summer off-season.

Moving regional cups out of the summer off-season serves two goals simultaneously:
1. Reflects real-world scheduling (FIFA Arab Cup in November–December; regional cups outside the summer major-tournament window while major tournaments like World Cup, Euro, Copa América, Asian Cup, AFCON, Gold Cup, OFC, and U-20 remain in the summer off-season).
2. Eliminates calendar collisions with the FIFA World Cup and AFCON, while keeping regional cups on **alternate squads (đội hình phụ)** because they fall outside official FIFA international breaks.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Add `competition:fifa-arab-cup` for the **23 Arab national teams** (12 AFC + 11 CAF), all already present in `src/data/seed/countries.json`.
- Implement the Wikipedia FIFA Arab Cup format:
  - **Qualifying play-offs (`preliminary`):** 9 automatic qualifiers (host + defending champion + highest FIFA-ranked Arab teams) and 14 remaining teams playing 7 single-leg play-off matches for the final 7 group-stage spots (generalized cleanly if fewer than 23 teams are active).
  - **Group stage (`group_stage`):** 16 teams drawn into 4 groups of 4 (Groups A–D), single round-robin, top 2 per group advance.
  - **Knockout stage:** Single-leg Quarter-finals → Semi-finals → Third-place play-off + Final.
- Run FIFA Arab Cup every **4 years in mid-season (late November–December)** on `season.year % 4 === 1` (`2025–26`, `2029–30`, `2033–34`, ...).
- **Suppress WAFF Championship** in any season where FIFA Arab Cup is held (`season.year % 4 === 1`); WAFF Championship runs in the alternating odd seasons (`season.year % 4 === 3`: `2027–28`, `2031–32`, ...).
- Move all existing regional sub-confederation cups (`AFF`, `WAFF`, `SAFF`, `EAFF`, `CAFA`) from summer off-season to **mid-season (late November–December)** on odd seasons (`season.year % 2 === 1`).
- Rotate the FIFA Arab Cup host across Arab nations that meet **both FIFA ranking and football development thresholds** (avoiding consecutive repeat hosts and never picking undeveloped nations at random).
- Use **disjoint alternate squads (đội hình phụ)** for all mid-season regional cups (including FIFA Arab Cup) so first-choice international squads (`nt.squadPlayerIds`) and club competitions remain undisturbed.
- Maintain full UI support (Competitions list, Competition detail, Draw tab, Knockout bracket with Preliminary round, National Team Regional Squad tab) and backward compatibility with existing saves.

### Non-Goals
- Changing the schedule or format of major senior or U-20 tournaments (FIFA World Cup, UEFA Euro, Copa América, AFC Asian Cup, CAF AFCON, CONCACAF Gold Cup, OFC Nations Cup, FIFA U-20 World Cup, U-20 continental championships, Nations League).
- Adding new countries or modifying `countries.json` (all 23 nations already exist).
- Pausing domestic or continental club leagues during mid-season regional tournaments.

### Anti-Goals
- **No random undeveloped hosts:** Never assign FIFA Arab Cup hosting to low-ranked / undeveloped football nations (e.g., Somalia, Djibouti, South Sudan) unless they genuinely climb in rankings and football development during a long career.
- **No WAFF + Arab Cup collision:** Never schedule WAFF Championship in the same season as FIFA Arab Cup.
- **No schema breakage:** Do not break existing saved careers (`parseGameStateFast` / `gameStateSchema` must remain backward-compatible; `registerInternationalCompetitions` must register `competition:fifa-arab-cup` automatically on load).
- **No FIFA break / Nations League collision:** Mid-season tournaments run only in odd seasons (`season.year % 2 === 1`, when Nations League is inactive) and outside `INTERNATIONAL_BREAK_WEEKS` (`[4, 8, 14, 25]`).

---

## 3. Constraints

- **Season calendar & mid-season transfer window:** Regular season has `SEASON_WEEKS = 34`, anchored on the Saturday of the week containing August 9. Crucially, finishing **Week 17** transitions `season.phase` into the 4-step `'midseason'` transfer-only phase (`advanceMidseasonWeek`, no matches simulated) before returning to `'regular'` at **Week 18**. For `INITIAL_SEASON_YEAR = 2025`:
  - Week 17: `2025-11-29` (Thu `2025-11-27`, Sun `2025-11-30`) — final week before the mid-season transfer window
  - *(Mid-season transfer window: 4 market steps, no matches)*
  - Week 18: `2025-12-06` (Thu `2025-12-04`, Sun `2025-12-07`)
  - Week 19: `2025-12-13` (Thu `2025-12-11`, Sun `2025-12-14`)
  - Week 20: `2025-12-20` (Thu `2025-12-18`, Sun `2025-12-21`)
  - Week 21: `2025-12-27` (Thu `2025-12-25`, Sun `2025-12-28`)
  - Week 22: `2026-01-03` (Thu `2026-01-01`, Sun `2026-01-04`)
  - Week 23: `2026-01-10` (Thu `2026-01-08`, Sun `2026-01-11`)
  - Week 24: `2026-01-17` (Thu `2026-01-15`, Sun `2026-01-18`) — completes before the Week 25 international break
- **Stage progression granularity:** `advanceWeek` simulates all fixtures for `week` once and advances knockout stages at the end of that week. Therefore each distinct stage transition (`preliminary → group_stage`, `group_stage → quarter_final`, `quarter_final → semi_final`, `semi_final → final`) must occur on a subsequent week.
- **Existing tests:** `competitions.test.ts`, `tournaments.test.ts`, `integration.test.ts`, `participants.test.ts`, `TournamentDrawPanel.test.tsx`, `CompetitionPage.test.tsx`, and `simulationGolden.test.ts` assert summer tournament lists, alternate squad behavior, and golden simulation snapshots — these will need intentional updates where regional cups moved from summer to mid-season and where FIFA Arab Cup is added.

---

## 4. Approaches Considered

### Approach A (Selected): Extend the Unified Engine in `src/sim/international/tournaments.ts`
- Split tournament catalogs into `getSummerTournamentsForYear(summerYear)` and `getMidseasonTournamentsForYear(seasonYear)`, sharing one `TournamentSpec` interface (aliased/retained as `SummerTournamentSpec` if imported externally, or exported alongside `TournamentSpec`).
- Reuse `tournaments.ts` for group drawing, round-robin generation, bracket progression (`build16TeamBracket`, `build12TeamBracket`, `build2GroupBracket`), venue picking (`pickFixtureVenue`), and honor recording (`recordHonor`).
- Add clean support for:
  1. Optional `preliminary` qualifying play-off round that transitions into drawing and scheduling the 16-team `group_stage`.
  2. Mid-season week/date scheduling (`getInternationalBreakDate`) during `advanceWeek` (Weeks 16–23).
  3. Generalized alternate-squad generation for all mid-season regional tournament entrants.
  4. Development-weighted, non-repeating host selection for FIFA Arab Cup reusing `buildFootballInfraIndex` + `computeFootballDevelopmentScore`.
- **Trade-offs:** Single source of truth for tournament simulation, minimal code duplication, zero save-schema changes. `tournaments.ts` increases in size slightly (~150–200 lines), kept readable via small focused helpers.

### Approach B (Rejected): Separate `midseasonTournaments.ts` Module
- Keep `tournaments.ts` strictly summer-only and create an independent mid-season tournament module.
- **Trade-offs:** Isolates Arab Cup's `preliminary` stage, but duplicates group draws, round-robin scheduling, two-legged knockout handling (AFF), venue selection, and honor recording across two modules.

**Decision:** User selected **Approach A**.

---

## 5. Detailed Design

### 5.1 Competition Definition & Membership (`src/sim/international/competitions.ts`)

Add `'arab'` to `RegionalZone`:
```ts
export type RegionalZone = 'aff' | 'waff' | 'saff' | 'eaff' | 'cafa' | 'arab';
```

`REGIONAL_MEMBERSHIP.arab` (23 nations: 12 AFC + 11 CAF):
- **AFC (12):** `country:bhr`, `country:irq`, `country:jor`, `country:kuw`, `country:lbn`, `country:oma`, `country:ple`, `country:qat`, `country:ksa`, `country:syr`, `country:uae`, `country:yem`
- **CAF (11):** `country:alg`, `country:com`, `country:dji`, `country:egy`, `country:lby`, `country:mtn`, `country:mar`, `country:som`, `country:ssd`, `country:sdn`, `country:tun`

Add to `INTERNATIONAL_COMPETITIONS`:
```ts
{
  id: 'competition:fifa-arab-cup',
  name: 'FIFA Arab Cup',
  shortName: 'Arab Cup',
  type: 'international_regional',
  countryId: null,
  tier: 2,
  logo: '/assets/competitions/fifa-arab-cup.svg',
  teamCount: 16,
  format: 'group_knockout',
}
```

- **Drawn tournament:** Add `'competition:fifa-arab-cup'` to `DRAWN_TOURNAMENT_IDS` so its hosts, pots, and 4 groups are persisted in `season.tournamentDraws` and displayed in the **Draw** tab.
- **Confederation classification:** Because the Arab Cup spans AFC and CAF and its id starts with `fifa-`, `getCompetitionConfederation` returns `null` and `confederationLabel` in `CompetitionPage.tsx` returns `'World'` (same as `competition:fifa-world-cup`). No special confederation mapping needed.
- **Logo asset:** Add a clean vector emblem at `public/assets/competitions/fifa-arab-cup.svg`.
- **FIFA ranking weight:** `rankings.ts` already assigns importance weight `25` to `international_regional` matches (matching FIFA Arab Cup's official competitive status).

### 5.2 Schedule Cadence & WAFF Exclusion

Define two spec selectors in `src/sim/international/competitions.ts`:

1. **`getSummerTournamentsForYear(summerYear: number)`**
   - Keeps **only** major senior & U-20 tournaments:
     - `summerYear % 4 === 2`: FIFA World Cup
     - `summerYear % 4 === 0`: UEFA Euro, CONMEBOL Copa América, OFC Nations Cup
     - `summerYear % 4 === 3`: AFC Asian Cup
     - `summerYear % 2 === 1`: CAF AFCON, CONCACAF Gold Cup, FIFA U-20 World Cup
     - `summerYear % 2 === 0`: All 6 U-20/U-19 continental championships
   - **Removes** all 5 `kind: 'regional'` specs (`aff`, `waff`, `saff`, `eaff`, `cafa`) from summer.

2. **`getMidseasonTournamentsForYear(seasonYear: number)`**
   - Returns `[]` on even seasons (`seasonYear % 2 === 0`, when Nations League runs).
   - On odd seasons (`seasonYear % 2 === 1`: `2025`, `2027`, `2029`, `2031`, `2033`, ...):
     - If `seasonYear % 4 === 1` (`2025`, `2029`, `2033`, ...):
       - **`competition:fifa-arab-cup`**: `kind: 'regional'`, `regionalZone: 'arab'`, `targetTeams: 16`, `groupSize: 4`, `hasThirdPlace: true`, `hasPreliminaryPlayoff: true`, `startWeek: 17` (play-off at Week 17; group stage & knockouts run continuously Weeks 18–22 after the mid-season window).
       - **WAFF Championship is OMITTED.**
     - Else (`seasonYear % 4 === 3`: `2027`, `2031`, ...):
       - **`competition:waff-championship`**: `kind: 'regional'`, `regionalZone: 'waff'`, `targetTeams: 12`, `groupSize: 4`, `startWeek: 18`.
     - In **all** odd seasons (`seasonYear % 2 === 1`):
       - `competition:aff-championship` (`targetTeams: 10`, `groupSize: 5`, `twoLeggedKnockout: true`, `startWeek: 18`)
       - `competition:saff-championship` (`targetTeams: 8`, `groupSize: 4`, `startWeek: 18`)
       - `competition:eaff-e1-championship` (`targetTeams: 4`, `groupSize: 4`, `roundRobinOnly: true`, `startWeek: 18`)
       - `competition:cafa-nations-cup` (`targetTeams: 6`, `groupSize: 3`, `hasThirdPlace: true`, `startWeek: 18`)

#### Exact Mid-Season Week Timeline *(builder call — avoids pausing mid-group-stage across the 4-step mid-season transfer window between Week 17 and Week 18)*

All mid-season dates use `getInternationalBreakDate(season.year, week, matchday)`:

- **FIFA Arab Cup (`preliminary` Week 17, Finals continuously Weeks 18–22):**
  - **Week 17** (Thu, ~Nov 27): `preliminary` — 7 single-leg qualifying play-off matches (14 lower-ranked teams → 7 winners). At end of Week 17, draw 4 groups of 4 and schedule group stage (so the 16-team Draw is revealed and visible throughout the mid-season transfer window).
  - *(Mid-season transfer window runs cleanly between Play-offs and Group Stage — zero interruption inside the finals!)*
  - **Week 18** (Thu ~Dec 4 & Sun ~Dec 7): `group_stage` Round 1 & Round 2.
  - **Week 19** (Thu, ~Dec 11): `group_stage` Round 3. At end of Week 19, top 2 per group advance to QF via `build16TeamBracket`.
  - **Week 20** (Thu, ~Dec 18): `quarter_final` — 4 single-leg ties.
  - **Week 21** (Thu, ~Dec 25): `semi_final` — 2 single-leg ties.
  - **Week 22** (Thu, ~Jan 1): `final` + `third_place` — Final and Third-place play-off.
  - *(Edge case: if active Arab teams ≤ 16 so no `preliminary` round is needed, start `group_stage` at Week 18 and follow the same W18–W22 timeline.)*

- **Other Regional Cups (`startWeek = 18`, 100% continuous after the mid-season window):**
  - **Group stage:**
    - 4-team / 3-team groups (`WAFF`, `SAFF`, `EAFF`, `CAFA`): 3 rounds across Weeks 18, 19, 20 (1 matchday/week: Dec 4, Dec 11, Dec 18).
    - 5-team groups (`AFF`): 5 rounds compacted across Weeks 18 (MD1, MD2), 19 (MD1, MD2), 20 (MD1) — identical to existing `compactIntoThreeWeeks`.
  - **Knockout stage:**
    - `EAFF`: completes at end of Week 20 (`roundRobinOnly`, Dec 18).
    - `CAFA`: Week 21 `final` + `third_place` (Dec 25) → complete.
    - `WAFF` / `SAFF`: Week 21 `semi_final` (Dec 25) → Week 22 `final` (Jan 1) → complete.
    - `AFF` (`twoLeggedKnockout: true`): Week 21 `semi_final` Leg 1 (Dec 25), Week 22 `semi_final` Leg 2 (Jan 1) → Week 23 `final` Leg 1 (Jan 8), Week 24 `final` Leg 2 (Jan 15) → complete.

All mid-season regional tournaments finish cleanly by Week 20–24, strictly before the Week 25 international break and far away from the summer off-season.

### 5.3 FIFA Arab Cup Host Rotation & Eligibility

Create `selectArabCupHost(state, activeArabTeams, seasonYear, rng): NationalTeamId[]`:
- Always returns a **single host** (`[hostId]`), matching FIFA Arab Cup's centralized single-nation hosting.
- **Infrastructure & ranking gate** (reusing `buildFootballInfraIndex` and `computeFootballDevelopmentScore` from `u20Qualifiers.ts`):
  - Compute `score = computeFootballDevelopmentScore(state, team.countryId, infra)` for each active eligible Arab team.
  - Eligible host requires:
    1. Strong live FIFA ranking: `team.fifaRank <= 85`.
    2. Developed football ecosystem: `score >= (infra.hasClubs ? 42 : 24)`.
    3. When `infra.hasClubs` is true: at least 2 distinct stadiums with capacity `>= 15_000` in that country.
  - Graceful fallback (only for minimal synthetic test worlds where no Arab nation meets the full gate): take top half (min 1, max 6) of active Arab teams sorted by `score` descending, then `fifaRank` ascending.
- **No consecutive repeat host:** Look up the immediately preceding Arab Cup host from prior seasons (`state.seasons` with `s.year < seasonYear` sorted descending, checking `s.tournamentHosts?.['competition:fifa-arab-cup']?.[0]`). If more than 1 eligible candidate exists, exclude that previous host.
- **Weighted draw:** Pick 1 host via `pickWeightedU20Hosts(candidates, 1, rng)` (weighted by development score) using deterministic RNG `${state.seed}:${season.id}:competition:fifa-arab-cup:hosts`.
- Host is pre-selected via `ensureMidseasonTournamentHosts(state, season)` at season initialization (called from `ensureInternationalState` and `startNextSeason` rollover) so the host is visible before Week 16.

### 5.4 FIFA Arab Cup Qualification, Play-offs & Group Draw

#### Defending Champion Resolution
- Look up the most recent prior FIFA Arab Cup winner:
  1. Check `state.internationalCycle?.completedTournaments` for the highest year `< season.year` with key `competition:fifa-arab-cup:<year>`.
  2. Fallback to checking `nationalTeams` honors for the latest `competition:fifa-arab-cup` `'winner'` with `year < season.year`.
  3. For the inaugural **2025** edition (when no prior in-game edition exists): default defending champion to **`nt:senior:country:alg`** (Algeria, real-life 2021 FIFA Arab Cup champions), if active and eligible.

#### Automatic vs Play-off Split
Given `activeArab` (active, non-sanctioned senior teams in `REGIONAL_MEMBERSHIP.arab`, sorted by `fifaRank` ascending then `id`):
- If `activeArab.length < 4`: skip tournament.
- If `activeArab.length <= 16`: skip `preliminary`; take `16 | 12 | 8 | 6 | 4` teams directly to `group_stage` (Host + Champion prioritized first).
- If `activeArab.length > 16` (standard **23 teams**):
  - `playoffCount = Math.min(activeArab.length, 2 * (activeArab.length - 16))` (for 23 teams → **14 play-off teams** → **7 single-leg ties**).
  - `autoCount = activeArab.length - playoffCount` (for 23 teams → **9 automatic qualifiers**).
  - Automatic qualifiers (`autoTeams`, size `autoCount`):
    1. Host (`hostId`), if in `activeArab`.
    2. Defending champion (`championId`), if in `activeArab` and distinct from host.
    3. Fill remaining `autoCount` slots with the highest FIFA-ranked remaining teams from `activeArab`.
  - Play-off entrants (`playoffTeams`, size `playoffCount`):
    - All remaining teams in `activeArab` not in `autoTeams`, sorted by `fifaRank` ascending (`[0 .. 2k-1]`).
    - Pair seeded top-half vs bottom-half: `(playoffTeams[i], playoffTeams[playoffCount - 1 - i])` for `i = 0 .. k-1` (e.g., 10th vs 23rd, 11th vs 22nd, ..., 16th vs 17th).
  - Store `season.competitionClubs['competition:fifa-arab-cup'] = [...autoTeams, ...playoffTeams]` (all 23 entrants) during `preliminary` so all 23 nations appear in the competition and receive alternate squads; once `preliminary` completes and the 16-team group stage is drawn, keep all 23 or update?
    - **Builder call:** Keep `season.competitionClubs['competition:fifa-arab-cup']` containing the 16 finalists once the group stage starts (or keep all 23 entrants? Wait: `NationalTeamPage` checks `competitionClubs[compId].includes(nt.id)` to label regional squad, and `CompetitionPage` Teams tab shows `competitionClubs[compId]`). Keeping **all 23 entrants** during `preliminary`, and updating `season.competitionClubs['competition:fifa-arab-cup']` to the **16 group-stage finalists** (or keeping all 23 — wait: if eliminated play-off teams stay in `competitionClubs`, the Teams tab shows all 23 entrants while Groups/Standings show the 16 finalists; conversely if updated to 16 finalists, the Teams tab matches `teamCount: 16` cleanly while eliminated teams still show their `preliminary` fixture in Fixtures/Bracket!). Let's update `season.competitionClubs['competition:fifa-arab-cup']` to the 16 finalists once the group stage is drawn — while retaining `regionalAlternateSquads` for all 23 entrants so match history & completed lineups stay consistent.

#### Group Stage Draw (after Week 17 `preliminary` completes)
- Combine the `9` automatic qualifiers + `7` play-off winners = **16 teams**.
- Build 4 pots of 4 (`buildArabCupGroups` / `buildGroups` extension):
  - **Pot 1 (4 teams):** Host (seeded into Group A slot 1) + Defending Champion (if distinct from host, drawn into one of Groups B–D slot 1) + next highest FIFA-ranked automatic qualifiers to complete 4 teams.
  - **Pots 2, 3, 4 (4 teams each):** Remaining 12 teams sorted by `fifaRank` ascending (chunked into 3 pots of 4, shuffled into Groups A–D; non-Pot-1 slots randomized via `randomizeNonPot1Slots`).
- Persist `season.tournamentDraws['competition:fifa-arab-cup'] = { hosts, pots, groups }` and `season.tournamentHosts['competition:fifa-arab-cup'] = hosts`.
- Generate `standings` (4 groups A–D) and `group_stage` fixtures (Round 1 at Week 18 Thu; Round 2 at Week 18 Sun; Round 3 at Week 19 Thu), all neutral venue in the host nation (`pickFixtureVenue`), and set `season.continentalStages['competition:fifa-arab-cup'] = 'group_stage'`.

#### Honors & Cycle Recording
- When `final` completes (Week 22):
  - Record `winner`, `runner_up`, and `third_place` honors on `nt.honors` with `year: season.year` (e.g., **2025** for the 2025–26 edition, matching FIFA Arab Cup 2025 / 2029 / 2033).
  - Record `completedTournaments['competition:fifa-arab-cup:<season.year>'] = winnerId` so the next 4-year edition automatically knows the defending champion.
  - Same `year: season.year` convention applies to mid-season AFF/WAFF/SAFF/EAFF/CAFA editions (`2025`, `2027`, `2029`, ...), while summer tournaments keep `year: season.year + 1` (`2026`, `2028`, ...).

### 5.5 Alternate Squads ("Đội hình phụ") for Mid-Season Regional Cups

Extend `buildRegionalAlternateSquadsForSeason(state, season, onDate?)`:
- Previously only built alternate squads for nations overlapping with `competition:fifa-world-cup`.
- Now, whenever **any** `international_regional` competition has active participants in `season.competitionClubs` (which includes FIFA Arab Cup + AFF/WAFF/SAFF/EAFF/CAFA in mid-season):
  - Build a disjoint alternate squad (`STANDARD_NT_SQUAD = 23` players) stored in `season.regionalAlternateSquads[teamId]` for **every** participating team (excluding primary `nt.squadPlayerIds` and players already claimed by other national teams / alternate squads).
  - Use the same soft/hard exclusion fallback as today: try excluding own U-20 squad first; if `< 18` players or no GK, allow calling up own U-20 players while keeping `nt.squadPlayerIds` excluded; and in `simulateInternationalFixture` emergency backfill, only relax primary-squad exclusion as an absolute last resort if a tiny nation still has `< 11` fit players or no fit GK (so matches never crash even for small/sparse nations like Djibouti or Somalia!).
- **Match simulation (`src/sim/season/advance.ts`):**
  - In `simulateInternationalFixture`: for any `isRegionalComp` match, prefer `fixtureSeason?.regionalAlternateSquads?.[nt.id]` (not just when overlapping World Cup).
  - For `resolveNtStaff`: when `isRegionalComp` is using an alternate squad and `assistant` exists and is not retired, have the assistant lead the match (`[{ ...assistant, role: 'head_coach' }]`), falling back to `headCoach` if no assistant is available.
  - Because Weeks 17–24 are **not** in `INTERNATIONAL_BREAK_WEEKS`, `filterCalledUp` does not strip club squads during regular-season club fixtures.
  - In `advanceWeek`:
    - Before simulating Week 17 (FIFA Arab Cup play-offs) and Week 18 (AFF/WAFF/SAFF/EAFF/CAFA, plus Arab Cup if ≤16 teams): call `initializeMidseasonTournaments(state, season, week, rng)` for specs whose `startWeek === week`. Only bootstrap empty primary squads if uninitialized; never overwrite existing `nt.squadPlayerIds` mid-season.
    - **Important guard in `advance.ts` lines 504–541:** Guard `startsNewIntlWindow` so it only refreshes `nt.squadPlayerIds` for **Nations League** (`comp?.type === 'international_nations_league'`), NOT mid-season regional cups, so `nt.squadPlayerIds` stays locked and disjoint from `season.regionalAlternateSquads` throughout the entire regional tournament.
    - After simulating fixtures in `advanceWeek`, call `advanceMidseasonTournamentStages(state, season, week, rng)` whenever any mid-season tournament is active (not `'complete'`).
- **Coach review (`src/sim/international/coachReview.ts`) *(builder call)*:**
  - When a team participates in an `international_regional` competition using an alternate squad led by an active assistant coach (`(season.regionalAlternateSquads?.[teamId]?.length ?? 0) > 0` and an active assistant exists), exclude that regional competition from **both** post-tournament head-coach review **and** `tournamentParticipants` for that team. This prevents unfair head-coach sackings for an assistant-led B-team cup **and** prevents those ~50 nations from becoming immune to the routine 20% non-participant head-coach review in seasons without a major summer tournament. Teams where the head coach personally led (e.g., no assistant) still go through normal post-tournament review.

### 5.6 UI & Display Updates

- **`src/sim/international/participants.ts`:** Check both `getMidseasonTournamentsForYear(season.year)` and `getSummerTournamentsForYear(season.year + 1)` when resolving `spec` for `getTournamentTeamIds`, and support `hasPreliminaryPlayoff` preview (showing host + automatic + play-off pool before draw, or 16 finalists once drawn).
- **`src/features/competitions/CompetitionPage.tsx`:** Look up `spec` from both `getMidseasonTournamentsForYear(season.year)` and `getSummerTournamentsForYear(season.year + 1)` so Teams tab & Host badges work for mid-season tournaments (including FIFA Arab Cup).
- **`src/features/competitions/TournamentDrawPanel.tsx`:** Check `getMidseasonTournamentsForYear(season.year)` in addition to `getSummerTournamentsForYear(season.year + 1)` so FIFA Arab Cup shows an accurate message before the draw ("Draw takes place after the late-November qualifying play-offs." in tournament seasons, and "No FIFA Arab Cup is scheduled for the YYYY–YY season..." in off-cycle seasons).
- **`src/features/competitions/KnockoutBracket.tsx`:** Already includes `{ stage: 'preliminary', label: 'Preliminary round' }` alongside `quarter_final`, `semi_final`, `third_place`, `final` — verify rendering with 7 preliminary ties + 4 QF + 2 SF + 3rd place + Final!
- **`src/features/nationalTeams/NationalTeamPage.tsx`:** Already displays the `Regional Squad` tab whenever `regionalAlternateSquads[nt.id]` is populated and `competitionClubs` includes `nt.id` — verify it displays `Arab Cup` badge cleanly.

---

## 6. What's Left to the Builder

- Exact SVG artwork details for `public/assets/competitions/fifa-arab-cup.svg` (clean, crisp gold/emerald trophy/emblem matching existing competition icons).
- Helper decomposition inside `src/sim/international/tournaments.ts` (keeping functions clean, focused, and readable).
- Updating existing test suites (`competitions.test.ts`, `tournaments.test.ts`, `participants.test.ts`, `integration.test.ts`, `TournamentDrawPanel.test.tsx`, `simulationGolden.test.ts`) and adding comprehensive new TDD tests covering:
  - FIFA Arab Cup 4-year cycle (`2025`, `2029`, `2033`) and WAFF exclusion in Arab Cup seasons (`2025` no WAFF, `2027` has WAFF).
  - 23-team → 9 automatic + 14 play-off (7 ties) → 16-team 4×4 group stage → QF → SF → 3rd place & Final full lifecycle.
  - Defending champion automatic qualification (Algeria in 2025, previous in-game winner in 2029).
  - Host rotation & eligibility (good FIFA rank + football development score; never consecutive repeat; never undeveloped nation).
  - Disjoint alternate squads for FIFA Arab Cup and mid-season regional cups, plus fallback for small nations.
  - Mid-season scheduling of AFF, WAFF, SAFF, EAFF, CAFA in Weeks 17–23 without colliding with FIFA breaks, Nations League, or summer tournaments.
  - Save backward compatibility (`registerInternationalCompetitions` + `parseGameStateFast`).
