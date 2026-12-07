# Realistic EA FC / FIFA OVR & Global Club Strength Calibration Design

**Date:** 2026-12-07  
**Status:** Approved by user (2026-12-07) — with explicit confirmation that strong nations impose **no minimum OVR floor** (players from top nations like Brazil, Spain, France, or England playing at lower-tier/developing clubs or in fringe roles naturally generate in the 70s, 60s, 50s, or lower).  
**Scope:** Project (317 domestic leagues / 3,271 clubs, player & U19 generation, annual development, transfer fit alignment, verification tests)

---

## 1. Intent & Why

The Global Football Database simulates 211 FIFA nations, 317 domestic leagues (211 Tier 1 + 106 Tier 2), 3,271 clubs, and ~160,279 generated players across clubs and national teams. Currently, generated club and player OVR ratings diverge sharply from real-world football:

1. **Cross-league club reputation distortions in seed data (`src/data/seed/clubs/*.json`):**
   - England's Championship (avg rep `60.8`) rates lower than Thai League 1 (`64.1`), Saudi First Division (`64.3`), K-League 2 (`64.1`), USL Championship (`62.4`), and even Palestine's West Bank Premier League (`61.0`).
   - Poland's Ekstraklasa (`70.8`) and Sweden's Allsvenskan (`70.2`) sit above Portugal (`70.2`), Belgium (`69.9`), Netherlands (`69.8`), Turkey (`69.3`), and Saudi Pro League (`69.0`).
   - Vietnam's V-League 2 (`48.0`) has a higher average reputation than V-League 1 (`47.3`).
   - Indonesia Liga 1 (`59.0`) sits above China Super League (`56.6`), Ligue 2 (`56.1`), and V-League 1 (`47.3`).
2. **Flat, distorted player generation (`src/sim/generation/players.ts`):**
   - Every Tier 2 club receives a flat `-6` OVR penalty on top of its already-lower reputation, pushing Championship clubs down to ~61 OVR (identical to V-League 1).
   - All 26 senior players draw from the same flat random window (`rng.int(-8, 6)`) with no squad hierarchy (stars / starters / rotation / fringe) and no age-ability curve.
   - `countryAbilityCeiling()` caps *every* player at a club — including foreign marquee signings — by the *host* country's FIFA rank plus an unrelated `staminaDrainMultiplier` offset.
   - `ATTRIBUTE_PROFILES` and `OVERALL_WEIGHTS` are not zero-centered, making `GK` average ~4.5 OVR higher than `MID` and `FWD` ~2.5 OVR higher than `MID` at the same club.
   - Youth intake (`generateYouthPlayer`) gives every club worldwide (even San Marino) `potential: 70–95`, and U19 squads always have a floor potential of `65` up to `94`.
   - Current attributes are bounded at `[25, 95]` rather than the user's desired EA FC / FIFA `[30, 99]` scale.

The goal is to make team OVR (clubs and national teams), player OVR, individual attributes, U19/academy potential, and multi-season OVR progression feel authentic to real-world global football on an **EA FC / FIFA `30–99` scale** while keeping deterministic seed-based randomness.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **EA FC / FIFA `30–99` OVR scale** with realistic organic randomness per seed (stars, starters, rotation, prospects, veterans, rare generational talents).
- **Accurate global hierarchy across all 317 domestic leagues and 3,271 clubs** in `src/data/seed/clubs/*.json`, preserving intra-league club ordering while aligning cross-league strength and guaranteeing Tier 1 > Tier 2 in every country.
- **Multi-criteria player generation**: league/club strength (via calibrated `reputation`), domestic vs. foreign vs. naturalized player quality differentiation, squad role hierarchy, age curve, sub-position attribute flavor, and zero-centered position OVR parity (`GK`/`DEF`/`MID`/`FWD`).
- **Realistic U19 & youth intake**: OVR and `potential` scale with club standing and country football development (with a small rare-wonderkid tail).
- **Balanced multi-season development (`developPlayers`)**: supports `[30, 99]` (with `95–99` ultra-rare and achieved via peak progression, not flooded in Season 1), avoids global OVR inflation, and models realistic peak/decline curves (including later GK decline).
- **Automatic downstream realism**: transfer recruitment (`playerFit.ts`), transfer/loan floors (`ai.ts`, `offseason.ts`), and staff generation (`staff.ts`) aligned to the new reputation-to-OVR curve, and national team OVRs naturally matching real-world tiers through domestic + abroad player pools.

