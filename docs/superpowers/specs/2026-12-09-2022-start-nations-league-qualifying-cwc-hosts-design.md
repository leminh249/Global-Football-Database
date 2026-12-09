# 2022/23 World Start, Nations League Continental Qualification, Inaugural U-20 Qualifiers, Random 1–4 Club World Cup Hosts & Periodic Season Filter

**Date:** 2026-12-09  
**Status:** Draft (pending user approval)  
**Target branch:** `master`

---

## 1. Intent & Why

New worlds in Global Football Database currently open in **2025/26** (`INITIAL_SEASON_YEAR = 2025`). That starting point creates several artificial compromises across international and global club football:

1. **Compressed 2025/26 WCQ workaround:** Starting one year before the 2026 FIFA World Cup forced a special 1-season compressed WCQ mode (`targetWorldCupYear <= 2026`), whereas starting in **2022/23** lets World Cup 2026 run the full 3-season 2022 Wikipedia WCQ format (`2023/24` → `2024/25` → `2025/26`).
2. **Mixed qualification responsibility:** World Cup Qualifiers (`wcq-*`) currently double-duty as qualification for all 6 senior continental championships (`UEFA Euro`, `AFC Asian Cup`, `CAF AFCON`, `CONCACAF Gold Cup`, `CONMEBOL Copa América`, `OFC Nations Cup`). Starting in `2022/23`—when WCQ 2026 has not started yet but **Nations League** runs across all 6 confederations—makes it natural and cleaner to dedicate **Nations League** as the permanent qualification pathway for all 6 senior continental cups and keep **WCQ** purely for the FIFA World Cup.
3. **Missing inaugural U-20 qualifiers in 2022/23:** `u20Qualifiers.ts` currently only runs on odd seasons (`2023/24`, `2025/26`, …) for even-summer continental U-20 tournaments. Starting in `2022/23` leaves **FIFA U-20 World Cup 2023** without on-pitch qualification (falling back deterministically to FIFA rank).
4. **Hardcoded / unrealistic FIFA Club World Cup hosting:** `clubWorldCup.ts` hardcodes `country:usa` as the 2025 host, picks `2029+` hosts alphabetically from all 211 countries (e.g., Anguilla, Albania), supports only 1 host club, and plays all 63 matches in a single club stadium. It should instead randomly select **1–4 strong host nations** using the criteria-driven hosting engine (`hosting.ts`) and multi-stadium venue pool (`venues.ts`), represented by strong domestic clubs from those host nations.
5. **Noisy season filters on periodic competitions:** `CompetitionPage.tsx` currently passes all `game.seasons` to `<SeasonSelector>` even for biennial and quadrennial competitions (World Cup, Euro, Asian Cup, AFCON, Gold Cup, Copa América, OFC Cup, Nations League, Club World Cup, U-20 World Cup, U-20 Continental/Qualifiers, Regional Cups, WCQ), polluting the dropdown with off-year seasons where no edition took place.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Start new worlds in `2022/23` (`INITIAL_SEASON_YEAR = 2022`, `season:2022-23`, `summerYear = 2023`):**
   - Update all creation-year anchors (`world.ts`, `referees.ts`, `worldTemplate.ts`, `lineup.ts`, `coefficients.ts`, `schema.ts`, UI defaults/copy).
   - Run all scheduled competitions accurately from `2022/23` onward while preserving every Wikipedia format:
     - **Club continental cups** (all 6 confederations: C1/C2/C3, Super Cups, Youth Leagues): annual from `2022/23`.
     - **Senior Nations League** (all 6 confederations): biennial in even seasons (`2022/23`, `2024/25`, `2026/27`, …).
     - **Senior Continental Cups**: Summer `2023` (`AFC Asian Cup`, `CAF AFCON`, `CONCACAF Gold Cup`), Summer `2024` (`UEFA Euro`, `CONMEBOL Copa América`, `OFC Nations Cup`), Summer `2025` (`CAF AFCON`, `CONCACAF Gold Cup`), etc.
     - **Senior World Cup & WCQ**: full 3-season 2022-format WCQ (`2023/24–2025/26`) → **FIFA World Cup 2026** (32 teams), then `2027/28–2029/30` → 2030, etc.
     - **Mid-season Regional Cups**: odd seasons (`2023/24` WAFF + AFF/SAFF/EAFF/CAFA; `2025/26` FIFA Arab Cup + AFF/SAFF/EAFF/CAFA).
     - **FIFA Club World Cup**: quadrennial 32-team format from Summer `2025` (`2024/25`, `2028/29`, …).
     - **U-20**: inaugural `2022/23` U-20 qualifiers → **FIFA U-20 World Cup 2023** (48 teams); from `2023/24` onward standard `u20q-*` → even-summer U-20 Continental Championships (`2024`, `2026`, …) → odd-summer FIFA U-20 World Cup (`2025`, `2027`, …).
