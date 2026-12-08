# 2022-Format World Cup Qualification Across All 6 Confederations (32-Team FIFA World Cup)

**Date:** 2026-12-08
**Status:** Approved
**Scope:** Senior Men's FIFA World Cup Qualification only (32-team World Cup; U-20 World Cup and club competitions unchanged).

---

## 1. Intent & Why

The senior FIFA World Cup in Global Football Database uses the 32-team format and 2022 slot allocation (`UEFA 13`, `CAF 5`, `AFC 4.5`, `CONMEBOL 4.5`, `CONCACAF 3.5`, `OFC 0.5`, plus 1 base host berth). While UEFA and CONMEBOL already follow the 2022 FIFA World Cup qualification structure in full cycles, the other four confederations and the compressed inaugural 2025/26 season diverge from the 2022 formats:

1. **Missing preliminary knockout rounds & byes:** AFC (46 teams), CAF (54 teams), and OFC (11 teams) skip their Round 1 preliminary knockouts and put all teams directly into oversized/uneven Round 1 groups (`8×5–6`, `10×5–6`, `2×5–6`) instead of `8×5`, `10×4`, and `2×4`. CONCACAF (35 teams) skips the Top-5 bye to the Octagonal and skips the Round 2 knockout ties (`6 group winners → 3 ties`).
2. **Compressed 2025/26 inaugural season diverges from Wikipedia group layouts:** The inaugural 1-season cycle currently splits all confederations into generic 4-team groups (`14` groups in UEFA/CAF, `12` in AFC, `3` in CONMEBOL, `9` in CONCACAF, `3` in OFC) instead of preserving each confederation's Wikipedia group counts/sizes.
3. **Co-host edge cases (2–4 hosts):** The hosting system supports 1–4 hosts (including cross-confederation co-hosts). Without tailored scaling across AFC Round 3 (`direct = 1..4`), CAF Round 3 (`direct = 2..5`), CONCACAF Round 1–3 (`direct = 0..3`), UEFA Round 2 (`direct = 10..13`), and OFC, multi-host cycles can leave dead-rubber host seats in small final rounds (e.g., 3 CONCACAF co-hosts consuming 3 of 8 Octagonal slots) or misallocate play-off slots.
4. **Best-ranked cross-group tables disappear in non-World-Cup years / historical views:** `CompetitionPage.tsx` currently gates `getWcqBestRankedSpecs` and `getQualifierDetailedStatuses` behind `isActiveCycleSeason`, hiding the Best Group Winners / Best Runners-Up ranking tables when browsing historical WCQ seasons or during non-World-Cup off-years (e.g., `2026/27`).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Keep the **32-team FIFA World Cup** and 2022 confederation berth totals (`UEFA 13`, `CAF 5`, `AFC 4+1 PO`, `CONMEBOL 4+1 PO`, `CONCACAF 3+1 PO`, `OFC 0+1 PO`, `+1 base host`).
- Implement the **full 2022 FIFA World Cup qualification round & group structure** across all 6 confederations for full 3-season cycles (2030, 2034, ...), adapted cleanly to all **211 active FIFA nations** (`UEFA 55, CAF 54, AFC 46, CONCACAF 35, OFC 11, CONMEBOL 10`).
- Align the **compressed 2025/26 inaugural season** group layouts with the same Wikipedia 2022 group counts and sizes (including preliminary knockouts for AFC, CAF, OFC so their group stages are exact `8×5`, `10×4`, and `2×4`).
- Include **all active FIFA nations in WCQ**, including nations formerly sanctioned or withdrawn in real-life 2022 (Russia, North Korea, Saint Lucia, Samoa, American Samoa, Tonga, etc.) — WCQ does not exclude `SANCTIONED_COUNTRIES`.
- Balance **1–4 World Cup co-hosts** (single- or cross-confederation) cleanly across all 6 confederations so total World Cup finalists always equal **32** and no final round becomes unbalanced.
- Preserve **Best Group Winners / Best Runners-Up** (and continental Best 3rd) ranking tables and WC/Play-off qualification badges in **every season** — including non-World-Cup qualifying years (`2027/28`, `2028/29`), post-WC off-years (`2026/27`, `2030/31`), and historical season views.
- Keep Continental Cup qualification (`Euro 24`, `Asian Cup 24`, `AFCON 24`, `Gold Cup 16`, `OFC Cup 8`, `Copa América 10`) fed seamlessly from the updated WCQ structure.