### Non-Goals
- **No schema changes** to `Club`, `Competition`, `Player`, `Country`, or save files (`src/domain/schema.ts` already allows attributes `1..99` and reputation `0..100`).
- **No changes to club budgets** (`transferBudget`, `wageBudget`), logos, stadium capacities, competition counts, or club counts (3,271 clubs / 317 leagues / 160,279 players unchanged).
- **No changes to match engine mechanics** (`src/sim/match/engine.ts`, `src/sim/match/strength.ts`) or `OVERALL_WEIGHTS` in `src/domain/ratings.ts`.
- **No real-life named players** (the project strictly enforces fictional names via `isRealFootballName`).

### Anti-Goals (Failure Modes to Avoid)
- **No rigid/cloned squads**: every club must retain EA FC-style random spread so two clubs of identical reputation still look and play differently across seeds.
- **No Tier 2 reputation violations**: no Tier 2 club may have `reputation >= 80` (violates `domain/clubs.ts` `TIER_ALLOWED_STRENGTHS`), and no club may fall outside `[25, 99]` (violates `clubs.test.ts`).
- **No Season 1 95–99 flood**: Season 1 generated players should top out around `92–94` (extremely rare `95` only at 97–98 rep superclubs); `95–99` should emerge rarely through peak development.
- **No broken transfer market or national team activation**: all 211 FIFA senior national teams must remain active, and AI transfer eligibility (`playerFit.ts`) must match the new OVR curve.

---

## 3. Constraints

- **Determinism:** `createNewGame(seed)` must remain 100% deterministic for the same seed.
- **Existing Schema & Domain Invariants:**
  - `club.reputation` ∈ `[25, 99]` (`src/data/clubs.test.ts`).
  - Tier 2 `club.reputation` ∈ `[25, 79]` (`src/domain/clubs.ts`: `average` max is 79).
  - `getRecruitmentTier(reputation)` thresholds in `src/sim/generation/foreignOrigins.ts` remain `elite >= 85`, `strong >= 75`, `mid >= 60`, `lower < 60`.
  - Squad sizes unchanged: 26 senior + 23 U19 per club (49 total per club; 160,279 players worldwide).
  - Position quotas unchanged: senior `3 GK / 8 DEF / 8 MID / 7 FWD`, U19 `3 GK / 7 DEF / 7 MID / 6 FWD`.
  - All attributes ∈ `[1, 99]` (`src/domain/schema.ts`); our design tightens generated & developed primary attributes and OVR to `[30, 99]`.
- **Test Compatibility:**
  - Tests asserting old formula quirks (e.g., `players.test.ts` stamina-based FIFA-rank cap test, `ai.test.ts` fixtures hardcoded to `26 + 0.53 * rep`, `world.test.ts` global foreign-share lower bounds calibrated to old inflated Tier 2 reputations, and `simulationGolden.test.ts` SHA-256 hash) will be deliberately updated to assert the new calibrated EA FC invariants.
  - All structural, name, crest, per-tier foreign recruitment count, and national-team activation/integration tests must continue passing.
  - *(Builder-check call)* **Global foreign-share thresholds in `world.test.ts`:** Recalibrating inflated developing-league Tier 1 and Tier 2 reputations downward realistically puts more lower-tier clubs below `reputation = 50` (`0–2` foreigners per 26-man squad). Rather than artificially inflating developing leagues or flooding low-tier squads with unrealistic foreign counts, we preserve realistic reputations and `getRecruitmentTier` thresholds (`85 / 75 / 60`) and adjust the global foreign-share lower bounds in `world.test.ts` (e.g., Tier 1 `>= 0.08`, Tier 2 `>= 0.06`) to match realistic global demographics.