2. **Nations League as the permanent qualification pathway for all 6 senior continental championships:**
   - Keep Nations League's exact Wikipedia format (Leagues A–D, double round-robin groups, League A QF/Finals, promotion/relegation play-offs).
   - Lock continental cup qualifiers directly from each Nations League edition's completed group stage (Week 14 in non-WCQ years; Week 20 in WCQ-overlapping years—always before Week 25 summer draws), with promotion priority so promoted lower-tier group winners earn qualification ahead of relegated upper-tier last-placed teams.
   - Decouple **WCQ** from continental cup qualification so WCQ is purely World Cup qualification (preserving its exact 2022 Wikipedia round/group formats).
   - Update `CompetitionPage.tsx` and `QualificationPathwayPanel.tsx` so Continental Cups link to Nations League as their qualifier, Nations League shows Continental Qualification pathway/badges, and WCQ displays pure World Cup qualification.
3. **Inaugural `2022/23` U-20 qualification campaign:**
   - Reuse the 6 `u20q-*` competitions in an odd-summer inaugural season (`2022/23`) to qualify teams directly for the 48-team **FIFA U-20 World Cup 2023** using exact `U20_WORLD_CUP_SLOTS` (`UEFA 11, CAF 10, AFC 9, CONCACAF 8, CONMEBOL 7, OFC 3`), with U-20 WC hosts auto-qualified.
4. **Realistic random 1–4 hosts & strong club representatives for FIFA Club World Cup:**
   - Remove hardcoded `country:usa` (2025) and alphabetical `hostCountries[i]` (`2029+`).
   - Use `hosting.ts` (`selectQualifiedTournamentHosts`) with World Cup-grade stadium & football-development requirements (`allowedHostCounts: [1, 2, 3, 4]`, geographic clustering + cross-confederation corridors, no back-to-back repeat hosts) so only strong football nations host.
   - Select 1 strong domestic club representative per host nation (current Tier-1 domestic league champion, or highest-reputation Tier-1 club fallback), balancing the 32-club total cleanly across 1–4 co-hosts via base-host + co-host confederation slot deduction.
   - Allocate fixtures across a multi-stadium host venue pool (`venues.ts`) with stage-aware marquee venues for Opening Match, Semi-Finals, and Final.
5. **Filter `CompetitionPage` season selector for periodic competitions:**
   - Only list seasons where the competition actually occurred or is scheduled (no empty off-year seasons in the dropdown for biennial/quadrennial competitions).
   - When opening a periodic competition during an off-year after at least one edition has occurred, default to the most recent season that actually had an edition.
6. **Commit verified implementation cleanly onto `master`.**

### Non-Goals
- Do **not** change the senior FIFA World Cup from 32 teams to 48 teams, or alter the 2022 WCQ round/group structures.
- Do **not** add an annual 7-team Club World Cup for 2022/2023; keep the 32-team quadrennial Wikipedia format starting in 2025 (`2024/25` offseason).
- Do **not** add extra continental play-off knockout stages inside Nations League (Approach B was rejected due to Week 25 WCQ collision).
- Do **not** change `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]` or `OFFSEASON_WEEKS = 8`.
- Do **not** break existing pre-update `2025/26` saved careers.

