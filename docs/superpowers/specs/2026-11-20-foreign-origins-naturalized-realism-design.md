# Design: Foreign Origin Diversity, Curated Non-League Nations & Naturalized Player Realism

**Date:** 2026-11-20  
**Scope:** Small-to-medium targeted refinement of player/origin generation and curated name pools.

---

## 1. Intent & Goals

Improve global realism in player nationalities across all 1,210 clubs (82 domestic-league nations) using FIFA rankings:

1. **Higher visibility for less-popular nations abroad** — mid-tier and lower-tier clubs should noticeably recruit from mid/lower-ranked nations (both inside and outside FIFA Top 100) rather than overwhelmingly concentrating in FIFA Top 10–30.
2. **Strict FIFA-ranking realism at top clubs** — `elite` (`rep >= 85`, e.g., Bayern Munich) and `strong` (`rep 75–84`) clubs must strictly exclude outside-top-100 nations (`0%` probability, removing the legacy `0.01%` tail) so undeveloped football nations (e.g., Fiji #148) never appear at elite clubs.
3. **20% non-league foreign players at mid & lower clubs** — add a curated set of **46 notable non-league FIFA nations** with authentic name pools and allocate **20%** of foreign origin weight at `mid` (`rep 60–74`) and `lower` (`rep < 60`) clubs to countries without a domestic league.
4. **Balanced naturalized players across domestic & foreign leagues** — naturalized players should appear in **~30–40% of clubs** overall (leaving **60–70% of clubs with 0 naturalized players** — never guaranteeing "at least 1 per club"). Mid-tier clubs that roll naturalized carry **3–5** naturalized players; other tiers carry **1–3** (including developing domestic clubs with `rep < 50`, which previously had `0%`).

## 2. Anti-Goals & Constraints

- **Anti-goal:** Never guarantee ≥ 1 naturalized player per club or flood squads with naturalized players.
- **Anti-goal:** Never allow outside-top-100 nations (`fifaRank > 100`) to spawn at `elite` or `strong` clubs.
- **Anti-goal:** Do not add placeholder/copied name pools for all 129 non-league countries — stick to the user-selected **46 curated notable nations** with culturally authentic `firstNames`/`lastNames` (≥ 24 each).
- **Performance constraint:** Keep `WeakMap` memoization in `foreignOriginChoices` so `createNewGame` stays < 2.5s and `advanceWeek` stays < 1.5s.

## 3. Approaches Considered

- **Approach A (Selected): Explicit League-Status Tagging + Tier-Calibrated FIFA Buckets.**  
  Add 46 curated non-league nations to `name-pools.json` (total 128 pools), pass dynamic `leagueCountryIds` into `foreignOriginChoices` (defaulting to the 82 seeded league nations when omitted), and enforce exact tier buckets (0% outside-top-100 for `elite`/`strong`; exact 20% non-league + 80% league split with flattened FIFA rank curves for `mid`/`lower`).
  - *Why chosen:* Guarantees the exact 20% non-league share across every confederation (including CONMEBOL, where 10/10 confederation members already have leagues) and automatically adapts when users create custom leagues in the World Editor.
- **Approach B (Rejected): Unified Weighted Pool without League/Non-League Split.**  
  Simpler signature, but non-league foreign share drifts unpredictably by confederation (too high in UEFA, near 0% in CONMEBOL) and cannot reliably target 20%.

## 4. Detailed Specification

### 4.1 Curated 46 Non-League Nations (`src/data/seed/name-pools.json`)
Total name pools expand from **82** to **128** (+46 curated non-league nations, 24 Top-100 + 22 Outside-100):

- **UEFA (16):** Wales (`wal`, #39), Slovakia (`svk`, #45), Slovenia (`svn`, #52), Ireland (`irl`, #56), Bosnia and Herzegovina (`bih`, #57), Northern Ireland (`nir`, #58), Albania (`alb`, #66), North Macedonia (`mkd`, #71), Iceland (`isl`, #73), Georgia (`geo`, #74), Finland (`fin`, #75), Montenegro (`mne`, #79), Bulgaria (`bul`, #90), Armenia (`arm`, #107), Kazakhstan (`kaz`, #117), Estonia (`est`, #122).
- **CAF (12):** Burkina Faso (`bfa`, #62), Cape Verde (`cpv`, #68), Guinea (`gui`, #82), Gabon (`gab`, #85), Uganda (`uga`, #87), Benin (`ben`, #89), Zambia (`zam`, #91), Madagascar (`mad`, #105), Gambia (`gam`, #108), Kenya (`ken`, #113), Togo (`tog`, #120), Zimbabwe (`zim`, #129).
- **AFC (10):** Syria (`syr`, #86), Palestine (`ple`, #88), Bahrain (`bhr`, #97), Tajikistan (`tjk`, #100), Kyrgyzstan (`kgz`, #103), Lebanon (`lbn`, #111), Philippines (`phi`, #136), India (`ind`, #138), Singapore (`sgp`, #150), Myanmar (`mya`, #159).
- **CONCACAF (6):** Suriname (`sur`, #128), Dominican Republic (`dom`, #135), Nicaragua (`nca`, #137), Guyana (`guy`, #142), Puerto Rico (`pur`, #155), Cuba (`cub`, #163).
- **OFC (2):** Vanuatu (`van`, #161), Samoa (`sam`, #189).

### 4.2 Foreign Origin Policy (`src/sim/generation/foreignOrigins.ts`)
Add optional `leagueCountryIds?: ReadonlySet<CountryId>` to `ForeignOriginInput` (defaulting to a cached set of the 82 seeded league country IDs from `loadCompetitions()`, with live sets passed from `world.ts`, `editor.ts`, and `lifecycle.ts`).

**Tier-calibrated FIFA rank weights (`fifaRankWeightForTier(rank, tier)`):**
- `elite`: `1–10: 6.0`, `11–30: 4.5`, `31–60: 2.5`, `61–100: 1.0`, `>100: 0`
- `strong`: `1–10: 4.5`, `11–30: 4.0`, `31–60: 3.0`, `61–100: 1.8`, `>100: 0`
- `mid`: `1–10: 1.5`, `11–30: 2.2`, `31–60: 3.0`, `61–100: 2.8`, `101–150: 1.8`, `151+: 0.6`
- `lower`: `1–10: 0.4`, `11–30: 0.8`, `31–60: 1.6`, `61–100: 2.5`, `101–150: 2.8`, `151+: 2.0`

**Tier composition:**
- **`elite` (`rep >= 85`) & `strong` (`rep 75–84`):** 100% FIFA Top-100 nations (`rank <= 100`, spanning both league nations and top-100 non-league nations like Wales/Slovakia/Georgia). **0%** outside-top-100.
- **`mid` (`rep 60–74`):**
  - **80% League Nations:** 52% regional Top-100 + 14% regional Outside-100 (`rank <= 165`) + 14% global league (`rank <= 145`). Empty sub-buckets redistribute cleanly within the 80% league budget (e.g., CONMEBOL has no regional outside-100; OFC has no regional top-100 except NZL).
  - **20% Non-League Nations:** 14% regional non-league (`rank <= 165`) + 6% global non-league (`rank <= 145`). If a confederation has no qualifying regional non-league nations (e.g., CONMEBOL), the full 20% draws from global non-league (`rank <= 145`).
- **`lower` (`rep < 60`):**
  - **80% League Nations:** 62% regional league (all ranks) + 18% global league (all ranks, weighted by `lower` FIFA curve favoring ranks 61–211).
  - **20% Non-League Nations:** 14% regional non-league (all ranks) + 6% global non-league (all ranks). If regional non-league is empty (e.g., CONMEBOL), the full 20% draws from global non-league.

### 4.3 Naturalized Player Distribution (`src/sim/generation/players.ts`)
Replace single-player cap (`0 | 1`) with club-level probability + realistic count range:

| Club Tier | Senior Club Chance | Count When Triggered | % Clubs with 0 Naturalized | Youth Club Chance (Count) |
|---|---:|---:|---:|---:|
| `elite` (`rep >= 85`) | 30% | 1–2 | 70% | 15% (1) |
| `strong` (`rep 75–84`) | 35% | 1–3 | 65% | 15% (1) |
| `mid` (`rep 60–74`) | 38% | **3–5** | 62% | 15% (1–2) |
| `lower` (`rep 50–59`) | 32% | 1–3 | 68% | 10% (1) |
| `lower` (`rep < 50`) | 32% | 1–2 | 68% | 10% (1) |

- Naturalized players take their `birthCountryId` / `secondNationalityId` from the club's tier-calibrated `foreignOrigins` pool and hold `nationalityId = club.countryId`.
- Works identically across domestic leagues (including developing leagues with `rep < 50`) and foreign leagues, keeping overall clubs with naturalized players at **~34–35%** (inside 30–40%) and leaving **~65%** of clubs with `0` naturalized players.

### 4.4 Downstream & Verification Impact
- `generateReferees(240)` automatically covers all 128 name pools (`240 >= 128`) with FIFA-rank weighting.
- `seedPreCareerHistory` already handles players whose nationality has no domestic clubs by falling back to reputation-matched clubs (`Math.abs(c.reputation - (rating - 5)) <= 25`).
- Update tests (`countries.test.ts`, `foreignOrigins.test.ts`, `players.test.ts`, `referees.test.ts`, `simulationGolden.test.ts`) and verify full Vitest suite + production build.