---

## 4. Approaches Considered

### Approach A — Calibrate Seed Reputations (317 Leagues / 3,271 Clubs) + EA FC Multi-Criteria Generation & Development *(Selected)*
- **What:** Build a transparent, re-runnable calibration script (`scripts/calibrateClubReputations.mjs`) mapping all 317 domestic leagues into realistic real-world target reputation bands (preserving intra-league club ordering and applying targeted overrides for marquee clubs), rewrite `src/sim/generation/players.ts` with an EA FC `30–99` multi-criteria model, align `src/sim/transfers/playerFit.ts`, and refine `developPlayers` in `src/sim/season/lifecycle.ts`.
- **Tradeoffs:** Modifies all 317 club JSON files (cleanly via deterministic script) and updates legacy formula/golden tests. In exchange, requires **zero schema migrations** and ensures every subsystem (OVR, club badges, foreign recruitment tiers, transfers, continental coefficients, national teams) agrees on the same real-world club strength.

### Approach B — Runtime League-Strength Overlay Without Editing Club JSONs
- **What:** Keep existing `reputation` values in `src/data/seed/clubs/*.json` and apply a runtime lookup table only inside `generateSquad`.
- **Tradeoffs:** Smaller JSON diff, but leaves glaring internal contradictions: Championship clubs would still display reputation ~60 (below Thai League 1 and Saudi Tier 2), causing misaligned club rankings, transfer budgets/AI fit, continental coefficients, and recruitment tiers. Rejected because the user explicitly wants all 317 leagues / 3,271 clubs recalibrated.

### Approach C — Expand Domain Schema With Dedicated `leagueStrength` / `academyRating` Fields
- **What:** Add new fields to `Competition` and `Club` in `schema.ts`, migrate save files, and update World Template editors and UI forms.
- **Tradeoffs:** Separates historical prestige from current strength and academy quality explicitly, but introduces high maintenance cost and migration risk across schema, editor UI, and tests for marginal gain over deriving these from calibrated `club.reputation` + `club.wageBudget` + `country`. Rejected per simplicity/YAGNI.

---

## 5. Decided Architecture & Mathematical Specification

### 5.1 Core Reputation-to-OVR Curve (Single Source of Truth)

Export two shared inverse helpers in `src/domain/ratings.ts` (used by `players.ts`, `playerFit.ts`, `ai.ts`, and `offseason.ts`):

```ts
export function clubBaseOverall(reputation: number): number {
  return 18 + reputation * 0.68;
}

export function expectedReputationForOverall(overall: number): number {
  return (overall - 18) / 0.68;
}
```

**No separate `tier === 2` OVR penalty** in `players.ts` (and remove the matching redundant `tier === 2 ? -5 : 0` penalty in `src/sim/generation/staff.ts` — *(builder-check call)*). Tier 2 strength is fully encoded in calibrated Tier 2 club `reputation` values.

Reference calibration points:

| Club Tier / Real-World Example | Calibrated `reputation` | `clubBaseOvr` (26-man avg) | Typical Starting XI OVR | Typical Stars / Peak |
|---|---:|---:|---:|---:|
| World Superclubs (Real Madrid, Man City, Bayern, Arsenal, Liverpool, PSG, Barca, Inter) | `93–98` | `81.2–84.6` | `83–87` | `86–93` (rare `94`) |
| Strong Top-5 Europe (Chelsea, Atletico, Dortmund, Napoli, Juve, Leverkusen, Aston Villa, Newcastle) | `84–92` | `75.1–80.6` | `77–83` | `80–88` |
| Mid/Lower Top-5 Europe & Non-Top-5 Giants (Benfica, Porto, Ajax, PSV, Flamengo, Palmeiras, Al-Hilal, Galatasaray, River, Boca) | `76–86` | `69.7–76.5` | `72–79` | `75–85` |
| Championship, Top 2. Bundesliga / Serie B / Segunda, MLS, Liga MX, Top J1 / K1 / Saudi mid / Brazil mid | `66–76` | `62.9–69.7` | `65–72` | `69–77` |
| Mid UEFA (Poland, Austria, Switzerland, Scotland, Greece, Norway, Denmark, Sweden, Czech, Croatia), J1/K1 mid, Top CAF (Egypt, Morocco, South Africa) | `61–73` | `59.5–67.6` | `62–70` | `66–75` |
| Strong ASEAN & Emerging (Thai League 1, Top V-League 1, Indonesia Liga 1, China Super League, JDT, Buriram, A-League, Uzbek, Qatar/UAE mid) | `54–68` | `54.7–64.2` | `57–67` | `61–72` |
| Mid/Lower ASEAN & Tier 2 Developing (V-League 1 mid/low `50–58`, V-League 2 `43–50`, Malaysia `50–59`, India ISL `51–58`) | `43–58` | `47.2–57.4` | `49–59` | `53–64` |
| Weak European / Developing Tier 1 (Ireland, Finland, Iceland, Baltic, Central Asia, Caribbean, weaker CAF) | `38–52` | `43.8–53.4` | `46–55` | `49–60` |
| Semi-Pro / Micro-Nations (Andorra, Gibraltar, San Marino, small OFC/CONCACAF islands) | `25–40` | `35.0–45.2` | `37–47` | `40–51` (floor `30`) |

### 5.2 Calibration of All 317 Leagues / 3,271 Clubs

A deterministic script `scripts/calibrateClubReputations.mjs` updates `reputation` across all 317 files in `src/data/seed/clubs/`:

1. **Explicit Tier-1 League Benchmark Table** for major & notable leagues across all 6 confederations (covering ~75–85 key leagues explicitly: UEFA Top 5 + Tier-2 European leagues + top CONMEBOL + top CONCACAF + top AFC including Saudi, Japan, Korea, Iran, Qatar, UAE, Australia, China, Uzbekistan, Thailand, Vietnam, Indonesia, Malaysia, India + top CAF including Egypt, Morocco, South Africa, Tunisia, Algeria, Nigeria, Senegal, Ivory Coast + OFC New Zealand).
   - Each explicit league specifies `[targetMin, targetMax]` (and optional `curve` exponent if the league is top-heavy, e.g., Scotland with Celtic/Rangers, Malaysia with JDT, Portugal with Big 3, Saudi with PIF Big 4, France with PSG, Germany with Bayern).
2. **Formulaic Fallback for Remaining Tier-1 Leagues** (the ~130 smaller nations without explicit league overrides):
   - Computed from `country.fifaRank`, `country.strength`, and `country.confederation` league-strength multiplier (reflecting that UEFA/CONMEBOL/AFC/CONCACAF/CAF/OFC domestic leagues differ in professionalization at the same FIFA rank — e.g., many African nations export their best players to Europe, so domestic leagues sit slightly below their FIFA rank suggests, whereas well-funded Gulf/East Asian leagues sit above their FIFA rank).
   - Clamped within `[25, 62]` with sensible league spread (`6–12` points between bottom and top club).
3. **Consistent Tier-2 League Derivation** (all 106 Tier-2 leagues):
   - Explicit benchmarks for major second divisions (`eng-championship`: `66–76`, `ger-2-bundesliga`: `61–70`, `esp-laliga-hypermotion`: `61–70`, `ita-serie-b`: `60–69`, `fra-ligue-2`: `57–66`, `bra-serie-b`: `60–68`, `arg-primera-nacional`: `57–65`, `ned-eerste-divisie`: `55–63`, `por-liga-portugal-2`: `55–63`, `tur-1-lig`: `55–63`, `jpn-j2-league`: `55–62`, `kor-k-league-2`: `54–61`, `ksa-first-division`: `54–62`, `usa-usl-championship`: `55–62`, `mex-liga-expansion`: `55–62`, `vie-v-league-2`: `43–49`, `tha-thai-league-2`: `49–55`, `idn-liga-2`: `47–53`, `mas-a1-league`: `42–48`, etc.).
   - All other Tier-2 leagues derived directly from their country's calibrated Tier-1 range: `t2Max = min(79, t1Min + 2)`, `t2Min = max(25, t1Min - 9)`, guaranteeing `avg(T2) < avg(T1)` by `6–11` points and `max(T2) <= 79` in **100% of countries**.