### Anti-Goals
- Never allow weak or stadium-poor countries (e.g., Anguilla, Aruba) or weak lower-tier clubs to host or represent the host in the FIFA Club World Cup.
- Never produce fewer or more than 32 clubs in FIFA Club World Cup (for any 1–4 host count) or violate group draw confederation/country rules.
- Never leak stale previous-edition `continentalQualifiers` into an upcoming tournament preview before the feeding Nations League finishes.
- Never break legacy `2025/26` saved careers when parsing via `gameStateSchema` or continuing a legacy compressed 2025/26 WCQ cycle.
- Never leave off-year empty seasons selectable in the season dropdown of biennial/quadrennial competitions.

---

## 3. Constraints

- **Calendar invariants:**
  - Regular season: 34 weeks (`SEASON_WEEKS = 34`); FIFA break weeks `[4, 8, 14, 25]` (2 matchdays each).
  - Nations League group stage: Weeks `[4, 8, 14]` in `year % 4 === 2` (`2022/23`, `2026/27`, …) and Weeks `[6, 12, 20]` in `year % 4 === 0` (`2024/25`, `2028/29`, …). Group stage always finishes at Week 14 or Week 20—strictly before Week 25 (`revealSummerTournamentDraws`).
  - Offseason: 8 weeks (`OFFSEASON_WEEKS = 8`), hosting summer international tournaments and FIFA Club World Cup.
- **Determinism:** All draws, host elections, and venue assignments must use `createRng(...)` with deterministic seeds—zero `Math.random()`.
- **Save backward compatibility:** Any new fields on `InternationalCycleState` or `Season` must be optional in both TypeScript (`src/domain/types.ts`) and Zod (`src/domain/schema.ts`). Legacy saves whose `seasons[0].year === 2025` must still load and simulate cleanly (preserving compressed 2025/26 WCQ detection via `isCompressedCycle(state, targetWcYear)`).
- **Synthetic test-world resilience:** Minimal test fixtures (few clubs, no `nationalTeams`, or synthetic stadiums) must degrade gracefully without throwing.
- **Golden snapshot:** Changing `INITIAL_SEASON_YEAR` from `2025` to `2022` and running Nations League + inaugural U-20 qualifiers in Season 1 will intentionally change `src/test/simulationGolden.test.ts`; the golden snapshot must be re-verified and updated after all unit/integration tests pass.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **A. Direct Nations League Group-Stage Qualification Ranking (with Promotion Priority)** *(Selected)* | Keep Nations League's exact Wikipedia format. Once group stage finishes (W14 or W20, before W25 draw), lock continental cup qualifiers from post-pro/rel Nations League ranking (hosts auto-qualified + League A non-relegated + promoted League B winners, then remaining tiers). Decouple WCQ to pure World Cup qualifying. | Minimal code, zero schedule collision with WCQ in W25, no extra competition IDs, 100% locked before W25 draw, gives League A & League B (and promoted League C winners in 24-team cups) concrete qualification stakes. |
| **B. Nations League + Dedicated Continental Qualifying Play-offs (W23–W25)** | Reserve the last 3–4 continental berths per confederation for single-leg play-offs among lower-tier group winners in Weeks 23–25. | Gives League C/D teams an immediate knockout play-off in the same season, but collides with WCQ FIFA break W25 in `2024/25, 2028/29…`, delays W25 summer draws, and complicates Nations League's knockout state machine. |

**Decision:** User selected **Approach A**, with two explicit additions incorporated below:
1. FIFA Club World Cup randomly elects **1–4 strong host nations** (same realistic criteria approach as National Teams, never hardcoded or weak) represented by strong domestic clubs from those host nations.
2. Biennial and quadrennial competitions filter their season selector to **only seasons that actually have an edition** (excluding off-years).

---

## 5. Decided Design

