# Wave 6 Full 211-Nation Coverage, Global Club & Player Realism, and 5-Year Residency Naturalization

## Intent & Why

Currently, 166 of the 211 FIFA member nations have a Tier 1 domestic league, leaving 45 nations without domestic clubs. Because senior national teams require at least `MIN_NT_SQUAD` healthy players (including a goalkeeper) to be active, most of those 45 nations lack enough players to enter World Cup Qualifiers (WCQ). As a result, WCQ group sizes are uneven or drop below their intended structure (for example, CAF sits at 38 active teams, below the 40-team threshold for 10 groups; AFC sits at 34 instead of 46; CONCACAF at 24 instead of 35; OFC at 8 instead of 11).

At the same time, two global realism gaps affect all players and clubs worldwide:
1. Several lower-ranked leagues added in earlier waves (ranks 100–170) have inflated club reputations (up to 65–70, rivaling top-50 nations), and `foreignOrigins.ts` / `players.ts` do not yet factor **physicality/stamina** into international player export weights or country development into domestic vs. foreign club squad ratios.
2. Naturalized players are currently only created at world generation; foreign players who spend 5+ continuous seasons playing in another country never become eligible to naturalize during a career.

This design completes full **211/211 FIFA nation Tier 1 coverage (Wave 6)** with real logos (falling back to national federation crests), calibrates club reputations and domestic/foreign player generation globally using FIFA ranking + football development + physicality/stamina, and adds a realistic 5-year residency naturalization lifecycle rule.

## Goals

- **Complete 211/211 FIFA Tier 1 league coverage (Wave 6 — 45 new nations):**
  - **UEFA (3):** Andorra (`and`), Gibraltar (`gib`), Liechtenstein (`lie` — domestic Tier 1 competition grouping the Liechtenstein clubs that compete in the Swiss pyramid, plus Liechtenstein Football Cup).
  - **OFC (3):** American Samoa (`asa`), Cook Islands (`cok`), Tonga (`tga`).
  - **CONCACAF (11):** Saint Lucia (`lca`), Saint Vincent and the Grenadines (`vin`), Montserrat (`msr`), Aruba (`aru`), Dominica (`dma`), Cayman Islands (`cay`), Turks and Caicos Islands (`tca`), U.S. Virgin Islands (`vir`), Bahamas (`bah`), British Virgin Islands (`vgb`), Anguilla (`aia`).
  - **AFC (12):** Yemen (`yem`), Chinese Taipei (`tpe`), Cambodia (`cam`), Sri Lanka (`sri`), Laos (`lao`), Mongolia (`mng`), Bhutan (`bhu`), Macau (`mac`), Brunei (`bru`), Pakistan (`pak`), Timor-Leste (`tls`), Guam (`gum`).
  - **CAF (16):** Sudan (`sdn`), Togo (`tog`), Guinea-Bissau (`gnb`), Sierra Leone (`sle`), Burundi (`bdi`), Central African Republic (`cta`), Liberia (`lbr`), Lesotho (`les`), Eswatini (`swz`), Mauritius (`mri`), Chad (`cha`), Eritrea (`eri`), São Tomé and Príncipe (`stp`), Djibouti (`dji`), Somalia (`som`), Seychelles (`sey`).
  - Each nation receives a Tier 1 domestic league (6–12 real clubs matching real league scale) and a domestic cup, giving every active FIFA nation enough domestic players to field a senior national team in WCQ (excluding sanctioned Russia).
- **Real logos with national federation crest fallback:**
  - Fetch real league, cup, and club logos from Wikipedia/Wikimedia following the Wave 5 pipeline (`scripts/wave6/*`, `fetchWave6Logos.mjs`, `fixWave6FederationLogos.mjs`).
  - Whenever a real club or competition logo is unavailable or invalid, fall back to the country's national football federation/association crest saved to its unique `/assets/clubs/<slug>.<ext>` or `/assets/competitions/<slug>.<ext>` path and registered in `src/data/assets-manifest.json`.
- **Global club reputation calibration (all 211 nations):**
  - Apply a FIFA-rank and country-development (`strength`) calibration curve across all Tier 1 leagues so lower-ranked leagues (especially ranks 100–211 from Waves 4–5 and Wave 6) are not overpowered relative to mid/top-tier leagues, while preserving well-calibrated top and mid-tier leagues.
  - Scale `transferBudget` and `wageBudget` proportionally whenever a club's reputation is adjusted.