4. **Intra-League Rank Preservation + Targeted Club Corrections:**
   - Within each league, clubs retain their existing relative rank order (normalized from current `[oldMin, oldMax]` to `[targetMin, targetMax]`, with deterministic tie-breaking by `wageBudget` then `id`).
   - Explicit club-level corrections for known real-world powerhouses whose relative gap in seed data is too narrow or distorted (e.g., JDT in Malaysia, Buriram United in Thailand, Al-Hilal/Al-Nassr/Al-Ittihad/Al-Ahli in Saudi Arabia, Celtic/Rangers in Scotland, PSG in France, Real Madrid/Barca/Atleti in Spain, Bayern/Dortmund/Leverkusen in Germany, Man City/Arsenal/Liverpool in England, Al Ahly/Mamelodi Sundowns in CAF).

### 5.3 Multi-Criteria Senior Player OVR & Attribute Generation (`src/sim/generation/players.ts`)

For each of the 26 senior squad slots:

1. **Squad Role Assignment (Per Position Group):**
   Each position group (`GK: 3`, `DEF: 8`, `MID: 8`, `FWD: 7`) is assigned balanced role tiers (shuffled across individual positions inside the group so stars can appear at any position):
   - **Key Star (3 total: 0–1 GK, 1 DEF, 1 MID, 1 FWD — or 3 outfield + strong GK1):** role offset `+4` to `+7`, with a small rare generational chance (`5%` at `rep >= 90` for `+2..+3` extra, allowing rare `92–94` superstars at elite clubs).
   - **First-Team Starter (8 total):** role offset `+1` to `+4`.
   - **Rotation (9 total):** role offset `-2` to `+1`.
   - **Backup / Fringe / Prospect (6 total):** role offset `-7` to `-2`.
   - Total role offsets sum near `0`, keeping the 26-man squad average aligned with `clubBaseOverall(club.reputation)` while making the best XI ~`+2.5` to `+3.5` OVR stronger.

2. **Role-Informed Age & Age Curve:**
   - **Key Stars:** `22–31` (rarely `19–21` wonderkid `12%` or `32–33` veteran `10%`).
   - **Starters:** `21–32` (weighted toward prime `24–29`).
   - **Rotation:** `20–33`.
   - **Backups / Fringe:** `55%` young prospects (`18–22`), `45%` veteran depth (`29–36`, especially backup GKs).
   - **Age attribute shaping** (applied *before* final target centering so OVR matches role while shape looks authentic):
     - `age <= 20`: `pace +2`, `defending -1`, `passing -1`.
     - `age 32–33`: `pace -3`, `physical -1`, `passing +1`, `defending +1`, `goalkeeping +1` (GK).
     - `age 34–36`: `pace -6`, `physical -2`, `passing +2`, `shooting +1`, `defending +1`, `goalkeeping +1` (GK).