### 5.1 World Creation Starting at `2022/23`
- **`src/sim/generation/world.ts`**: Change `INITIAL_SEASON_YEAR` from `2025` to `2022` (`season:2022-23`).
  - Squads, youth squads, pre-career history, staff, and domestic/continental/cup/supercup/youth fixtures automatically anchor on `2022`.
  - `ensureInternationalState(game)` runs at creation for `season.year = 2022`:
    - `nextWorldCupYearForSeason(2022)` returns `2026` (`firstQualifyingYear = 2023`, `seasonIndex = -1`), so WCQ 2026 stays idle in `2022/23` and begins its **full 3-season cycle** in `2023/24`.
    - `initializeNationsLeagueForSeason` runs all 6 Confederation Nations Leagues (`2022/23`) on `NON_WCQ_GROUP_SLOTS` (`W4, W8, W14`).
    - `initializeU20QualifiersForSeason` runs the inaugural `2022/23` U-20 qualifiers for **FIFA U-20 World Cup 2023** (see §5.3).
    - `ensureSummerTournamentHosts` elects hosts for Summer `2023` (`AFC Asian Cup`, `CAF AFCON`, `CONCACAF Gold Cup`, `FIFA U-20 World Cup`).
- **Year-anchor updates across codebase:**
  - `src/sim/generation/referees.ts`: `REFEREE_ANCHOR_YEAR = 2022`.
  - `src/sim/worldTemplate.ts`: `INITIAL_FOUNDED_YEAR = 2022`.
  - `src/sim/match/lineup.ts`: derive captain age dynamically from the fixture/season year (or anchor fallback `2022`) instead of hardcoded `2025`.
  - `src/sim/schedule/coefficients.ts` & `src/features/competitions/ConfederationRankingsTable.tsx`: fallback year `2022`.
  - `src/domain/schema.ts`: relax `targetWorldCupYear` minimum from `2026` to `2022`.
  - `src/features/data/DataPage.tsx`: display initial season `2022/23` (or derive dynamically from `game.seasons[0]`).
  - `src/features/competitions/CompetitionPage.tsx`: update Nations League empty-state copy (`2022–23, 2024–25, …`).
- **Dynamic compressed-WCQ detection (`src/sim/international/qualifiers.ts` & `QualificationPathwayPanel.tsx`):**
  - Replace hardcoded `targetYear <= 2026` with helper `isCompressedWcqCycle(state: GameState, targetWorldCupYear: number): boolean`:
    - Returns `(state.seasons[0]?.year ?? 2022) > targetWorldCupYear - 3`.
    - For new `2022/23` worlds: `2022 > 2023` is `false` → **WC 2026 runs the full 3-season 2022 Wikipedia WCQ format** (`2023/24`, `2024/25`, `2025/26`)!
    - For legacy `2025/26` saves: `2025 > 2023` is `true` → legacy compressed `2025/26` WCQ continues seamlessly.

### 5.2 Nations League as Continental Cup Qualifier (Decoupled from WCQ)
- **Feeding Nations League season mapping (`getFeedingNationsLeagueYear(summerYear: number): number`):**
  - Every senior continental cup runs in either an odd summer (`summerYear = 2023, 2025, 2027…`: AFC Asian Cup, CAF AFCON, CONCACAF Gold Cup) or an even summer (`summerYear = 2024, 2028…`: UEFA Euro, CONMEBOL Copa América, OFC Nations Cup).
  - The feeding Nations League season year is:
    - If `summerYear % 2 === 1`: `summerYear - 1` (same season: `2022/23` → Summer `2023`; `2024/25` → Summer `2025`).
    - If `summerYear % 2 === 0`: `summerYear - 2` (preceding even season: `2022/23` → Summer `2024`; `2026/27` → Summer `2028`).