- **Global domestic vs. abroad player generation (`foreignOrigins.ts` & `players.ts`):**
  - Add a **physicality/stamina weight** (`physicalityWeight`) derived from `getCountryPlaystyleProfile(country).staminaDrainMultiplier` and `getCountryAttributeBias(country).physical` into `originWeight` in `foreignOrigins.ts`, applied globally to all 211 countries.
  - Make club foreign-player counts (`seniorForeignCount` / youth foreign counts) in `players.ts` reflect both `club.reputation` and the host country's football development (`country.strength` & `country.fifaRank`), so underdeveloped / low-ranked leagues rely primarily on domestic players (keeping national team pools healthy) while stronger developed leagues attract more foreign talent.
- **5-year residency naturalization during careers (`lifecycle.ts` / `offseason.ts`):**
  - Keep initial world generation of pre-naturalized players (`SENIOR_NATURALIZED` / `YOUTH_NATURALIZED` in `players.ts`) **completely unchanged**.
  - Track continuous seasons spent at clubs in a foreign country (`residencyCountryId`, `residencySeasons` on `Player`).
  - Once an un-naturalized, non-cap-tied player reaches **5 continuous seasons** in a foreign country, roll a probabilistic decision each offseason on whether they choose to naturalize for that country.

## Non-Goals

- Adding Tier 2 leagues for the 45 Wave 6 nations.
- Changing World Cup finals size (32 teams), U-20 World Cup size (24 teams), or WCQ multi-round format rules in `qualifiers.ts`.
- Changing pre-generated naturalized player rates or naming rules in `players.ts` / `names.ts`.
- Changing `SANCTIONED_COUNTRIES` (Russia remains excluded from international competitions).

## Constraints

- **Backward compatibility:** New `Player` fields (`residencyCountryId`, `residencySeasons`) must be optional so existing saved worlds load seamlessly without migration failures.
- **Deterministic simulation:** All random rolls (including residency naturalization and updated foreign origin weights) must use the seeded `Rng` passed into the simulation step — never `Math.random()`.
- **Asset integrity:** Every club and competition must have a unique local file path in `public/assets/` registered in `src/data/assets-manifest.json`, with no placeholder SVG generation when a real crest or federation crest is available.
- **Performance:** Adding ~360–420 clubs across 45 nations (~9,000–11,000 additional senior players) must stay within acceptable world generation and simulation performance budgets. Keeping microstate/small leagues at realistic 6–10 club sizes (rather than 16–20) keeps total club count lean (~2,580–2,640 total clubs).
- **Existing test suite invariants:** Update explicit seed count assertions in `src/data/clubs.test.ts` and adjust full-world foreign-share tests (`world.test.ts`, `players.test.ts`, `foreignOrigins.test.ts`) for the 211/211 world (where `nonLeagueCountries` is empty in the seeded world, and adding 45 small leagues naturally lowers the unweighted global foreign-player average), while keeping all core invariants intact (30–40% pre-naturalized club distribution, elite/strong top-100 import rule, and non-league 20% split tested via explicit `leagueCountryIds` subsets for custom World Editor worlds).

## Approaches

### Approach A (Selected): Full Wave 6 (45 Nations) + Global Seed & Engine Calibration + Residency Naturalization
- Add all 45 missing Tier 1 nations via `scripts/wave6/` (modular by confederation: `uefa.mjs`, `ofc.mjs`, `concacaf.mjs`, `afc.mjs`, `caf.mjs`), fetch real logos with federation fallback, and regenerate seed JSON + `assets-manifest.json`.
- Calibrate club reputations globally in seed data for lower-ranked leagues (ranks 100–211) so UI reputation values match actual football strength.
- Upgrade `foreignOrigins.ts` (add physicality/stamina weight) and `players.ts` (factor country development into domestic/foreign ratio) globally.
- Add 5-year residency naturalization in `src/sim/season/lifecycle.ts` hooked into offseason rollover.
- **Trade-off:** Touches seed JSONs across earlier waves (requiring test snapshot/count updates), in exchange for complete 211/211 consistency across UI, club ratings, player exports, and WCQ.

### Approach B (Rejected): Wave 6 + Engine Only, Runtime Cap Without Re-calibrating Existing Seed Reputations
- Leaves inflated Wave 4–5 reputations (e.g. rank 158–160 clubs at 65 reputation) untouched in JSON and only caps ability at runtime.
- **Rejected** because club Reputation displayed in UI would visibly contradict FIFA rankings and create a stark mismatch between Wave 4–5 and Wave 6 nations.

## Technical Design