3. **Domestic vs. Foreign vs. Naturalized Quality Differentiation** *(builder-check calls explicitly defined)*:
   - **No separate global `budgetBonus`:** Because seed `wageBudget` values remain untouched and exhibit a 12x–40x discontinuity between Top-5 Europe and equally strong non-Top-5 / Tier 2 leagues, adding a global log-wage modifier would penalize newly raised leagues (e.g., Championship) and boost lowered leagues (e.g., Poland). Instead, financial pull is encoded cleanly in each club's calibrated `reputation` (e.g., Saudi Big 4, EPL, PSG, JDT), keeping `clubBaseOverall(club.reputation)` the single distortion-free anchor.
   - **`clubPullCeiling(club)` definition:**
     ```ts
     const clubPullCeiling = clamp(Math.round(clubBaseOverall(club.reputation) + 9), 42, 94);
     ```
     (Examples: `rep 98 → 94`, `rep 85 Al-Hilal → 85`, `rep 70 → 75`, `rep 60 Nam Định → 68`, `rep 30 San Marino → 47`.)
   - **Country Ability Ceiling (`countryCeiling(country)`):**
     Derived cleanly from `country.fifaRank` and `country.strength` (removing the unrelated `staminaDrainMultiplier` offset):
     - Smooth rank curve: Rank 1 → `95`, Rank 20 → `89`, Rank 50 → `82`, Rank 100 → `71`, Rank 150 → `60`, Rank 211 → `48`.
     - Country strength offset: `strength === 5 ? +2 : strength === 4 ? +1 : strength <= 1 ? -2 : 0`, clamped to `[46, 95]`.
   - **Foreign Player Placement & Ceiling:**
     - In emerging/developing domestic countries (`clubCountry.strength <= 2`, e.g., Saudi Pro League, V-League, Thai League, UAE, Qatar, China, Indonesia, Malaysia), foreign slots are **preferentially assigned to the existing Key Star / Starter role slots** rather than adding an extra flat bonus. This keeps the 26-man squad average anchored at `clubBaseOverall` while naturally giving foreign signings `+2` to `+5` OVR over domestic teammates.
     - **Foreign Ceiling:** `min(clubPullCeiling, countryCeiling(nationalityCountry) + 5)`. A Brazilian/French import at Al-Hilal (`clubPullCeiling = 85`) or Nam Định (`68`) is never crushed by the *host* country's FIFA rank, while an import from a rank-180 nation still respects their own nation's realistic ceiling (`+5` standout margin).
   - **Naturalized Player Placement & Ceiling (`naturalized === true`):**
     - Treated like foreign-born recruits for ceiling (`min(clubPullCeiling, countryCeiling(birthCountry) + 5)`) and preferential Starter/Key Star slot placement when `clubCountry.strength <= 2`, reflecting real-world naturalizations (e.g., Brazilian-born Vietnam or Dutch-born Indonesia internationals).
   - **Domestic Player Ceiling:**
     - Capped by `countryCeiling(clubCountry)`, with a rare "national icon" allowance (`4%` chance for a domestic Key Star to exceed `countryCeiling` by `+3..+5`).
   - **Season 1 Hard Bounds:** Generated Season 1 players are floored at `30` and capped at `94` (`95` only when `club.reputation >= 96` and the rare generational roll triggers).

4. **Senior Player `potential` Generation (`seniorPotentialFor`)** *(builder-check call)*:
   - Anchored to club & country tier so ~50,000+ Season 1 senior U23 players do not cause multi-season global inflation:
   - `maxGrowth = age <= 20 ? 15 : age <= 23 ? 10 : age <= 26 ? 5 : age <= 29 ? 2 : 0`.
   - Soft potential ceiling = `min(94, max(overall + 1, Math.round(clubBaseOverall(club.reputation) + 10 + (nationalityCountry.strength - 3) * 1.5)))`.
   - **Rare Generational Talent Tail:** For young senior stars (`age <= 22`, `club.reputation >= 85`, `overall >= 76`), a `2.5%` chance grants generational potential in `95–99`, allowing rare `95–99` peak players to emerge naturally across Seasons 2–6.
   - Clamped to `[overall, 99]`.

5. **Zero-Centered Position Profiles & Sub-Position Flavor:**
   - Keep `OVERALL_WEIGHTS` in `src/domain/ratings.ts` unchanged.
   - Add fine-grained **sub-position attribute offsets** (e.g., `CB` higher defending/physical; `LB`/`RB` higher pace/passing; `DM` higher defending/physical; `CM` balanced passing/dribbling; `AM` higher dribbling/passing/shooting; `LW`/`RW` higher pace/dribbling; `ST` higher shooting/physical; `GK` high goalkeeping).
   - **Exact OVR Alignment Step:** After applying sub-position offsets, national attribute bias (`getCountryAttributeBias`), age shaping, and individual Gaussian-like noise (`rng.int(-3, 3) + rng.int(-2, 2)`), compute `delta = targetOvr - calculateOverall(attrs, group)` and shift the group's weighted attributes smoothly by `delta` (clamping all attributes to `[30, 99]`).
   - Result: **zero systematic OVR gap between GK, DEF, MID, and FWD** (`|mean(GK) - mean(MID)| <= 1.0`), realistic EA FC-style attribute distributions per sub-position, and guaranteed `OVR ∈ [30, 99]`.