- **Qualification ranking rule (`computeNationsLeagueContinentalQualifiers` in `src/sim/international/nationsLeague.ts`):**
  - Triggered inside `advanceNationsLeagueStages` immediately when `currentStage === 'group_stage'` finishes (Week 14 or Week 20—strictly before Week 25 summer draws).
  - Using the completed tier group tables (`tierGroups`) and the direct promotion/relegation results from `computePromotionRelegationAndPlayoffs`:
    1. Partition each tier's teams into:
       - **Retained / top finishers** (non-direct-relegated teams of tier `T`, ordered by group position tier & cross-group standings using `rankTeamsByGroupTier`),
       - **Direct-promoted winners** from tier `T + 1` (ordered by cross-group standings),
       - **Direct-relegated** last-placed teams of tier `T` (ordered by cross-group standings).
    2. Build the overall qualification order top-down across tiers:
       - **Tier A retained** → **League B direct-promoted winners** → **Tier A direct-relegated** → **Tier B retained (non-winner, non-relegated)** → **League C direct-promoted winners** → **Tier B direct-relegated** → **Tier C retained** → **League D direct-promoted winners** → **Tier C direct-relegated** → **Tier D remaining**.
       - Verification across all 6 confederations:
         - **UEFA (Euro 24 / 55 teams):** 12 League A retained + 4 League B winners + 4 League A relegated + 4 League B runners-up = **24** (hosts outside top 24 auto-qualify and displace from the bottom of the 24).
         - **AFC (Asian Cup 24 / 46 teams):** 12 League A retained + 4 League B winners + 4 League A relegated + 4 League B runners-up = **24**.
         - **CAF (AFCON 24 / 54 teams):** 12 League A retained + 4 League B winners + 4 League A relegated + 4 League B runners-up = **24**.
         - **CONCACAF (Gold Cup 16 / 35 teams):** 13 League A retained + **3 League B group winners** = **16** (League A direct-relegated teams miss Gold Cup; promoted League B winners qualify!).
         - **OFC (OFC Cup 8 / 11 teams):** 7 League A retained + **1 League B group winner** = **8** (worst League A team misses OFC Cup; League B winner qualifies!).
         - **CONMEBOL (Copa América 10 / 10 teams):** All 10 qualify, seeded by Nations League ranking.
  - Persist the ordered list in `state.internationalCycle`:
    - Add optional `continentalQualifiersByEdition?: Record<string, NationalTeamId[]>` keyed by `${conf}:${season.year}` (e.g. `AFC:2022`, `UEFA:2022`, `CAF:2024`) in `types.ts` & `schema.ts`, AND also keep updating `cycle.continentalQualifiers[conf]` for backward compatibility.
    - Preserve `continentalQualifiersByEdition` across WCQ cycle rollovers inside `ensureCycleState`.
- **Reading continental qualifiers (`tournaments.ts` & `participants.ts`):**
  - For a continental cup in `summerYear`, look up `feedingYear = getFeedingNationsLeagueYear(summerYear)`:
    - First check `cycle.continentalQualifiersByEdition?.[\`${conf}:${feedingYear}\`]`.
    - Fall back to `cycle.continentalQualifiers?.[conf]` only for legacy saves where `continentalQualifiersByEdition` has no entry AND no active Nations League of `feedingYear` is still in progress.
    - In `participants.ts` (`getTournamentTeamIds`), during an active feeding Nations League season before its group stage completes, show only confirmed hosts (never stale 2-year-old qualifiers!). Once locked at W14/W20, show hosts + top remaining qualified teams up to `spec.targetTeams`.
  - Note on **tournament hosts** (`tournaments.ts`): `pickTournamentHosts` for continental cups should select from all active senior teams of `spec.confederation` (via `hosting.ts`), NOT only from already-qualified teams—so a qualified host nation is elected cleanly at season start (`ensureSummerTournamentHosts`) before Nations League finishes, and automatically takes a host berth in the finals!
- **Decoupling WCQ (`qualifiers.ts`):**
  - Stop writing `cycle.continentalQualifiers[conf]` from `advanceWorldCupQualifiers` (WCQ only manages World Cup qualification).
  - Keep WCQ's exact 2022 Wikipedia group formats and team counts intact across all 6 confederations.
  - Update `getQualifierDetailedStatuses`: `continentalQualified` and `continentalLabel` return `false / null` on WCQ tables (WCQ badges focus purely on Host / Qualified / Round 2 / Play-off).
  - Add a Nations League continental qualification badge/indicator in `CompetitionPage.tsx` (e.g., showing continental cup qualification status once Nations League group stage completes) and add Nations League to `hasQualificationPathway` in `QualificationPathwayPanel.tsx`.
  - Update Continental Cup pathway cards in `QualificationPathwayPanel.tsx` to point to the confederation's **Nations League** (`Step 1 · Qualifier: <Conf> Nations League`) instead of WCQ, and remove the Continental Qualification card from the WCQ pathway page.

