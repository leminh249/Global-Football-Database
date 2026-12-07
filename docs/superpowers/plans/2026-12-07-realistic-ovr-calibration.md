# Realistic EA FC / FIFA OVR & Global Club Strength Calibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recalibrate all 317 domestic leagues / 3,271 clubs and rewrite player generation, U19/youth intake, annual development, and transfer/staff alignment to a realistic EA FC / FIFA `30–99` OVR scale with deterministic seed-based randomness.

**Architecture:** Establish a single shared reputation-to-OVR mapping (`clubBaseOverall = 18 + 0.68 * rep` and its inverse `expectedReputationForOverall`) in `src/domain/ratings.ts`, recalibrate all 317 club seed files via a deterministic idempotent script (`scripts/calibrateClubReputations.mjs`) without touching schemas or budgets, then upgrade `src/sim/generation/players.ts`, `src/sim/season/lifecycle.ts`, and transfer/staff consumers to use the unified curve and multi-criteria EA FC generation rules.

**Tech Stack:** TypeScript, Vitest, Node.js (ESM script for seed calibration), Zod (unchanged schema), Vite.

**Spec:** `docs/superpowers/specs/2026-12-07-realistic-ovr-calibration-design.md`

## Global Constraints

- **No schema or budget changes:** `src/domain/schema.ts`, `transferBudget`, `wageBudget`, club counts (3,271), league counts (317), squad sizes (26 senior + 23 U19), and `OVERALL_WEIGHTS` in `src/domain/ratings.ts` remain unchanged.
- **Club reputation bounds:** Every club `reputation ∈ [25, 99]`; every Tier 2 club `reputation ∈ [25, 79]`; in every country with Tier 2, `avgRep(Tier 1) > avgRep(Tier 2)` by at least 5 points.
- **EA FC `30–99` scale:** All generated and developed player attributes and OVRs stay strictly within `[30, 99]`. Season 1 players cap at `94` (`95` only for rare generational roll at `reputation >= 96`); `95–99` emerges rarely through peak development.
- **No strong-nation floor:** Country strength and FIFA rank only inform ceilings and flavor biases — never a minimum OVR floor (e.g., Brazilian players at lower-tier or developing clubs naturally generate in the 70s, 60s, 50s, or lower).
- **Determinism:** `createNewGame(seed)` must remain 100% deterministic for identical seeds, and all 211 FIFA senior national teams must remain active.
- **Locked recruitment tier thresholds:** `getRecruitmentTier` in `src/sim/generation/foreignOrigins.ts` remains `elite >= 85`, `strong >= 75`, `mid >= 60`, `lower < 60`.

## Review Focus

1. **Low-rep club (`rep = 25..35`) transfer/free-agent lockout:** Under `18 + 0.68 * rep`, a `rep = 25` club has `clubBaseOvr = 35` (starters `~38`); comparing raw OVR against raw `reputation` blocks the club from signing players of its own tier. *(Pinned by Task 1 tests in `src/sim/transfers/ai.test.ts`.)*
2. **Tier 1 / Tier 2 inversion & intra-league tie drift during batch calibration:** Re-scaling 317 league JSON files could accidentally invert a Tier 2 league above Tier 1 or push a Tier 2 club above `79`. *(Pinned by Task 2 tests in `src/data/clubCalibration.test.ts`.)*
3. **Strong-nation player at a weak/developing club:** A Brazilian/Spanish/French player playing in a low-rep or Tier 2 club must NOT be artificially elevated above their club's level (must naturally land in 50s/60s/70s), while a foreign star from Brazil at Al-Hilal or Nam Định must NOT be crushed by the host country's FIFA rank. *(Pinned by Task 3 tests in `src/sim/generation/players.test.ts`.)*
4. **San Marino / micro-nation youth potential inflation:** U19 and annual youth intakes at low-rep clubs must produce realistic low-to-mid potentials (not `70–95`) while keeping a small wonderkid tail. *(Pinned by Task 4 tests in `src/sim/generation/players.test.ts`.)*
5. **Multi-season global OVR drift & `lifecycle.test.ts` potential cap:** Running 5 seasons of `developPlayers` must neither inflate average OVR uncontrollably nor violate the existing `lifecycle.test.ts` invariant that performance gains never exceed `attributes.potential - overall`. *(Pinned by Task 5 tests in `src/sim/season/lifecycle.test.ts`.)*