### 1. Wave 6 Data & Asset Pipeline (`scripts/wave6/`, `scripts/expansionWave6Data.mjs`, `scripts/fetchWave6Logos.mjs`)
- Follow the exact schema established in `scripts/wave5/`:
  - Each nation entry defines `countryId`, `league` (`id`, `slug`, `name`, `shortName`, `tier: 1`, `teamCount`, `wikiTitle`, optional `wikiFile`), `cup` (`id`, `slug`, `name`, `shortName`, `teamCount`, `wikiTitle`), `federationWikiTitle` (for guaranteed crest fallback), and `clubs` (6–12 real clubs with `slug`, `name`, `shortName`, `city`, `stadium`, `capacity`, `founded`, `colors`, `reputation`, `transferBudget`, `wageBudget`, `wikiTitle`).
  - Club counts per league reflect realistic domestic scale while guaranteeing **at least 8 clubs per nation** (8–12 clubs) so `src/sim/schedule/cup.ts` (which requires `>= 8` clubs for an 8-team bracket) runs a full domestic cup for every single one of the 211 nations with zero cup-engine changes. For microstates whose real top flight has 7 clubs (e.g., Liechtenstein), include a real reserve/II team (e.g., FC Vaduz II) as the 8th club.
  - Write a seed builder script (`scripts/applyWave6.mjs`) that writes `src/data/seed/clubs/<league-slug>.json`, appends the 90 new competitions (45 leagues + 45 cups) to `src/data/seed/competitions.json`, and updates `src/data/seedData.ts` if needed (check whether `seedData.ts` uses `import.meta.glob` dynamically).
  - Run `fetchWave6Logos.mjs` (outside sandbox for Wikipedia/Wikimedia API access) to download real crests for every league, cup, and club, automatically falling back to `federationWikiTitle` crest whenever a club or competition has no valid logo on Wikipedia/Wikimedia. Verify every file is a valid PNG/SVG/JPG/WEBP and register all paths in `src/data/assets-manifest.json`.

### 2. Global Club Reputation Calibration (`scripts/calibrateReputations.mjs`)
- Establish a **ceiling-only** Tier 1 reputation cap derived from `country.fifaRank` and `country.strength` for lower-ranked nations (`fifaRank >= 95`), leaving top/mid leagues (`fifaRank < 95`) and already-calibrated lower leagues below the ceiling (such as Fiji `27–39` or Solomon Islands `34–43`) completely untouched:
  - Base ceiling by `fifaRank` (`strength === 1`):
    - Rank 95–125: ceiling `56` (band `40–56`)
    - Rank 126–155: ceiling `48` (band `34–48`)
    - Rank 156–185: ceiling `42` (band `29–42`)
    - Rank 186–211: ceiling `36` (band `25–36`)
  - Development bonus: nations with `country.strength >= 2` receive `+6` to their ceiling (e.g., established domestic leagues in ranks 95–155 cap at `54–62` rather than `48–56`).
- Only leagues whose `maxRep` exceeds their computed ceiling are linearly rescaled downward (preserving relative club ordering and minimum reputation `>= 25`), and `transferBudget` / `wageBudget` scale smoothly with the reputation ratio.
- All 45 Wave 6 nations are authored directly inside these bands.

### 3. Global Player Generation & Foreign Origins (`src/sim/generation/foreignOrigins.ts`, `src/sim/generation/players.ts`)
- **`foreignOrigins.ts` — Physicality/Stamina Weight:**
  - Export `physicalityWeight(country: Country): number` using `getCountryPlaystyleProfile(country).staminaDrainMultiplier` (lower drain = higher endurance, range ~0.84–1.07) and `getCountryAttributeBias(country).physical` (range -3 to +4):
    - `enduranceFactor = clamp(1 + (1.0 - staminaDrainMultiplier) * 1.6, 0.82, 1.30)`
    - `physicalFactor = clamp(1 + physicalBias * 0.04, 0.86, 1.20)`
    - `physicalityWeight = enduranceFactor * physicalFactor` (smooth ~0.75–1.50 multiplier).
  - Multiply into `originWeight(country, tier)`:
    `fifaRankWeight(country.fifaRank, tier) * developmentWeight(country.strength) * clubFit(tier, country.strength) * physicalityWeight(country)`.
  - Effect: Physically strong, high-endurance nations (e.g., CAF, CONCACAF, physical UEFA/AFC nations) export proportionally more players abroad across all recruitment tiers, while keeping existing tier rank cutoffs (elite/strong strictly top-100) intact.