### Non-Goals
- Do **not** change the senior FIFA World Cup finals from 32 teams to 48 teams.
- Do **not** modify FIFA U-20 World Cup or U-20 continental qualifiers (`u20Qualifiers.ts`).
- Do **not** change `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]` or domestic league scheduling.
- Do **not** change Nations League or mid-season regional cup schedules.

### Anti-Goals
- Breaking existing saved careers or failing Zod validation (`schema.ts`) on pre-update saves.
- Creating deadlocks where a confederation fails to finish before Season 2 Week 25 Intercontinental Play-offs.
- Producing duplicate or fewer/more than 32 World Cup finalists in any 1–4 host configuration.
- Corrupting archived group standings when a later WCQ group round runs under the same `competitionId`.
- Letting sparse synthetic test worlds (e.g., 60 active teams in unit tests) crash or stall due to rigid 40-team thresholds.

---

## 3. Constraints

- **Calendar:** FIFA break weeks are fixed at `INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25]` (2 matchdays per week: MD1 & MD2). In a full 3-season cycle (`S0`, `S1`, `S2`), there are **22 FIFA break matchdays** before `S2 W25` (Intercontinental Play-offs). In the inaugural `2025/26` season, there are **6 FIFA break matchdays** (`W4`, `W8`, `W14`) before `W25`.
- **Stage Transition Granularity:** `advanceWeek` simulates both MD1 and MD2 of a break week before calling `advanceWorldCupQualifiers`. Therefore, a subsequent round always starts in a **later week** than the round that fed it.
- **Pre-Playoff Window (`WCQ_PRE_PLAYOFF_WEEK = 23`):** Because `S2` (and inaugural `2025/26`) is always an odd season year (no Nations League; mid-season regional cups end at Week 21), **Week 23** is free for single-round WCQ deciders/final matchdays that cannot fit before Week 14 (specifically AFC Round 4 single-leg play-off in full cycles, and AFC R2 MD5 / CAF R3 / OFC R3 Final in compressed `2025/26`). Domestic club fixtures are unaffected because `Week 23` is not in `INTERNATIONAL_BREAK_WEEKS` (identical to how Nations League runs on Weeks 6, 12, 20, 27, 30, 32).
- **Determinism:** All draws and seedings use `createRng(...)` with deterministic cycle/competition seeds.
- **Backward Compatibility:** All new fields on `InternationalCycleState`, `Season`, and `Fixture` must be optional in both TypeScript (`types.ts`) and Zod (`schema.ts`).

---

## 4. Approaches Considered

### Approach A — Unified Multi-Stage State Machine Inside the Existing 6 `wcq-*` Competitions *(Selected)*
- Keep the 6 existing `competition:wcq-*` IDs and `competition:wcq-intercontinental-playoff`.
- Extend `WcqStage` (`'preliminary' | 'round1' | 'round2' | 'round3' | 'playoff' | 'complete'`) and `Fixture.wcqRound` (`1 | 2 | 3 | 4`), adding optional per-round group/standing storage and cycle snapshots for historical/off-year viewing.
- **Trade-offs:** Slightly richer stage machine in `qualifiers.ts` and multi-round switcher in `CompetitionPage.tsx`, in exchange for zero competition-list bloat, unified top scorers & history per confederation, and full backward compatibility with saved games and existing routes.

### Approach B — Separate Competition IDs for Preliminary / Final Rounds *(Rejected)*
- Add 6–8 extra competition IDs (`wcq-afc-r1`, `wcq-caf-r1`, `wcq-concacaf-r2`, etc.).
- **Trade-offs:** Simpler per-competition standings, but bloats the Competitions directory, splits WCQ top scorers and national team qualification history across multiple competitions, and breaks competition filters/tests assuming 6 `wcq-*` IDs.

**Decision:** User selected **Approach A**, with three additions incorporated below: (1) Wikipedia-aligned group layouts in compressed `2025/26`, (2) keeping all 211 nations (including formerly sanctioned/withdrawn teams) eligible for WCQ, and (3) preserving Best Group Winners / Best Runners-Up ranking tables in non-World-Cup years and historical views.

---

## 5. Detailed Design