---

## File Structure

| File | Responsibility |
|---|---|
| `src/domain/ratings.ts` | Export shared `clubBaseOverall(reputation)` and `expectedReputationForOverall(overall)` helpers. |
| `src/sim/transfers/playerFit.ts` | Compute `maxReputation` via `expectedReputationForOverall`. |
| `src/sim/transfers/ai.ts` | Align `minimumDestinationReputation` and `loanFitWeight` to `expectedReputationForOverall`. |
| `src/sim/season/offseason.ts` | Align `fillSquadsFromFreeAgents` rating ceiling check to `expectedReputationForOverall`. |
| `src/sim/generation/staff.ts` | Remove redundant `tier === 2 ? -5 : 0` coach penalty. |
| `scripts/calibrateClubReputations.mjs` | Deterministic, idempotent calibration script for all 317 league JSON files (`3,271` clubs). |
| `src/data/seed/clubs/*.json` | Calibrated `reputation` values across all 317 domestic leagues. |
| `src/data/clubCalibration.test.ts` | Automated global audit of all 317 leagues / 3,271 clubs. |
| `src/sim/generation/players.ts` | EA FC `30–99` multi-criteria senior, U19, and youth intake generation. |
| `src/sim/season/lifecycle.ts` | EA FC `30–99` `developPlayers` with dynamic potential, peak convergence, and GK/outfield decline curves. |
| `src/sim/generation/players.test.ts`, `src/sim/season/lifecycle.test.ts`, `src/sim/transfers/ai.test.ts`, `src/sim/generation/world.test.ts`, `src/test/simulationGolden.test.ts` | Updated & new unit, integration, full-world calibration, and golden master tests. |

---

### Task 1: Shared OVR-Reputation Curve & Downstream Transfer/Staff Alignment

**Files:**
- Modify: `src/domain/ratings.ts`
- Modify: `src/sim/transfers/playerFit.ts:24-26`
- Modify: `src/sim/transfers/ai.ts:255-315`
- Modify: `src/sim/season/offseason.ts:280-310`
- Modify: `src/sim/generation/staff.ts:340-355`
- Test: `src/domain/ratings.test.ts`, `src/sim/transfers/ai.test.ts`, `src/sim/generation/staff.test.ts`

**Interfaces:**
- Produces (from `src/domain/ratings.ts`):
  - `export function clubBaseOverall(reputation: number): number` — returns `18 + reputation * 0.68`.
  - `export function expectedReputationForOverall(overall: number): number` — returns `(overall - 18) / 0.68`.
- Consumes: `getOverallRating` from `src/domain/ratings.ts`, `MAX_PLAYER_REPUTATION_GAP` from `src/sim/transfers/ai.ts`.

- [ ] **Step 1: Write failing tests for `clubBaseOverall`, `expectedReputationForOverall`, and rep-25 transfer eligibility**