- **`players.ts` — Country-Aware Domestic vs. Foreign Balance:**
  - In `generateSquad`, compute `seniorForeignCount` using `club.reputation` **and** `clubCountry` development (`clubCountry.strength` & `clubCountry.fifaRank`):
    - Keep `elite` (rep ≥ 85), `strong` (rep 75–84), `mid` (rep 60–74), and `lower` (rep 50–59) within their documented test ranges.
    - For `rep < 50`: if `clubCountry.strength <= 1` and `(clubCountry.fifaRank ?? 211) > 160`, cap foreign players to `rng.int(0, 1)` (mostly domestic squad, guaranteeing strong domestic talent pools for small-nation national teams); otherwise `rng.int(0, 2)`.
  - Keep `SENIOR_NATURALIZED` / `YOUTH_NATURALIZED` generation completely unchanged.

### 4. 5-Year Residency Naturalization (`src/domain/types.ts`, `src/sim/season/lifecycle.ts`, `src/sim/season/offseason.ts`)
- **Data Model (`src/domain/types.ts`):**
  - Add two optional fields to `Player`:
    - `residencyCountryId?: CountryId;`
    - `residencySeasons?: number;`
  - **Initial Seeding (`src/sim/generation/history.ts`):** When `seedPreCareerHistory` generates prior seasons at a foreign player's current club, initialize `residencyCountryId = club.countryId` and `residencySeasons = Math.min(4, consecutiveSeasonsInHostCountry)` for non-naturalized foreign players so residency naturalizations can begin occurring organically from Season 1–2 onward instead of waiting 5 simulated seasons.
  - **Annual Evaluation (`processResidencyNaturalization(state: GameState, rng: Rng)` in `src/sim/season/lifecycle.ts`):**
    - Called once per season during season rollover in `offseason.ts` (before next season's `refreshNationalTeamSquads`).
    - For each non-retired player with a `clubId`:
      1. If `player.naturalized` or `player.capTiedCountryId`: skip (already naturalized or cap-tied in competitive senior international football).
      2. Look up `hostCountryId = state.clubs[player.clubId]?.countryId`. If missing, skip.
      3. If `hostCountryId === player.nationalityId` or `hostCountryId === player.secondNationalityId`: clear `residencyCountryId` and `residencySeasons` and continue.
      4. Update residency counter (both senior and U19 club seasons count toward continuous residency):
         - If `player.residencyCountryId === hostCountryId`: `player.residencySeasons = (player.residencySeasons ?? 0) + 1`.
         - Else: `player.residencyCountryId = hostCountryId; player.residencySeasons = 1`.
      5. Check eligibility: `player.residencySeasons >= 5` and player age `>= 21` (covers players who arrived as youths or adults and completed 5 continuous seasons in the country).
    6. Compute acceptance probability `naturalizationChance(player, homeCountry, hostCountry)`:
       - Base probability `0.25`.
       - Adjust by relative national team opportunity: if `hostCountry.fifaRank < homeCountry.fifaRank` (stronger host) or `homeCountry.fifaRank <= 30 && playerOvr < 72` (hard to break into home NT), increase chance up to `0.45`; if player is a star (`ovr >= 78`) for a top-30 home nation living in a much weaker country, reduce chance to `0.08`.
    7. If `rng.chance(chance)`:
       - `player.secondNationalityId = player.nationalityId;`
       - `player.nationalityId = hostCountryId;`
       - `player.naturalized = true;`
       - `delete player.residencyCountryId;`
       - `delete player.residencySeasons;`
       - Note: `player.birthCountryId` stays untouched, and `squads.ts` already respects `player.naturalized === true` by making them eligible **only** for their new `nationalityId`!

### 5. What's Left to the Builder
- Exact real club lists, stadiums, cities, founding years, and Wikipedia titles for the 45 Wave 6 nations (following real-world top-flight clubs).
- Exact tuning of budget scaling constants in `scripts/calibrateReputations.mjs`.
- Exact unit tests for `physicalityWeight`, `processResidencyNaturalization`, updated `clubs.test.ts` counts, and a full-world WCQ verification test confirming all 210 non-sanctioned FIFA nations activate and enter WCQ with balanced groups.

## Verification Strategy
- `npx vitest run src/data/clubs.test.ts src/data/countries.test.ts` — verify all 211 Tier 1 leagues, club counts, reputation bounds, and 100% valid local logo files + manifest entries.
- `npx vitest run src/sim/generation/foreignOrigins.test.ts src/sim/generation/players.test.ts src/sim/generation/world.test.ts` — verify physicality weight, domestic/foreign ratios, and unchanged initial naturalized rates.
- `npx vitest run src/sim/season/lifecycle.test.ts src/sim/international/squads.test.ts src/sim/international/qualifiers.test.ts` — verify 5-year residency naturalization (including cap-tied block, streak reset on country move, and random roll) and full 210-nation WCQ group balance.
- Full `npm run build` and full test suite pass.