### 5.3 Inaugural `2022/23` U-20 Qualifiers (Direct to FIFA U-20 World Cup 2023)
- **Trigger condition (`src/sim/international/u20Qualifiers.ts`):**
  - Standard cycle (`summerYear % 2 === 0`, e.g., `2023/24`, `2025/26`, …): unchanged (`u20q-*` qualifies teams for even-summer continental U-20 finals, storing into `cycle.u20ContinentalQualifiers[\`${conf}:${summerYear}\`]`).
  - **Inaugural odd-summer mode** (`isInauguralU20WcQualifierSeason(state, season)`): active when `summerYear % 2 === 1` AND `season.year === (state.seasons[0]?.year ?? season.year)` (i.e., `2022/23`, where no prior even-summer U-20 continental tournaments occurred before Summer `2023` FIFA U-20 World Cup).
- **Mechanics in inaugural `2022/23` mode:**
  - Ensure **FIFA U-20 World Cup 2023** host(s) are elected first (via `ensureSummerTournamentHosts` / `getTournamentHostIds` for `competition:fifa-u20-world-cup`).
  - For each confederation `conf`, the target berth count is `U20_WORLD_CUP_SLOTS[conf]` (`UEFA 11, CAF 10, AFC 9, CONCACAF 8, CONMEBOL 7, OFC 3`).
  - Any FIFA U-20 World Cup 2023 host belonging to `conf` qualifies automatically and skips `u20q-*`; remaining non-host active U-20 teams of `conf` contest `slotsNeeded = Math.max(0, U20_WORLD_CUP_SLOTS[conf] - confHosts.length)` berths.
  - All 6 confederations (including OFC, since `11` non-host/active teams compete for `3` WC slots rather than `8` finals slots) use seeded pot groups (`groupCount`: UEFA 10, CAF 10, AFC 9, CONCACAF 7, CONMEBOL 2, OFC 2; single round-robin ≤ 5 matchdays across FIFA breaks `W4, W8, W14 MD1`—finishing strictly before Week 25 draw!).
  - When all fixtures of `qCompId` complete (`advanceU20Qualifiers`), rank non-host teams via `rankTeamsByGroupTier` and lock `cycle.u20Qualifiers[\`${conf}:${summerYear}\`] = [...confHosts, ...rankedNonHosts.slice(0, slotsNeeded)]` (exact quota `U20_WORLD_CUP_SLOTS[conf]`), marking `season.continentalStages[qCompId] = 'complete'`.
  - `getU20QualifierTargetSlots`, `participants.ts`, `CompetitionPage.tsx`, and `QualificationPathwayPanel.tsx` recognize inaugural mode (`target = U20_WORLD_CUP_SLOTS[conf]`, destination = `FIFA U-20 World Cup`).
  - Note on `ensureInternationalState` call order in `src/sim/international/index.ts`: call `ensureSummerTournamentHosts(state, season)` **before** `initializeU20QualifiersForSeason` so U-20 World Cup 2023 hosts are already chosen before inaugural U-20 qualifier groups are drawn!

### 5.4 FIFA Club World Cup — Random 1–4 Strong Hosts, Strong Club Representatives & Multi-Stadium Venues
- **Cadence & format preserved:** Runs every 4 years from Summer **2025** (`2024/25`, `2028/29`, `2032/33`, …); 32 clubs in 8 groups of 4 → R16 → QF → SF → Final (no 3rd-place match; single-leg knockout).
- **Hosting criteria (`src/sim/international/hosting.ts`):**
  - Add `'competition:fifa-club-world-cup'` to `HOSTING_REQUIREMENTS`:
    - `venuePoolMin: 8`, `venuePoolMax: 12`
    - `capacityTiers: [{ minCapacity: 65_000, minCount: 1 }, { minCapacity: 20_000, minCount: 8 }]`
    - `marqueeMinCapacity: 65_000`, `semiFinalMinCapacity: 50_000`
    - `minStadiumsPerCoHost: 2`, `baseMatchMinCapacity: 20_000`
    - `minDevScoreSolo: 44`, `minDevScoreCoHost: 26` *(strictly strong football nations with major club/national stadium infrastructure)*
    - `allowedHostCounts: [1, 2, 3, 4]`, `allowCrossConfederation: true`