In `src/domain/ratings.test.ts`, add:
```ts
it('maps club reputation to EA FC base OVR and inverts cleanly', () => {
  expect(clubBaseOverall(25)).toBeCloseTo(35, 5);
  expect(clubBaseOverall(60)).toBeCloseTo(58.8, 5);
  expect(clubBaseOverall(98)).toBeCloseTo(84.64, 5);
  for (const rep of [25, 45, 65, 80, 98]) {
    expect(expectedReputationForOverall(clubBaseOverall(rep))).toBeCloseTo(rep, 5);
  }
});
```
In `src/sim/transfers/ai.test.ts`, add a test verifying that a `reputation = 25` club can sign a `38`-OVR free agent (`expectedReputationForOverall(38) ≈ 29.4 <= 25 + 12`) and that `playerFit.ts` matches `expectedReputationForOverall(rating + 4 + formBonus)`. Update existing `ai.test.ts` fixtures around lines 499–606 whose hardcoded `rating`/`reputation` pairs relied on the old `26 + 0.53 * rep` curve to test the exact same boundary behavior against `18 + 0.68 * rep`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/domain/ratings.test.ts src/sim/transfers/ai.test.ts`
Expected: FAIL (`clubBaseOverall` not exported / transfer eligibility assertions fail).

- [ ] **Step 3: Implement shared helpers and align consumers**

1. In `src/domain/ratings.ts`, export `clubBaseOverall(reputation: number): number` (`18 + reputation * 0.68`) and `expectedReputationForOverall(overall: number): number` (`(overall - 18) / 0.68`).
2. In `src/sim/transfers/playerFit.ts`, replace `(rating + 4 + formBonus - 26) / 0.53` with `expectedReputationForOverall(rating + 4 + formBonus)`.
3. In `src/sim/transfers/ai.ts`:
   - In `minimumDestinationReputation`, replace `const abilityFloor = rating - MAX_PLAYER_REPUTATION_GAP;` with `const abilityFloor = expectedReputationForOverall(rating) - MAX_PLAYER_REPUTATION_GAP;`.
   - In `loanFitWeight`, compare `Math.abs(expectedReputationForOverall(overall) - borrower.reputation) / 45` instead of `Math.abs(overall - borrower.reputation) / 45`.
4. In `src/sim/season/offseason.ts` (`fillSquadsFromFreeAgents`), replace raw `rating > club.reputation + MAX_PLAYER_REPUTATION_GAP` checks with `expectedReputationForOverall(rating) > club.reputation + MAX_PLAYER_REPUTATION_GAP`.
5. In `src/sim/generation/staff.ts` (around line 347), remove the flat `- (club.tier === 2 ? 5 : 0)` penalty so Tier 2 coach ability derives directly from calibrated `club.reputation`.

- [ ] **Step 4: Run targeted tests**

Run: `npx vitest run src/domain/ratings.test.ts src/sim/transfers/ai.test.ts src/sim/season/offseason.test.ts src/sim/generation/staff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/ratings.ts src/domain/ratings.test.ts src/sim/transfers/playerFit.ts src/sim/transfers/ai.ts src/sim/transfers/ai.test.ts src/sim/season/offseason.ts src/sim/generation/staff.ts
git commit -m "feat: add shared EA FC reputation-OVR curve and align transfers and staff"
```

---

### Task 2: Global Calibration of All 317 Leagues & 3,271 Clubs

**Files:**
- Create: `scripts/calibrateClubReputations.mjs`
- Create: `src/data/clubCalibration.test.ts`
- Modify: `src/data/seed/clubs/*.json` (all 317 league files)

**Interfaces:**
- Consumes: `src/data/seed/countries.json`, `src/data/seed/competitions.json`, `src/data/seed/clubs/*.json`, `loadClubs` / `loadCompetitions` / `loadCountries` from `src/data/seedData.ts`.
- Produces: Calibrated `reputation` on all 3,271 clubs in `src/data/seed/clubs/*.json` satisfying all bounds and real-world cross-league/intra-country ordering invariants.

- [ ] **Step 1: Write failing global league & club calibration audit tests**

Create `src/data/clubCalibration.test.ts` verifying:
1. Every club `reputation` is an integer in `[25, 99]`, and every Tier 2 club `reputation <= 79`.
2. In **every one** of the 106 countries with both Tier 1 and Tier 2 leagues, `avgRep(Tier 1) >= avgRep(Tier 2) + 5` and `maxRep(Tier 2) <= minRep(Tier 1) + 4`.
3. Cross-league real-world hierarchy holds (by average reputation):
   - Top 5 Europe: `eng-premier-league > esp-la-liga, ger-bundesliga, ita-serie-a, fra-ligue-1` (with EPL avg `80..86`, other Top 4 avg `75..81`).
   - Strong Tier 2 vs developing Tier 1: `eng-championship` (`68..73`) > `tha-thai-league-1`, `vie-v-league-1`, `idn-liga-1`, `ksa-first-division`, `kor-k-league-2`, `usa-usl-championship`.
   - European mid-tier ordering: `por-primeira-liga`, `ned-eredivisie`, `bel-pro-league` > `pol-ekstraklasa`, `swe-allsvenskan`.
   - Americas & AFC/CAF ordering: `bra-serie-a` (`72..77`) > `arg-primera-division` (`70..75`); `ksa-pro-league` (`69..75`, top club `>= 84`) & `jpn-j1-league` (`65..70`) & `kor-k-league-1` (`64..69`) > `tha-thai-league-1` (`58..63`) > `vie-v-league-1` (`52..57`) > `vie-v-league-2` (`44..49`) > `smr-campionato` (`26..33`).
   - Marquee powerhouses: Real Madrid / Man City / Bayern / Arsenal / PSG `>= 93`; Al-Hilal `>= 84`; JDT `>= 64` (ahead of mid Malaysia `~52`); Buriram United `>= 65`; Nam Định / Hà Nội / CAHN `57..61`.

- [ ] **Step 2: Run audit test to confirm current seed data fails**

Run: `npx vitest run src/data/clubCalibration.test.ts`
Expected: FAIL (multiple cross-league and V-League Tier 1/2 inversions).

- [ ] **Step 3: Create and run `scripts/calibrateClubReputations.mjs`**

Implement `scripts/calibrateClubReputations.mjs` with:
1. **Explicit Tier-1 benchmark table** (`[minRep, maxRep, curve]`) for ~80 major/notable leagues across all 6 confederations (all UEFA top 30+, all 10 CONMEBOL, top CONCACAF, top 20 AFC including Saudi/Japan/Korea/Iran/Qatar/UAE/Australia/China/Uzbek/Thailand/Vietnam/Indonesia/Malaysia/India, top 15 CAF including Egypt/Morocco/South Africa/Tunisia/Algeria/Nigeria/Senegal/Ivory Coast/Cameroon/Ghana/DR Congo, and OFC New Zealand).
2. **Formulaic Tier-1 fallback** for the remaining ~130 smaller nations using `country.fifaRank`, `country.strength`, and confederation league-professionalization factor (`UEFA: 1.0`, `CONMEBOL: 0.96`, `AFC: 0.92`, `CONCACAF: 0.90`, `CAF: 0.86`, `OFC: 0.80`), clamped to `[25, 62]` with a `6–11` point intra-league spread.
3. **Explicit Tier-2 benchmarks** for major second divisions (`eng-championship: [66, 76]`, `ger-2-bundesliga: [61, 70]`, `esp-laliga-hypermotion: [61, 70]`, `ita-serie-b: [60, 69]`, `fra-ligue-2: [57, 66]`, `bra-serie-b: [60, 68]`, `arg-primera-nacional: [57, 65]`, `ned-eerste-divisie: [55, 63]`, `por-liga-portugal-2: [55, 63]`, `tur-1-lig: [55, 63]`, `jpn-j2-league: [55, 62]`, `kor-k-league-2: [54, 61]`, `ksa-first-division: [54, 62]`, `usa-usl-championship: [55, 62]`, `mex-liga-expansion: [55, 62]`, `vie-v-league-2: [43, 49]`, `tha-thai-league-2: [48, 54]`, `idn-liga-2: [46, 52]`, `mas-a1-league: [42, 48]`), plus automatic Tier-2 derivation for all remaining second divisions (`t2Max = min(79, t1Min + 2)`, `t2Min = max(25, min(t2Max - 5, t1Min - 9))`) enforcing `avg(T2) <= avg(T1) - 6`.
4. **Intra-league rank preservation:** Sort clubs by existing `(reputation desc, wageBudget desc, id asc)` and project onto `[minRep, maxRep]` using optional power curve (`t ** curve`) for top-heavy leagues, then apply explicit club overrides for marquee real-world outliers (e.g., Real Madrid `98`, Man City `97`, Bayern `97`, Arsenal `96`, Liverpool `96`, Barcelona `95`, PSG `95`, Inter `94`, Al-Hilal `85`, Al-Nassr `83`, Flamengo `84`, Palmeiras `84`, Benfica `85`, Porto `84`, Ajax `83`, PSV `84`, Celtic `77`, Rangers `76`, Al Ahly `76`, Mamelodi Sundowns `73`, Buriram United `66`, JDT `65`, Nam Định `60`, Hà Nội FC `59`, CAHN `59`).
5. Preserve exact JSON formatting (only `reputation` integer updated; all other fields untouched). Ensure running the script twice produces zero diff (idempotent via rank preservation + overrides).

Run: `node scripts/calibrateClubReputations.mjs` and inspect printed top-30 & selected-league summary.

- [ ] **Step 4: Verify all data tests pass**

Run: `npx vitest run src/data/clubCalibration.test.ts src/data/clubs.test.ts src/data/wave7Tier2.test.ts src/data/wave8Tier2.test.ts src/data/wave9Tier2.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/calibrateClubReputations.mjs src/data/clubCalibration.test.ts src/data/seed/clubs
git commit -m "data: calibrate club reputations across all 317 leagues to EA FC hierarchy"
```

---

### Task 3: EA FC 30–99 Multi-Criteria Senior Player Generation

**Files:**
- Modify: `src/sim/generation/players.ts`
- Test: `src/sim/generation/players.test.ts`

**Interfaces:**
- Consumes: `clubBaseOverall` from `src/domain/ratings.ts`, `getCountryAttributeBias` & `getCountryPhysiqueBias` from `src/sim/match/profiles.ts`, `foreignOriginChoices` & `getRecruitmentTier` & `naturalizedOriginChoices` from `src/sim/generation/foreignOrigins.ts`.
- Produces (from `src/sim/generation/players.ts`):
  - `generateSquad(input: PlayerGenerationInput): Player[]` (unchanged signature)
  - `countryCeiling(country: Country | undefined): number` (exported for tests & reuse)
  - `clubPullCeiling(club: Club): number` (exported for tests & reuse)

- [ ] **Step 1: Write failing tests for EA FC 30–99 senior generation**

Update `src/sim/generation/players.test.ts`:
1. Replace the old stamina-based `FIFA-rank OVR cap` describe block (lines 460–499) and update developing-nation assertions (lines 380–410) to match the new EA FC curve.
2. Add tests asserting:
   - **Strict `[30, 99]` bounds** across all attributes and OVR on elite (Real Madrid), mid (Coventry, Vissel Kobe), developing (Nam Định, JDT), and micro-nation (San Marino) clubs; Season 1 OVR `<= 95` (`<= 94` for `rep < 96`).
   - **Zero-centered position parity:** Across 25 seeds for Arsenal and Coventry, `GK`, `DEF`, `MID`, `FWD` mean OVRs stay within `±1.5` of each other.
   - **Squad role hierarchy:** Top 3 players average at least `+6` OVR above bottom 6 players; best Starting XI averages at least `+2.0` above the 26-man squad average.
   - **Age-attribute shape:** Across 30 seeds, 34–36yo outfield players have lower average `pace` than 18–20yo outfield players at the same club, while retaining higher `passing`.
   - **Sub-position flavor:** Across 30 seeds, `CB` > `LB`/`RB` in `defending`; `ST` > `LW`/`RW` in `shooting`; `LW`/`RW` > `ST` in `pace`.
   - **Foreign & naturalized differentiation in emerging leagues:** At Al-Hilal (`ksa-pro-league`) and Nam Định (`vie-v-league-1`), foreign & naturalized players average higher OVR than domestic teammates and are NOT capped by Saudi/Vietnam FIFA rank, while a foreign import from a rank-180 country still stays `<= countryCeiling(origin) + 5`.
   - **No strong-nation OVR floor:** Brazilian players generated at a `reputation = 45` club (or `reputation = 55` club) naturally produce OVRs in the 50s and 60s (never lifted by Brazil's rank 7).
   - **Tier 2 parity without `-6` penalty:** Coventry City (`eng-championship`) averages `~65–72` OVR — clearly higher than Hà Nội FC (`~55–61`) and V-League 2 (`~45–51`).
   - **Senior potential anchoring:** Senior U23 players at San Marino have far lower average potential than senior U23 players at Real Madrid; rare generational senior prospects (`age <= 22`, `rep >= 85`) can spawn `95–99` potential.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/sim/generation/players.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement EA FC 30–99 multi-criteria senior generation in `src/sim/generation/players.ts`**

Key changes in `src/sim/generation/players.ts`:
1. Remove `tierPenalty = club.tier === 2 ? 6 : 0` and replace `reputationBase` with `clubBaseOverall(club.reputation)`.
2. Implement `countryCeiling(country)` from `fifaRank` (1 → 95, 20 → 89, 50 → 82, 100 → 71, 150 → 60, 211 → 48) + `strength` offset (`5: +2, 4: +1, 1: -2`), clamped to `[46, 95]` — removing `staminaDrainMultiplier`.
3. Implement `clubPullCeiling(club)` = `clamp(Math.round(clubBaseOverall(club.reputation) + 9), 42, 94)`.
4. Assign 26 squad roles (`3 key`, `8 starter`, `9 rotation`, `6 backup`) distributed across `GK/DEF/MID/FWD` (e.g., GK: 1 starter, 1 rotation, 1 backup — or occasional key GK; DEF/MID/FWD each get 1 key, 2–3 starters, 2–3 rotation, 1–2 backups; shuffled within each group).
5. When `clubCountry.strength <= 2`, preferentially place foreign and naturalized slots into `key` and `starter` slots (preserving exact foreign/naturalized counts required by `foreignOrigins` tests!).
6. Implement role-informed age sampling (`key`: mostly 22–31 with rare wonderkid/veteran; `starter`: 21–32; `rotation`: 20–33; `backup`: bimodal 18–22 prospects / 29–36 veterans) and pre-centering age attribute offsets (`<=20`, `32-33`, `34-36`).
7. Add sub-position attribute offset profiles (`GK`, `CB`, `LB`/`RB`, `DM`, `CM`, `AM`, `LW`/`RW`, `ST`) and exact post-noise OVR alignment shifting weighted attributes by `delta = targetOvr - calculateOverall(attrs, group)`, clamping all attributes to `[30, 99]` (non-GK `goalkeeping` in `[30, 42]` so min attribute is strictly `30`).
8. Apply ceilings per player origin:
   - Foreign: `min(clubPullCeiling, countryCeiling(nationalityCountry) + 5)`
   - Naturalized: `min(clubPullCeiling, countryCeiling(birthCountry) + 5)`
   - Domestic: `countryCeiling(clubCountry)` (with `4%` national-icon roll `+3..+5` for domestic Key Stars)
   - Season 1 hard cap: `95` only if `club.reputation >= 96` and rare generational roll, else `94`; floor `30`.
9. Implement anchored `seniorPotentialFor(overall, age, club, nationalityCountry, rng)` with rare `95–99` generational tail for young senior stars (`age <= 22`, `club.reputation >= 85`, `overall >= 76`).
10. Verify `calculateValue` keeps Fiji/developing valuations realistic (`< 400k` avg for Rewa, `< 1.5M` max) and elite stars in realistic €80M–€180M range.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/sim/generation/players.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/generation/players.ts src/sim/generation/players.test.ts
git commit -m "feat: implement EA FC 30-99 multi-criteria senior player generation"
```

---

### Task 4: Realistic U19 Squads & Annual Youth Intake

**Files:**
- Modify: `src/sim/generation/players.ts` (`generateYouthSquad`, `generateYouthPlayer`, helper functions)
- Test: `src/sim/generation/players.test.ts`

**Interfaces:**
- Consumes: `clubBaseOverall`, `countryCeiling`, `clubPullCeiling`, sub-position alignment helper from Task 3.
- Produces: Calibrated `generateYouthSquad(input)` and `generateYouthPlayer(input)` with club- and country-anchored OVR and potential in `[30, 99]`.

- [ ] **Step 1: Write failing tests for U19 and annual youth intake calibration**

In `src/sim/generation/players.test.ts`, add tests asserting:
1. Across 15 seeds, Real Madrid / Arsenal U19 squads average significantly higher OVR (`~62–72`) and higher potential (`~76–88`) than Nam Định U19 (`~40–50` OVR, `~55–68` potential) and San Marino U19 (`~30–40` OVR, `~40–56` potential).
2. Annual `generateYouthPlayer` intake at Arsenal averages `potential >= 72`, while at a San Marino club (`rep <= 33`) averages `potential <= 60` (never flat `70–95`), while across 200 samples a rare wonderkid tail still produces occasional outliers.
3. All U19 and youth intake attributes and OVRs stay strictly within `[30, 99]`.
4. Existing regional physique/attribute intake test (`applies regional physique and attributes to new academy intakes without changing their ability tier`) and `rakiraki` salary scaling test continue to pass.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/sim/generation/players.test.ts`
Expected: FAIL (San Marino U19 / youth intake currently gets `65–94` / `70–95` potential).

- [ ] **Step 3: Implement club- & country-anchored U19 and youth intake generation**

In `src/sim/generation/players.ts`:
1. Add `youthTargetOverall(club, role, rng)` anchored to `clamp(clubBaseOverall(club.reputation) - 14, 30, 72)` with role spread (top 3 academy stars `+4..+8`, core `-2..+3`, young U15–U17 `-6..-1`, clamped `[30, 76]`).
2. Add `youthPotentialFor(overall, club, originCountry, rng)`:
   - Base center: `clubBaseOverall(club.reputation) + (originCountry.strength - 3) * 2.5 + rng.int(-4, 10)`.
   - Soft-cap for non-wonderkids: `min(94, countryCeiling(originCountry) + 6)`.
   - `3%` rare wonderkid tail: adds `rng.int(8, 14)` and relaxes soft-cap up to `99` (for elite academies `rep >= 80`, can reach `95–99`; for small academies, produces an exciting rare breakout gem).
   - Clamped to `[Math.max(overall + 3, 38), 99]`.
3. Update both `generateYouthSquad` and `generateYouthPlayer` to use `youthTargetOverall`, zero-centered sub-position attribute builder (`[30, 99]`), and `youthPotentialFor`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/sim/generation/players.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/generation/players.ts src/sim/generation/players.test.ts
git commit -m "feat: calibrate U19 squads and annual youth intake to club and country tier"
```

---

### Task 5: Multi-Season EA FC 30–99 Development (`developPlayers`)

**Files:**
- Modify: `src/sim/season/lifecycle.ts:27-30,122-182`
- Test: `src/sim/season/lifecycle.test.ts`

**Interfaces:**
- Consumes: `getOverallRating` from `src/domain/ratings.ts`, `getSeasonPerformanceChanges` from `src/sim/season/development.ts`.
- Produces: Updated `developPlayers(state, rng, players?)` maintaining `[30, 99]` attribute bounds and dynamic potential rules.

- [ ] **Step 1: Write failing tests for EA FC 30–99 progression**

In `src/sim/season/lifecycle.test.ts`, add tests verifying:
1. **Bounds `[30, 99]`:** Aging 37yo players with low stats never drop below `30`; a `94`-OVR player with `99` potential and strong seasons can develop above `95` up to `99` (never exceeding `99`).
2. **Dynamic potential without unconditional U23 inflation:** A 20yo player with `performance = 0` does NOT automatically gain potential every season; a 20yo with `performance > 0` increases `potential` (`+1..+2`, capped at `99`); a 20yo with `performance < 0` loses `1` potential (floored at current OVR).
3. **Goalkeeper longevity:** A 31yo `GK` does not suffer outfield physical decline (decline starts at `33+`), while a 31yo outfield player declines in `pace`/`physical`.
4. **5-season global stability:** Running 5 consecutive seasons of `developPlayers` over a realistic 100-player age-distributed cohort keeps average OVR stable within `±3` OVR (no runaway inflation).
5. All existing `lifecycle.test.ts` assertions (including `keeps performance gains within potential and skips retired players` and `unused` player unchanged under `constantRng(0.5)`) remain green.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/sim/season/lifecycle.test.ts`
Expected: FAIL (`MAX_ATTRIBUTE` is currently `95`, `MIN_ATTRIBUTE` is `25`, U23 unconditionally bumps potential).

- [ ] **Step 3: Implement EA FC 30–99 `developPlayers` in `src/sim/season/lifecycle.ts`**

1. Set `MIN_ATTRIBUTE = 30`, `MAX_ATTRIBUTE = 99`, `MAX_POTENTIAL = 99`.
2. Compute `performance = performanceChanges.get(player.id) ?? 0` up front.
3. Dynamic potential adjustments (applied before performance attribute gain):
   - `age <= 23 && performance > 0`: `attributes.potential = Math.min(MAX_POTENTIAL, attributes.potential + rng.int(1, 2))`.
   - `age <= 23 && performance < 0`: `attributes.potential = Math.max(overall, attributes.potential - 1)`.
   - `age >= 24 && age <= 28 && overall >= 88 && performance > 0 && rng.chance(0.25)`: `attributes.potential = Math.min(MAX_POTENTIAL, attributes.potential + 1)`.
4. Age progression:
   - `age <= 23`: grow toward `potential` proportional to `clamp((potential - overall) / 36, 0, 1)`; no unconditional potential inflation.
   - `age 24..29` (and `GK` `30..32`): stability variance `rng.int(-1, 1)` plus if `overall < potential && rng.chance(0.25)` add `+1` to primary attributes toward potential (preserves `constantRng(0.5)` test stability!).
   - Outfield `30..32`: `DECLINING_KEYS` `-rng.int(1, 2)`, `TECHNICAL_KEYS` `+rng.int(0, 1)`.
   - Outfield `33..35` / `GK` `33..35`: `DECLINING_KEYS` `-rng.int(2, 3)`, `TECHNICAL_KEYS` `-rng.int(0, 1)`.
   - `36+` (all positions): `DECLINING_KEYS` `-rng.int(2, 4)`, `TECHNICAL_KEYS` `-rng.int(1, 2)`.
5. Apply performance adjustment capped by `Math.max(0, attributes.potential - getOverallRating(player))`, clamp all attributes to `[30, 99]`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/sim/season/lifecycle.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/season/lifecycle.ts src/sim/season/lifecycle.test.ts
git commit -m "feat: calibrate multi-season player development to EA FC 30-99 curve"
```

---

### Task 6: Full-World Calibration Audit, Golden Master Update & Full Suite Verification

**Files:**
- Modify: `src/sim/generation/world.test.ts`
- Modify: `src/test/simulationGolden.test.ts`

**Interfaces:**
- Consumes: `createNewGame` from `src/sim/generation/world.ts`, `getOverallRating` from `src/domain/ratings.ts`.
- Produces: Updated full-world assertions and fresh verified golden snapshot hash.

- [ ] **Step 1: Update `src/sim/generation/world.test.ts` & add full-world EA FC calibration audit**

1. Update global foreign-share lower bounds (lines 292–295) to reflect realistic calibrated developing-league reputations (Tier 1 `>= 0.08`, Tier 2 `>= 0.06`).
2. Add an audit test inside `world.test.ts` (reusing the full 3,271-club `createNewGame` world to avoid extra slow world generation!) verifying:
   - Every single one of the 160,279 players has OVR and all attributes in `[30, 99]`.
   - Representative club average OVR ordering: Real Madrid / Arsenal (`81–86`) > Aston Villa / Flamengo / Al-Hilal (`74–80`) > Coventry City (`66–73`) > Vissel Kobe (`64–71`) > Buriram United (`60–67`) > Nam Định / Hà Nội FC (`54–62`) > V-League 2 club (`45–52`) > San Marino club (`33–43`).
   - Representative senior national team average OVR ordering: Spain / Argentina / France / England / Brazil (`>= 79`) > Japan / Morocco / Croatia (`71–80`) > Thailand / Vietnam (`55–66`) > San Marino (`<= 44`).

- [ ] **Step 2: Run `world.test.ts` and `international/integration.test.ts`**

Run: `npx vitest run src/sim/generation/world.test.ts src/sim/international/integration.test.ts`
Expected: PASS.

- [ ] **Step 3: Recompute and update golden master in `src/test/simulationGolden.test.ts`**

Run `npx vitest run src/test/simulationGolden.test.ts`, capture the new deterministic `{ bytes, hash }` from the mismatch output (and double-check determinism by running twice), update `GOLDEN_HASH` and `GOLDEN_BYTES` in `src/test/simulationGolden.test.ts`, and re-run `npx vitest run src/test/simulationGolden.test.ts` to confirm PASS.

- [ ] **Step 4: Run complete test suite and production build**

Run: `npx vitest run` and `npm run build`
Expected: 100% of test suites PASS, 0 TypeScript / Vite build errors.

- [ ] **Step 5: Commit**

```bash
git add src/sim/generation/world.test.ts src/test/simulationGolden.test.ts
git commit -m "test: verify full-world EA FC OVR calibration and refresh golden snapshot"
```