### 5.4 U19 Squads, Annual Youth Intake & Potential

1. **U19 Squad (`generateYouthSquad`, age 15–19):**
   - `u19Base = clamp(clubBaseOverall(club.reputation) - 14, 30, 72)`.
   - Role spread inside U19: top 3 academy stars (`+4..+8`), core U19 (`-2..+3`), younger U15–U17 (`-6..-1`), clamped to `[30, 76]` (so a top European academy has 17–19yo gems at `66–75` OVR, while small nations have `30–40` OVR).
   - **Academy Potential (`youthPotentialFor`):**
     - Scales with `clubBaseOverall(club.reputation)` + country football strength bonus (`(country.strength - 3) * 2.5`) + individual talent roll (`-4` to `+10`).
     - Rare wonderkid tail: `3%` chance of `+8..+14` potential (allows an occasional breakout talent from mid/smaller academies, and rare `93–98` generational talents at top academies).
     - Clamped to `[max(overall + 3, 38), 99]` (soft-capped by `domesticCeiling + 6` for non-wonderkids, so San Marino U19 typically has `40–58` potential rather than `65–94`).
2. **Annual Youth Intake (`generateYouthPlayer`, age 15–18):**
   - Uses the exact same `clubBaseOverall`-anchored formula (no more hardcoded `base = 40..50` and `potential = 70..95`), keeping Arsenal/La Masia intakes `58–70` OVR (`74–94` potential, rare `95–98`) and low-rep developing clubs `32–46` OVR (`42–62` potential, rare `68+`).

### 5.5 Annual Player Development (`developPlayers` in `src/sim/season/lifecycle.ts`)

- Update bounds: `MIN_ATTRIBUTE = 30`, `MAX_ATTRIBUTE = 99`, `MAX_POTENTIAL = 99`.
- **Dynamic Potential Step (runs before performance attribute gain, preserving the `lifecycle.test.ts` invariant that attribute gains never exceed `attributes.potential - overall`):** *(builder-check call)*
  - Remove the unconditional `potential += rng.int(0, 2)` for all U23 players.
  - If `performance > 0`:
    - `age <= 23`: `attributes.potential = Math.min(MAX_POTENTIAL, attributes.potential + rng.int(1, 2))` (dynamic breakout).
    - `age 24–28` and `overall >= 88`: `25%` chance `attributes.potential = Math.min(MAX_POTENTIAL, attributes.potential + 1)` (allows world-class prime performers to unlock `95–99` peak).
  - If `performance < 0` and `age <= 23`: `attributes.potential = Math.max(overall, attributes.potential - 1)`.
- **Youth Growth (`age <= 23`):**
  - Growth proportional to `potential - overall` (stronger growth when `overall < potential`, tapering to 0 at `potential`).
- **Prime (`age 24–29`):**
  - If `overall < potential`, modest convergence (`+0..+1`) toward `potential`; otherwise stability variance (`-1..+1` centered at `0`).
- **Decline (`age >= 30`):**
  - Goalkeepers hold peak longer (decline starts at `age >= 33` instead of `30`).
  - Outfield `30–32`: `pace/physical` `-1..-2`, technical `0..+1` (net gentle decline).
  - Outfield `33–35`: `pace/physical` `-2..-3`, technical `-1..0`.
  - `36+` (all positions): `pace/physical` `-2..-4`, technical/GK `-1..-2`.
- **Performance Adjustment:** Unchanged contract — positive performance gain is capped at `Math.max(0, attributes.potential - getOverallRating(player))`.
- All attributes clamped to `[30, 99]`.