- **Host nation election (`src/sim/schedule/clubWorldCup.ts`):**
  - Never hardcode `'country:usa'` for 2025 and never iterate alphabetically.
  - Build candidate pool of active non-sanctioned countries that possess a Tier-1 domestic league with eligible clubs (requiring top club reputation floor ≥ 65 in full worlds so weak nations are excluded).
  - Collect `previousHostCountryIds` from the previous Club World Cup edition (`season.tournamentHosts[CLUB_WORLD_CUP]` mapped to their `countryId`) so consecutive editions do not repeat the same host(s).
  - Elect **1–4 geographically coherent host nations** via `selectQualifiedTournamentHosts` (using lightweight virtual `NationalTeam` adapters when `state.nationalTeams` is absent in unit tests, or real senior `NationalTeam` entries when present; falling back cleanly to highest-reputation club countries in minimal synthetic test worlds).
- **Strong host club selection & 32-club slot balancing:**
  - For each elected host country `hostCountryId`, select **1 strong host club**:
    1. The current season's **Tier-1 domestic league champion** (1st in `season.standings[topLeagueId]`), provided it is active and non-sanctioned.
    2. Fallback (if domestic standings are empty in a synthetic test): the **highest-reputation** Tier-1 club in `hostCountryId`.
  - Enforce exact 32-club total with balanced co-host slot deduction (mirroring `getConfederationDirectSlots` in `qualifiers.ts`):
    - Base confederation quotas: `UEFA 12, CONMEBOL 6, AFC 4, CAF 4, CONCACAF 4, OFC 1` (sum = `31`), plus `1` reserved base host berth = `32`.
    - `hostClubs[0]` uses the reserved base host berth (0 deduction).
    - Each additional co-host (`hostClubs[1..n-1]`) deducts `1` from its own confederation's quota (if a confederation would go below `0`, deduct overflow from `['UEFA', 'CONMEBOL', 'AFC', 'CAF', 'CONCACAF']`).
    - When selecting remaining clubs per confederation (from 4-year C1 champions first, then 4-year C1 points + reputation, respecting the max-2-per-country cap unless both are C1 champions):
      - Exclude already-selected `hostClubs` from the remaining pool, and count each host club toward its country's 2-club cap (unless additional clubs from that country are C1 champions).
      - Result: `hostClubs.length + sum(adjustedQuotas) === 32` for every host count `1..4`!
- **Group draw & multi-stadium venues:**
  - Place `hostClubs` (`1..4`) into **Pot 1** (alongside the highest-reputation non-host clubs to complete the 8 Pot 1 seeds) and assign each host club to a distinct group (`A`, `B`, `C`, `D`…), then draw remaining Pot 1 and Pots 2–4 respecting max 1 club per country, max 2 UEFA per group, and max 1 non-UEFA confederation per group (mathematically guaranteed feasible because every confederation total is ≤ `base + 1` and ≤ 8 groups except UEFA ≤ 13 ≤ 16).
  - Build a multi-stadium venue pool across all elected host countries using `selectTournamentVenuePool` (`venues.ts`) and assign per-fixture `venueHostId`, `venueStadium`, `venueCity` via `pickFixtureVenue` (Opening Match & Final in marquee ≥ 65k stadium, Semi-Finals in ≥ 50k stadiums, group/R16/QF distributed across the host pool).
  - Store all `1..4` host club IDs in `season.tournamentHosts[CLUB_WORLD_CUP]` and `season.tournamentDraws[CLUB_WORLD_CUP].hosts`.
  - Update `CompetitionPage.tsx` subtitle for Club World Cup if needed (keeping `Every 4 years from 2025 (2025, 2029, 2033…)` accurate) and verify `TournamentDrawPanel.tsx` renders 1–4 host clubs cleanly (it already maps `draw.hosts` in a 1–4 column grid!).