### 5.1 Team Eligibility (All 211 Nations)
- In `qualifiers.ts`, `getActiveSeniorTeamsForWcq(state)` selects all `nationalTeams` with `tier === 'senior' && active` (sorted by `fifaRank` ascending, `id` tiebreak), **without** filtering out `SANCTIONED_COUNTRIES`.
- `SANCTIONED_COUNTRIES` remains empty (`new Set()`), ensuring all 211 FIFA nations (`UEFA 55, CAF 54, AFC 46, CONCACAF 35, OFC 11, CONMEBOL 10`) enter WCQ.

### 5.2 Unified Preliminary Knockout Mechanism (AFC, CAF, OFC)
For any confederation whose main group stage targets `targetGroupTeams` (`AFC = 40`, `CAF = 40`, `OFC = 8`) when `confTeams.length > targetGroupTeams`:
- Let `excess = confTeams.length - targetGroupTeams` (capped so `2 * excess <= nonHostTeams.length`).
- **World Cup host(s) never play Round 1 Preliminary** — they are placed in the bye pool automatically so they compete in Round 2 for their continental cup.
- The **bottom `2 * excess` lowest FIFA-ranked non-host teams** enter Round 1 Preliminary (`stage: 'preliminary'`, `wcqRound: 1`), split into seeded (higher half) vs unseeded (lower half) pots and drawn deterministically into `excess` **two-legged home-and-away ties** played in **Season 0 Week 4** (`leg: 1` on MD1, `leg: 2` on MD2).
  - **AFC (46 teams):** `excess = 6` → bottom 12 non-hosts (ranked 35–46) play **6 two-legged ties** → 6 winners join 34 byes = **40 teams**.
  - **CAF (54 teams):** `excess = 14` → bottom 28 non-hosts (ranked 27–54) play **14 two-legged ties** → 14 winners join 26 byes = **40 teams**.
  - **OFC (11 teams):** `excess = 3` → bottom 6 non-hosts (ranked 6–11) play **3 two-legged ties** → 3 winners join 5 byes = **8 teams**. *(Generalizes 2022's 9-team 1-tie preliminary cleanly to 11 active teams while fitting in 1 FIFA break week!)*
- When a sparse custom/test world has `confTeams.length <= targetGroupTeams` (e.g., 64 active nations in synthetic tests), `excess <= 0`, so Round 1 Preliminary is skipped and the confederation starts directly in its group stage with graceful group sizing.

### 5.3 Full 3-Season Cycle Formats (2030, 2034, ...)

All 6 confederations complete strictly before `Season 2 Week 25` (Intercontinental Play-offs):

1. **UEFA (55 teams, `direct = 10..13`, `playoff = 0`) — 2 Rounds:**
   - **Round 1 (`wcqRound: 1`, `stage: 'group_stage'`):** All 55 teams (including WC hosts for Euro) in **10 groups** (5 groups of 5 + 5 groups of 6, double RR = 10 matchdays across `S0 W4–W25` + `S1 W4`). Top 24 overall lock **UEFA Euro**. `Math.min(10, direct)` non-host group winners qualify directly for the World Cup.
   - **Round 2 (`wcqRound: 2`, `semi_final` → `final`):** `remainingDirect = Math.max(0, direct - 10)`. If `remainingDirect > 0`, `remainingDirect * 4` teams enter `remainingDirect` seeded 4-team single-leg paths (`S1 W8` SF → `S1 W14` Final):
     - Normal (`remainingDirect = 3`, 12 teams): 10 group runners-up (excluding any runner-up already promoted over a host group winner) + **2 best UEFA Nations League group winners** outside top 2 of their WCQ group (fallback to best 3rd-place WCQ teams if no completed Nations League exists).
     - Co-host reduced (`remainingDirect = 2` → 8 teams; `remainingDirect = 1` → 4 teams): top `remainingDirect * 4` best runners-up via FIFA unequal-group normalization (`normalizeCrossGroupStandings`).
     - `remainingDirect = 0` (4 UEFA hosts): no Round 2 play-offs; 10 group winners qualify directly.

2. **CONMEBOL (10 teams, `direct = 1..4`, `playoff = 1`) — 1 Round:**
   - **Round 1 (`wcqRound: 1`, `stage: 'group_stage'`):** Single **10-team league**, double RR (18 matchdays across `S0`–`S2 W14`). All 10 qualify for Copa América. Top `direct` non-hosts qualify directly; `(direct + 1)`-th non-host enters Intercontinental Play-offs.

3. **AFC (46 teams, `direct = 1..4`, `playoff = 1`) — 4 Rounds:**
   - **Round 1 (`wcqRound: 1`, `stage: 'preliminary'`):** Bottom 12 non-hosts → **6 two-legged ties** (`S0 W4`).
   - **Round 2 (`wcqRound: 2`, `stage: 'group_stage'`):** 40 teams (34 byes + 6 R1 winners; hosts included for Asian Cup) → **8 equal groups of 5**, double RR (10 round slots across `S0 W8, W14, W25` + `S1 W4, W8`). Top 24 overall lock **AFC Asian Cup**. 12 non-host teams advance to Round 3: 8 non-host group winners (`pickGroupWinnersSkippingHosts`) + 4 best remaining non-host runners-up.
   - **Round 3 (`wcqRound: 3`, `stage: 'group_stage'`):** 12 non-host teams → **2 equal groups of 6** (Groups A & B), double RR (10 round slots across `S1 W14, W25` + `S2 W4, W8, W14`).
   - **Round 4 (`wcqRound: 4`, `stage: 'playoff'`):** Scheduled at `S2 W23` (`WCQ_PRE_PLAYOFF_WEEK`), single-leg neutral match scaled by `direct`:
     - **`direct = 4` (0–1 AFC host — standard 2022):** Top 2 per group (4 teams) qualify directly; the two **3rd-place** teams play Round 4 → winner enters Intercontinental Play-offs.
     - **`direct = 3` (2 AFC hosts):** Both group winners (2) + **best runner-up** (1) qualify directly; the **other runner-up** vs **best 3rd-place team** play Round 4 → winner enters Intercontinental Play-offs.
     - **`direct = 2` (3 AFC hosts):** Both **group winners** (2) qualify directly; the two **runners-up** play Round 4 → winner enters Intercontinental Play-offs.
     - **`direct = 1` (4 AFC hosts):** The two **group winners** play Round 4 decider → **winner** takes the 1 direct World Cup berth, **loser** enters Intercontinental Play-offs (giving both group winners an equal on-pitch shot at direct qualification).

4. **CAF (54 teams, `direct = 2..5`, `playoff = 0`) — 3 Rounds:**
   - **Round 1 (`wcqRound: 1`, `stage: 'preliminary'`):** Bottom 28 non-hosts → **14 two-legged ties** (`S0 W4`).
   - **Round 2 (`wcqRound: 2`, `stage: 'group_stage'`):** 40 teams (26 byes + 14 R1 winners; hosts included for AFCON) → **10 equal groups of 4**, double RR (6 matchdays across `S0 W8, W14, W25`). Top 24 overall lock **AFCON**.
   - **Round 3 (`wcqRound: 3`, `stage: 'playoff'`):** Top `direct * 2` non-host group winners (10 when `direct = 5`, 8/6/4 when 2–4 CAF co-hosts; ranked by R2 cross-group standings across equal 4-team groups) → seeded top half vs shuffled bottom half (by FIFA rank, matching 2022 CAF seeding) into `direct` **two-legged home-and-away ties** (`S1 W4`). Aggregate winners qualify directly for the World Cup.

5. **CONCACAF (35 teams, `direct = 0..3`, `playoff = 1`) — 3 Rounds:**
   - **Co-Host Rule:** World Cup host(s) in CONCACAF skip WCQ (avoiding 1–3 dead-rubber host seats in the 8-team Octagonal) and are automatically placed at the top of `continentalQualifiers.CONCACAF` so they keep their Gold Cup berth.
   - **Round 1 (`wcqRound: 1`, `stage: 'group_stage'`):** Top 5 highest FIFA-ranked **non-host** teams receive byes to Round 3. The remaining non-host teams (`30` when 0 CONCACAF hosts; `29..26` with 1–4 CONCACAF hosts) are drawn into **6 groups (A–F)** of 5 (or 4–5 with co-hosts), **single round-robin** (5 round slots across `S0 W4, W8, W14 MD1`).
     - Continental Cup lock: `continentalQualifiers.CONCACAF` = `[...concacafHosts, ...top5Byes, ...rankTeamsByGroupTier(r1Standings)]` (top 16 qualify for **Gold Cup**).
   - **Round 2 (`wcqRound: 2`, `stage: 'playoff'`):** The **6 group winners** play **3 two-legged home-and-away ties** (`A vs F`, `B vs E`, `C vs D`, exact 2022 pairings) in `S0 W25`.
   - **Round 3 — Final Octagonal (`wcqRound: 3`, `stage: 'group_stage'`):** The 5 bye teams + 3 Round 2 winners = **1 group of 8**, double RR (14 matchdays across `S1 W4–W25` + `S2 W4–W14`). Top `direct` (`3, 2, 1, or 0`) qualify directly; position `direct + 1` (`4th, 3rd, 2nd, or 1st`) enters Intercontinental Play-offs.

6. **OFC (11 teams, `direct = 0`, `playoff = 1`) — 3 Rounds:**
   - **Round 1 (`wcqRound: 1`, `stage: 'preliminary'`):** Bottom `2 * (N - 8)` non-hosts (`6` teams when 11 active) → **3 two-legged ties** (`S0 W4`).
   - **Round 2 (`wcqRound: 2`, `stage: 'group_stage'`):** 8 teams (top 5 byes + 3 R1 winners; OFC host included in byes for OFC Cup) → **2 equal groups of 4** (Groups A & B), double RR (6 matchdays across `S0 W8, W14, W25`). All 8 R2 teams lock **OFC Nations Cup**.
   - **Round 3 (`wcqRound: 3`, `semi_final` → `final`):** Top 2 non-host teams per group (`A1 vs B2`, `B1 vs A2`) play single-leg Semi-finals (`S1 W4`) → single-leg Final (`S1 W8`). Winner enters Intercontinental Play-offs.

### 5.4 Compressed Inaugural 2025/26 Cycle (`targetYear <= 2026`, Wikipedia-Aligned Groups)
Season `2025/26` has `W4`, `W8`, `W14` + `W23` (`WCQ_PRE_PLAYOFF_WEEK`) before `W25` Intercontinental Play-offs:
- **UEFA (55):** **10 groups (5×5 + 5×6)**, single RR (5 MDs: `W4`, `W8`, `W14 MD1`). 10 non-host group winners + best `Math.max(0, direct - 10)` runners-up qualify directly (with Best Group Winners + Best Runners-Up + Best 3rd Euro tables).
- **CONMEBOL (10):** **1 group of 10**, first **6 matchdays** of single RR (`W4`, `W8`, `W14`, 6 unique opponents per team). Top `direct` non-hosts qualify directly; next enters IC Play-offs.
- **AFC (46):** **R1 Preliminary** (`W4`: bottom 12 non-hosts → 6 two-legged ties) → **R2 Group Stage** (`W8`, `W14`, `W23 MD1`: 40 teams in **8 equal groups of 5**, single RR = 5 MDs). Top `direct` non-host group winners qualify directly + next best group winner enters IC Play-offs (and top 24 overall lock Asian Cup).
- **CAF (54):** **R1 Preliminary** (`W4`: bottom 28 non-hosts → 14 two-legged ties) → **R2 Group Stage** (`W8`, `W14 MD1`: 40 teams in **10 equal groups of 4**, single RR = 3 MDs; top 24 lock AFCON) → **R3 Play-off** (`W23`: top `direct * 2` non-host group winners → `direct` two-legged ties).
- **CONCACAF (35):** **6 groups (A–F)** of 5–6 (all active teams including hosts for Gold Cup, single RR = 5 MDs: `W4`, `W8`, `W14 MD1`). Top `direct` non-host group winners qualify directly + next best group winner enters IC Play-offs (top 16 lock Gold Cup).
- **OFC (11):** **R1 Preliminary** (`W4`: bottom 6 non-hosts → 3 two-legged ties) → **R2 Group Stage** (`W8`, `W14 MD1`: 8 teams in **2 equal groups of 4**, single RR = 3 MDs; all 8 lock OFC Cup) → **R3 Final** (`W23 MD1`: non-host `A1 vs B1` single leg → winner enters IC Play-offs).

### 5.5 Co-Host Berth Guarantee (Always Exactly 32 Teams)
- `getConfederationDirectSlots` deducts 1 direct slot per extra co-host from that co-host's confederation.
- **Guard for rare multi-OFC host edge cases:** If total non-host direct slots across all 6 confederations + `hostIds.length` + `2` (IC play-off winners) exceeds `32` (only possible if 2+ hosts come from a `direct === 0` confederation like OFC), deduct the overflow 1-by-1 from the confederation(s) with the largest remaining direct quota (UEFA → CAF → AFC/CONMEBOL) so `hosts + sum(direct) + 2 === 32` is an invariant for every 1–4 host combination.

### 5.6 Non-World-Cup Years & Historical Best-Ranked Tables
- Add optional `wcqCycleSnapshots?: Record<number, WcqCycleSnapshot>` on `InternationalCycleState` (keyed by `targetWorldCupYear`, preserving each completed cycle's `worldCupHostIds`, `qualifierRound1Groups`, `qualifierRound1Standings`, `qualifierRound2Groups`, `qualifierRound2Standings`, `qualifierDirectQualified`, `qualifierPlayoffCandidate`, `continentalQualifiers`, and stage metadata).
- In `CompetitionPage.tsx`:
  - Remove the `isActiveCycleSeason` guard that suppresses `getWcqBestRankedSpecs` and `getQualifierDetailedStatuses`.
  - Resolve the WCQ cycle context for **whichever season is being viewed** (`season.year`):
    - **Active cycle seasons** (both non-WC years like `2027/28`, `2028/29` and WC year `2029/30`): use live `game.internationalCycle` data.
    - **Completed historical seasons** (e.g., viewing `2025/26` while in `2026/27` or later): read from `wcqCycleSnapshots[targetYearForSeason]` (with a graceful fallback deriving specs directly from `season.standings[compId]` + `season.fixtures` on pre-update saves!).
    - **Post-WC off-years (`2026/27`, `2030/31` — when no new WCQ matches exist yet):** If `season.standings[compId]` is empty and no fixtures exist in the current season, display the most recently completed cycle's final group standings, round switcher, **Best Group Winners / Best Runners-Up** tables, and knockout bracket with an informational banner (`"Completed 2026 World Cup qualification — 2030 qualifiers begin next season"`).
- Ensure `getWcqBestRankedSpecs` returns the exact cross-group Winners / Runners-Up (and 3rd-place where relevant) tables for **every multi-group round** across all 6 confederations in both compressed and full cycles:
  - AFC R2 (`8×5`): Group Winners + Best Runners-Up (`Round 3` in full cycle; `Qualified` / `Play-off` in compressed 2025/26).
  - AFC R3 (`2×6`): Group Winners + Best Runners-Up (and 3rd-place AFC Play-off table when `direct === 4`, or appropriate tier labels for `direct = 1..3`).
  - CAF R2 (`10×4`): Group Winners (`Round 3 Play-offs`, top `direct * 2` advancing) + Best 3rd-Placed (`AFCON`).
  - UEFA R1 (`10×5–6`): Group Winners (`Qualified`) + Best Runners-Up (`Play-off` / `Qualified` in compressed) + Best 3rd-Placed (`Euro`).
  - CONCACAF R1 (`6×5`): Group Winners (`Round 2 Play-offs` in full cycle; `Qualified` / `Play-off` in compressed) + Best Runners-Up / Best 3rd (`Gold Cup`).
  - OFC R2 (`2×4`): Group Winners + Best Runners-Up (`Round 3 Semi-finals` in full cycle; Group Winners `OFC Final` in compressed).

### 5.7 Data Model, Engine & UI Touchpoints
1. **`src/domain/types.ts` & `src/domain/schema.ts`:**
   - Extend `WcqStage = 'preliminary' | 'round1' | 'round2' | 'round3' | 'playoff' | 'complete'`.
   - Extend `Fixture.wcqRound?: 1 | 2 | 3 | 4`.
   - Add optional fields on `InternationalCycleState`:
     - `qualifierByeTeams?: Partial<Record<CompetitionId, NationalTeamId[]>>` (tracks bye teams for AFC/CAF/OFC R1→R2 and CONCACAF Top-5 R1→R3 across seasons).
     - `qualifierGroupRoundLabel?: Partial<Record<CompetitionId, { r1Label: string; r2Label?: string }>>` or derive labels cleanly per confederation.
     - `wcqCycleSnapshots?: Record<number, WcqCycleSnapshot>` for historical/off-year display.
   - Note on existing `qualifierRound1Groups`/`qualifierRound1Standings` & `qualifierRound2Groups`/`qualifierRound2Standings`: keep them as the **first group stage** and **second group stage** slots (so `AFC R2` maps to slot 1 and `AFC R3` maps to slot 2; `CONCACAF R1` maps to slot 1 and `CONCACAF R3 Octagonal` maps to slot 2; `CAF R2` and `OFC R2` map to slot 1!). That keeps save compatibility, `syncQualifierStandingsToCycle`, and `applyMatchResult` super clean with minimal field proliferation!
2. **`src/sim/season/apply.ts`:**
   - Update `skipArchivedWcqRound1` to check whether a `group_stage` fixture's `wcqRound` is older than the currently active group stage round (e.g., AFC R2 fixtures don't mutate AFC R3 standings; CONCACAF R1 fixtures don't mutate CONCACAF R3 Octagonal standings).
3. **`src/sim/season/advance.ts`:**
   - Recognize non-break WCQ matches (Week 23) in `startsNewIntlWindow` (refresh senior squads before playing Week 23 WCQ fixtures) and invoke `syncQualifierStandingsToCycle` + `advanceWorldCupQualifiers` after Week 23 completes.
4. **`src/sim/international/qualifiers.ts`:**
   - Implement the unified preliminary round scheduler/advancer, confederation-specific round progression, balanced 1–4 co-host slot logic, `WCQ_PRE_PLAYOFF_WEEK = 23` fallback scheduling, and `wcqCycleSnapshots` archival when a cycle resets.
5. **`src/features/competitions/CompetitionPage.tsx` & `QualificationPathwayPanel.tsx` & `KnockoutBracket.tsx`:**
   - Include `stage === 'preliminary'` when merging cycle knockout fixtures into `wcqBracketSeason` so Round 1 preliminary ties (AFC 6 ties, CAF 14 ties, OFC 3 ties) render cleanly in `KnockoutBracket` alongside later play-off / SF / Final stages.
   - Label round toggle tabs accurately per confederation (e.g., AFC: `Round 2 (Groups)` / `Round 3 (Final Groups)`, CONCACAF: `Round 1 (Groups)` / `Round 3 (Octagonal)`).
   - Render Best Group Winners / Best Runners-Up tables in all active, non-WC, off-year, and historical WCQ views.
   - Update `QualificationPathwayPanel.tsx` to describe all 3–4 rounds accurately for each confederation in both full and compressed cycles.

---

## 6. Left to the Builder

- Exact helper decomposition inside `qualifiers.ts` (e.g., splitting preliminary draw/advancement helpers cleanly so `qualifiers.ts` stays readable and modular).
- Exact visual copy/styling of the off-year completed-cycle banner and round tab labels in `CompetitionPage.tsx`, matching existing Tailwind tokens.
- Updating existing test assertions in `qualifiers.test.ts`, `CompetitionPage.test.tsx`, `QualificationPathwayPanel.test.tsx`, `integration.test.ts`, and `simulationGolden.test.ts` where old tests assumed 4-team compressed groups or 2-round AFC/CAF/CONCACAF/OFC without preliminary rounds.

---

## 7. Verification Strategy

- Unit tests (TDD) in `src/sim/international/qualifiers.test.ts`:
  - Full 3-season cycle (2030) for all 6 confederations with all 211 active nations: exact preliminary tie counts (AFC 6, CAF 14, OFC 3), exact group counts & sizes (UEFA 10×5–6, CONMEBOL 1×10, AFC 8×5 → 2×6 → R4 PO, CAF 10×4 → 5 ties, CONCACAF 6×5 → 3 ties → 1×8 Octagonal with Top-5 byes, OFC 2×4 → SF → Final), all complete before S2 W25, exact 32 unique WC finalists.
  - Compressed 2025/26 cycle with 211 nations: exact Wikipedia group layouts across all 6 confederations, all complete before W25, exact 32 unique WC finalists.
  - Multi-host balance tests: 1, 2, 3, and 4 co-hosts in AFC, CAF, CONCACAF, UEFA, CONMEBOL, and cross-confederation combos (plus 2-OFC edge case) always produce exactly 32 unique WC finalists with balanced brackets and no dead-rubber CONCACAF Octagonal host seats.
  - Sparse world (~64 nations) graceful fallback test.
  - Non-WC year & historical season tests: `getWcqBestRankedSpecs` and `getQualifierDetailedStatuses` return accurate Winners / Runners-Up specs across 2026/27 off-year, 2027/28, 2028/29, and historical 2025/26 views.
- UI tests in `CompetitionPage.test.tsx` and `QualificationPathwayPanel.test.tsx`.
- Full test suite (`npm test`) and production build (`npm run build`) pass cleanly.