### 5.6 Transfer Market, Loans, Staff & Valuation Alignment *(builder-check call)*

- **`src/sim/transfers/playerFit.ts`:** Use `expectedReputationForOverall(rating + 4 + formBonus)`.
- **`src/sim/transfers/ai.ts`:**
  - `minimumDestinationReputation`: compute `abilityFloor = expectedReputationForOverall(rating) - MAX_PLAYER_REPUTATION_GAP` instead of comparing raw `rating - 12` to raw `reputation` (fixes `rep 25–40` clubs being blocked from signing their own tier of players).
  - `loanFitWeight`: compare `Math.abs(expectedReputationForOverall(overall) - borrower.reputation) / 45` instead of raw `overall - borrower.reputation`.
- **`src/sim/season/offseason.ts` (`fillSquadsFromFreeAgents`):** Compare `expectedReputationForOverall(rating) > club.reputation + MAX_PLAYER_REPUTATION_GAP` so low-rep clubs can sign tier-appropriate free agents.
- **`src/sim/generation/staff.ts`:** Remove the redundant `tier === 2 ? -5 : 0` coach penalty now that Tier 2 strength is encoded in `club.reputation`.
- **`src/sim/transfers/ai.test.ts`:** Update fixtures hardcoded to the old `26 + 0.53 * rep` curve to match `18 + 0.68 * rep`.
- **`src/sim/generation/players.ts` (`calculateValue`):** Verify market values remain realistic under the new OVR curve (especially preserving developing-nation test expectations like Fiji/V-League club valuations and top-club €80M–€180M star valuations). Adjust the valuation baseline/exponent only if verification shows drift.

---

## 6. Verification & What Is Left to the Builder

### Verification Criteria
1. **Seed Data Audit:** Automated test verifying across all 317 leagues / 3,271 clubs:
   - Every club `reputation ∈ [25, 99]`, every Tier-2 club `<= 79`.
   - In all 106 countries with Tier 2, `avgRep(Tier 1) > avgRep(Tier 2)` by at least 5 points.
   - Real-world cross-league ordering holds (e.g., EPL > Championship > V-League 1 > V-League 2; Portugal/Netherlands > Poland; Saudi Pro League / Brazil Serie A / Argentina > Thai League 1 > San Marino).
2. **Player & Team OVR Statistical Audit:** Automated tests across representative clubs and full world generation verifying:
   - All player OVRs and attributes ∈ `[30, 99]`.
   - Position parity (`GK`, `DEF`, `MID`, `FWD` mean OVR within `±1.5` at the same club).
   - Squad hierarchy (top 3 players significantly higher than bottom 6; Starting XI avg > 26-man squad avg).
   - Foreign vs. domestic differentiation in emerging leagues (e.g., Saudi Pro League / V-League stars not crushed by host FIFA rank).
   - U19 / youth potential scales with club & country tier (Arsenal U19 potential >> San Marino U19 potential).
   - Multi-season `developPlayers` stability (no runaway inflation over 5 simulated seasons; rare peak stars can approach `95–99`; aging players decline smoothly down to floor `30`).
   - National team average OVR ordering (Spain/Argentina/France/England/Brazil > Japan/Morocco/Croatia > Thailand/Vietnam > San Marino).
3. **Full Test Suite:** Update legacy formula/golden tests (`players.test.ts`, `simulationGolden.test.ts`) and ensure the entire `vitest` suite + TypeScript build passes cleanly.

### Left to the Builder
- Exact numeric tuning of individual league `[targetMin, targetMax]` entries in `scripts/calibrateClubReputations.mjs` (within the tier table and ordering invariants in Section 5.1–5.2).
- Exact sub-position offset matrices (`CB`, `LB`/`RB`, `DM`, `CM`, `AM`, `LW`/`RW`, `ST`, `GK`) so long as zero-centered OVR parity holds.
- Updating `GOLDEN_HASH` and `GOLDEN_BYTES` in `src/test/simulationGolden.test.ts` after all calibration and tests pass.