### 5.5 Periodic Competition Season Filter (`CompetitionPage.tsx`)
- Add a focused, well-tested helper `getCompetitionSeasons(game: GameState, competition: Competition): Season[]` (e.g. in `src/features/competitions/competitionSeasons.ts`):
  - **Annual competitions** (`league`, `cup`, `domestic_cup`, `continental`, `domestic_super_cup`, `continental_super_cup`, `youth`, `international_friendly`, `u20-international-friendlies`):
    - Return all `game.seasons` (for custom leagues with `createdSeasonId`, only seasons from creation onward if applicable, or existing behavior).
  - **Periodic / non-annual competitions** (`club_world_cup`, `international_tournament`, `international_nations_league`, `international_qualifier`, `international_regional`, and non-friendly `international_u20`):
    - A season `s` is included **if and only if** the competition actually exists in `s`, defined by:
      1. **Has recorded data in `s`**: fixtures (`s.fixtures.some(f => f.competitionId === id)`), OR non-empty `s.standings[id]`, OR non-empty `s.competitionClubs[id]`, OR `s.tournamentDraws?.[id]`, OR non-empty `s.tournamentHosts?.[id]`, OR
      2. **Is scheduled for `s`** according to its cadence:
         - `club_world_cup`: `s.year + 1 >= 2025 && (s.year + 1 - 2025) % 4 === 0`
         - `international_nations_league`: `isNationsLeagueSeason(s.year)`
         - `international_regional`: `getMidseasonTournamentsForYear(s.year).some(spec => spec.competitionId === id)`
         - `international_tournament` / summer `international_u20` finals: `getSummerTournamentsForYear(s.year + 1).some(spec => spec.competitionId === id)`
         - `u20_qualifier`: `(s.year + 1) % 2 === 0 || isInauguralU20WcQualifierSeason(game, s)`
         - `international_qualifier` (`wcq-*` and `wcq-intercontinental-playoff`):
           - `wcq-*`: `s.year >= nextWorldCupYear - 3 && s.year <= nextWorldCupYear - 1` (i.e., the 3 qualifying seasons of a WC cycle; excludes post-WC off-years like `2022/23`, `2026/27`, `2030/31`!).
           - `wcq-intercontinental-playoff`: `(s.year + 1) % 4 === 2` (World Cup season only, e.g., `2025/26`, `2029/30`).
- **Selection & rendering behavior in `CompetitionPage.tsx`:**
  - `availableSeasons = getCompetitionSeasons(game, competition)` (sorted newest-first).
  - If `availableSeasons.length > 0`:
    - Pass `availableSeasons` to `<SeasonSelector />` (never showing off-year seasons!).
    - Resolve active `season` as: requested `?season=` (if valid in `availableSeasons`, or if explicitly requested in `game.seasons` for deep links), otherwise `current` if `current` is in `availableSeasons`, otherwise **`availableSeasons[0]`** (the most recent season where the competition actually occurred!).
  - If `availableSeasons.length === 0` (e.g., opening FIFA World Cup or FIFA Club World Cup in `2022/23` before its first edition has arrived):
    - Omit `<SeasonSelector />` (so no bogus `2022/23` season appears in the filter) and keep `season = current` so the empty/upcoming state & Pathway/Draw tabs render cleanly.

---

## 6. Left to the Builder

- Exact helper module names/exports and internal function signatures (keeping diffs minimal per `ponytail`).
- Exact badge wording/colors on Nations League standings for Continental Cup qualification (matching existing `Badge` tones in `CompetitionPage.tsx`).
- Updating unit tests, integration tests, and regenerating `src/test/simulationGolden.test.ts` snapshot after verifying simulation correctness.
- Verifying build (`npm run build`), typecheck (`npx tsc --noEmit`), and full test suite (`npm test`) before committing to `master`.
