# Design Specification: 6-Confederation Global Expansion (Clubs, Leagues, Domestic Cups, Super Cups, Continental Pyramids & Youth Leagues)

**Date:** 2026-11-08  
**Status:** Approved  
**Author:** Antigravity  

---

## 1. Intent & Why

Expand **Global Football Database** from a 5-nation European simulation into a true **6-confederation global football simulation** covering **UEFA, CONMEBOL, CONCACAF, AFC, CAF, and OFC**:
- Add 5 major European leagues (`Portugal`, `Netherlands`, `Belgium`, `Scotland`, `Türkiye`) alongside the existing Big 5 (`England`, `Spain`, `Italy`, `Germany`, `France`).
- Add 19 popular, real-world football nations across the other 5 continents (`CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`).
- Give every new nation a complete domestic pyramid: **Tier-1 League + Domestic Knockout Cup + Domestic Super Cup**.
- Give all 6 confederations a complete UEFA-style continental competition pyramid: **Tier-1 Champions Cup/League, Tier-2 Continental Cup, Tier-3 Continental Cup, Continental Super Cup, and U19 Continental Youth League**.
- Use **100% real clubs and competitions** with official logos downloaded from Wikimedia/Wikipedia and tracked in `src/data/assets-manifest.json` (never invent or procedurally generate crests).
- Generate domestic, foreign, and naturalized/dual-nationality players (senior + U19) and coaches across all clubs using expanded name pools.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **29 total football nations across 6 confederations** (5 existing with Tier 1 & Tier 2 + 24 new with Tier 1, Domestic Cup, and Domestic Super Cup).
2. **6 complete continental pyramids** (30 continental competitions total: 6× C1, 6× C2, 6× C3, 6× Super Cup, 6× U19 Youth League).
3. **100% authentic club and competition logos** stored locally in `public/assets/clubs/` and `public/assets/competitions/` with verified source URLs in `src/data/assets-manifest.json`.
4. **Full player/staff nationality realism**: every new club country has a dedicated `NamePool` (≥ 20 first names, ≥ 20 last names) in `src/data/seed/name-pools.json` and is included in `FOOTBALL_POWERS` so foreign and naturalized/dual-nationality players and coaches work seamlessly worldwide.
5. **Fast simulation & full backwards compatibility**: keep weekly simulation within the performance budget and maintain schema compatibility.

### Non-Goals
- Adding Tier-2 leagues for the 24 new countries (only the original 5 European countries have Tier-2 leagues and promotion/relegation).
- Inter-continental club tournaments (e.g., FIFA Club World Cup).
- National team competitions.

### Anti-Goals
- **Zero fabricated/generated SVG crests**: Never synthesize fake club or competition SVG logos. Every logo file must come from a real Wikimedia/Wikipedia asset recorded in `src/data/assets-manifest.json`.

---

## 3. Approaches Considered

### Approach 1: Adaptive UEFA-Style League Phase & Knockout Across All 6 Confederations (Selected)
- Reuse the Swiss League Phase + Knockout engine (`continental.ts`, `continentalProgression.ts`), Single-Match Super Cup engine (`supercup.ts`), U19 Youth Knockout engine (`youth.ts`), and Domestic League/Cup schedulers (`domestic.ts`, `cup.ts`), parameterized by each confederation's club count:
  - **UEFA (10 countries, 280 clubs):** 36 clubs each in UCL, UEL, UECL; 32 in UEFA Youth League.
  - **CONMEBOL (5 countries, 76 clubs) & AFC (5 countries, 72 clubs):** 24 clubs each in C1, C2, C3; 16 in Youth League.
  - **CONCACAF (3 countries, 48 clubs) & CAF (4 countries, 56 clubs):** 16 clubs each in C1, C2, C3; 16 in Youth League.
  - **OFC (2 countries, 24 clubs):** 8 clubs each in C1, C2, C3; 8 in Youth League.
- **Why selected:** Preserves the exact UEFA-style experience requested by the user across all 6 continents, guarantees disjoint C1/C2/C3 participants in every confederation, keeps total club count at 556 real clubs with verified Wikimedia logos, and keeps simulation fast.

### Approach 2: Fixed 36-Club C1/C2/C3 in Every Confederation (Rejected)
- Would require ≥ 108 clubs per confederation (> 750 clubs total), forcing inclusion of obscure semi-pro clubs in OFC/CONCACAF that lack Wikimedia crests and slowing down weekly simulation.

### Approach 3: Legacy Multi-Group Stage (Groups A–H) for Non-UEFA Confederations (Rejected)
- Contradicts the user's explicit requirement to model continental competitions and youth leagues similarly to UEFA.

---

## 4. Detailed Architecture & Data Specification

### 4.1. Nations, Domestic Competitions & Club Counts (24 New Nations + 5 Existing)

| Confederation | Country (`id`) | Tier-1 League (`id` / clubs) | Domestic Cup (`id` / clubs) | Domestic Super Cup (`id`) |
| :--- | :--- | :--- | :--- | :--- |
| **UEFA** *(existing)* | England (`country:eng`) | `eng-premier-league` (20) + `eng-championship` (24) | `eng-fa-cup` (44) | `eng-community-shield` |
| **UEFA** *(existing)* | Spain (`country:esp`) | `esp-la-liga` (20) + `esp-laliga-hypermotion` (22) | `esp-copa-del-rey` (42) | `esp-supercopa` |
| **UEFA** *(existing)* | Italy (`country:ita`) | `ita-serie-a` (20) + `ita-serie-b` (20) | `ita-coppa-italia` (40) | `ita-supercoppa` |
| **UEFA** *(existing)* | Germany (`country:ger`) | `ger-bundesliga` (18) + `ger-2-bundesliga` (18) | `ger-dfb-pokal` (36) | `ger-supercup` |
| **UEFA** *(existing)* | France (`country:fra`) | `fra-ligue-1` (18) + `fra-ligue-2` (18) | `fra-coupe-de-france` (36) | `fra-trophee-des-champions` |
| **UEFA** *(new)* | Portugal (`country:por`) | `por-primeira-liga` (18) | `por-taca-de-portugal` (18) | `por-supertaca` |
| **UEFA** *(new)* | Netherlands (`country:ned`) | `ned-eredivisie` (18) | `ned-knvb-beker` (18) | `ned-johan-cruyff-shield` |
| **UEFA** *(new)* | Belgium (`country:bel`) | `bel-pro-league` (16) | `bel-croky-cup` (16) | `bel-super-cup` |
| **UEFA** *(new)* | Scotland (`country:sco`) | `sco-premiership` (12) | `sco-scottish-cup` (12) | `sco-super-cup` |
| **UEFA** *(new)* | Türkiye (`country:tur`) | `tur-super-lig` (18) | `tur-turkiye-kupasi` (18) | `tur-super-kupa` |
| **CONMEBOL** | Brazil (`country:bra`) | `bra-serie-a` (20) | `bra-copa-do-brasil` (20) | `bra-supercopa` |
| **CONMEBOL** | Argentina (`country:arg`) | `arg-primera-division` (20) | `arg-copa-argentina` (20) | `arg-supercopa` |
| **CONMEBOL** | Colombia (`country:col`) | `col-primera-a` (12) | `col-copa-colombia` (12) | `col-superliga` |
| **CONMEBOL** | Chile (`country:chi`) | `chi-primera-division` (12) | `chi-copa-chile` (12) | `chi-supercopa` |
| **CONMEBOL** | Uruguay (`country:uru`) | `uru-primera-division` (12) | `uru-copa-auf` (12) | `uru-supercopa` |
| **CONCACAF** | United States (`country:usa`) | `usa-mls` (18) | `usa-open-cup` (18) | `usa-super-cup` |
| **CONCACAF** | Mexico (`country:mex`) | `mex-liga-mx` (18) | `mex-copa-mx` (18) | `mex-campeon-de-campeones` |
| **CONCACAF** | Costa Rica (`country:crc`) | `crc-liga-fpd` (12) | `crc-torneo-de-copa` (12) | `crc-supercopa` |
| **AFC** | Japan (`country:jpn`) | `jpn-j1-league` (18) | `jpn-emperors-cup` (18) | `jpn-super-cup` |
| **AFC** | South Korea (`country:kor`) | `kor-k-league-1` (12) | `kor-korea-cup` (12) | `kor-super-cup` |
| **AFC** | Saudi Arabia (`country:ksa`) | `ksa-pro-league` (18) | `ksa-kings-cup` (18) | `ksa-super-cup` |
| **AFC** | Australia (`country:aus`) | `aus-a-league` (12) | `aus-australia-cup` (12) | `aus-super-cup` |
| **AFC** | Vietnam (`country:vie`) | `vie-v-league-1` (12) | `vie-national-cup` (12) | `vie-super-cup` |
| **CAF** | Egypt (`country:egy`) | `egy-premier-league` (16) | `egy-egypt-cup` (16) | `egy-super-cup` |
| **CAF** | Morocco (`country:mar`) | `mar-botola-pro` (16) | `mar-throne-cup` (16) | `mar-super-cup` |
| **CAF** | South Africa (`country:rsa`) | `rsa-premiership` (12) | `rsa-nedbank-cup` (12) | `rsa-super-cup` |
| **CAF** | Algeria (`country:alg`) | `alg-ligue-1` (12) | `alg-algerian-cup` (12) | `alg-super-cup` |
| **OFC** | New Zealand (`country:nzl`) | `nzl-national-league` (12) | `nzl-chatham-cup` (12) | `nzl-charity-cup` |
| **OFC** | Fiji (`country:fij`) | `fij-premier-league` (12) | `fij-fiji-fact` (12) | `fij-super-cup` |

**Totals:**
- **Countries with active leagues:** 29
- **Domestic Leagues:** 34 (29 Tier-1 + 5 Tier-2)
- **Domestic Cups:** 29
- **Domestic Super Cups:** 29
- **Continental Competitions:** 30 (5 per confederation × 6 confederations)
- **Total Competitions:** 122
- **Total Clubs:** 556 (198 existing + 358 new)

---

### 4.2. Continental Competition Pyramids (All 6 Confederations)

Each confederation has 5 continental competitions (`countryId: null`, optionally tagged or grouped by confederation prefix `uefa-`, `conmebol-`, `concacaf-`, `afc-`, `caf-`, `ofc-`):

| Confederation | Tier 1 (C1) | Tier 2 (C2) | Tier 3 (C3) | Continental Super Cup | Youth League (U19) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UEFA** | `uefa-champions-league` (36) | `uefa-europa-league` (36) | `uefa-conference-league` (36) | `uefa-super-cup` (2) | `uefa-youth-league` (32) |
| **CONMEBOL** | `conmebol-libertadores` (24) | `conmebol-sudamericana` (24) | `conmebol-copa-conmebol` (24) | `conmebol-recopa` (2) | `conmebol-youth-league` (16) |
| **CONCACAF** | `concacaf-champions-cup` (16) | `concacaf-league` (16) | `concacaf-central-american-cup` (16) | `concacaf-super-cup` (2) | `concacaf-youth-league` (16) |
| **AFC** | `afc-champions-league-elite` (24) | `afc-champions-league-two` (24) | `afc-challenge-league` (24) | `afc-super-cup` (2) | `afc-youth-league` (16) |
| **CAF** | `caf-champions-league` (16) | `caf-confederation-cup` (16) | `caf-african-football-league` (16) | `caf-super-cup` (2) | `caf-youth-league` (16) |
| **OFC** | `ofc-champions-league` (8) | `ofc-development-league` (8) | `ofc-pacific-cup` (8) | `ofc-super-cup` (2) | `ofc-youth-league` (8) |

#### Qualification & Allocation Rules (`src/sim/schedule/continental.ts`)
- Each confederation allocates slots from its Tier-1 domestic leagues based on previous season standings (or initial club reputation in Season 1), ensuring **strictly disjoint club sets** across C1, C2, and C3:
  - **UEFA (36/36/36):**
    - Big 5 (`eng`, `esp`, `ita`: 5 UCL + 5 UEL; `ger`, `fra`: 4 UCL + 4 UEL = 23 UCL + 23 UEL) + New 5 (`por`, `ned`: 3 UCL + 3 UEL; `bel`, `tur`: 3 UCL + 3 UEL; `sco`: 1 UCL + 1 UEL = 13 UCL + 13 UEL) $\implies$ **36 UCL + 36 UEL**.
    - **UECL (36):** Next highest-ranked non-relegated clubs across the 10 UEFA countries not already in UCL/UEL.
  - **CONMEBOL (24/24/24 from 76 clubs):**
    - `bra`, `arg` (6 C1 + 6 C2 each = 12); `col`, `chi`, `uru` (4 C1 + 4 C2 each = 12) $\implies$ **24 C1 + 24 C2**.
    - **C3 (24):** Top 24 remaining clubs across the 5 CONMEBOL leagues.
  - **AFC (24/24/24 from 72 clubs):**
    - `jpn`, `ksa` (6 C1 + 6 C2 each = 12); `kor`, `aus`, `vie` (4 C1 + 4 C2 each = 12) $\implies$ **24 C1 + 24 C2**.
    - **C3 (24):** Remaining 24 clubs across the 5 AFC leagues.
  - **CONCACAF (16/16/16 from 48 clubs):**
    - `usa`, `mex` (6 C1 + 6 C2 each = 12); `crc` (4 C1 + 4 C2 = 4) $\implies$ **16 C1 + 16 C2**.
    - **C3 (16):** Remaining 16 clubs across the 3 CONCACAF leagues.
  - **CAF (16/16/16 from 56 clubs):**
    - `egy`, `mar` (5 C1 + 5 C2 each = 10); `rsa`, `alg` (3 C1 + 3 C2 each = 6) $\implies$ **16 C1 + 16 C2**.
    - **C3 (16):** Top 16 remaining clubs across the 4 CAF leagues.
  - **OFC (8/8/8 from 24 clubs):**
    - `nzl`, `fij` (4 C1 + 4 C2 each = 8) $\implies$ **8 C1 + 8 C2**.
    - **C3 (8):** Remaining 8 clubs across the 2 OFC leagues.

#### League Phase & Knockout Progression Rules (`src/sim/season/continentalProgression.ts`)
- **League Phase (Weeks 3, 5, 7, 9, 11, 13, 15, 17):**
  - Every continental C1/C2/C3 competition plays an 8-match League Phase (4 home, 4 away, oriented via Eulerian circuit in `balanceHomeAway`).
  - C1 & C2 play on Tuesday/Wednesday; C3 plays on Monday to avoid midweek domestic conflicts.
- **Knockout Progression by Competition Size (`teamCount`):**
  - **`teamCount >= 24` (36 or 24 clubs — UEFA, CONMEBOL, AFC):**
    - Top 8 advance to `round_of_16`; ranks 9–24 play two-legged `playoff` (Weeks 19–20) $\to$ `round_of_16` (Weeks 22–23) $\to$ `quarter_final` (Weeks 25–26) $\to$ `semi_final` (Weeks 29–30) $\to$ single-leg `final` (Week 33).
  - **`teamCount === 16` (CONCACAF, CAF):**
    - Top 4 advance directly to `quarter_final`; ranks 5–12 play two-legged `playoff` (Weeks 19–20, 4 ties: 5v12, 6v11, 7v10, 8v9) $\to$ `quarter_final` (Weeks 25–26, 4 ties) $\to$ `semi_final` (Weeks 29–30) $\to$ single-leg `final` (Week 33).
  - **`teamCount === 8` (OFC):**
    - Top 4 after League Phase advance to two-legged `semi_final` (Weeks 29–30: 1v4, 2v3) $\to$ single-leg `final` (Week 33).

---

### 4.3. Continental & Domestic Youth Leagues (`src/sim/schedule/youth.ts`)
- All 6 confederations run a single-leg U19 Youth Knockout tournament (`type: 'youth'`, `format: 'youth_knockout'`) using only `squad === 'u19'` players (`isYouthCompetition(competition)` in `advance.ts`):
  - **32 clubs (`uefa-youth-league`):** `round_of_32` (Week 4) $\to$ `round_of_16` (Week 8) $\to$ `quarter_final` (Week 14) $\to$ `semi_final` (Week 20) $\to$ `final` (Week 26).
  - **16 clubs (`conmebol`, `concacaf`, `afc`, `caf` youth leagues):** Top 16 C1 clubs enter at `round_of_16` (Week 8) $\to$ `quarter_final` (Week 14) $\to$ `semi_final` (Week 20) $\to$ `final` (Week 26).
  - **8 clubs (`ofc-youth-league`):** All 8 C1 clubs enter at `quarter_final` (Week 14) $\to$ `semi_final` (Week 20) $\to$ `final` (Week 26).

---

### 4.4. Domestic Leagues, Cups & Super Cups (`domestic.ts`, `cup.ts`, `supercup.ts`)

1. **Domestic League Scheduling (`src/sim/schedule/domestic.ts` & `calendar.ts`):**
   - Double round-robin for $N$ clubs produces $R = 2(N - 1)$ rounds:
     - $N = 12 \implies 22$ rounds: scheduled on the first 22 weekend slots (Weeks 1–22).
     - $N = 16 \implies 30$ rounds: scheduled on the first 30 weekend slots (Weeks 1–30).
     - $N = 18 \implies 34$ rounds: scheduled on all 34 weekend slots (Weeks 1–34).
     - $N = 20 \implies 38$ rounds: scheduled on 34 weekend slots + 4 midweek slots (`[4, 8, 12, 16]`).
     - $N = 22 \implies 42$ rounds & $N = 24 \implies 46$ rounds (existing Spain/England Tier 2).
2. **Domestic Knockout Cups (`src/sim/schedule/cup.ts`):**
   - Generalized for any country club count $C \in \{12, 16, 18, 20, 36, 40, 42, 44\}$:
     - Let $B$ be the largest power of two $\le C$ ($B = 32$ for $C \ge 32$; $B = 16$ for $16 \le C < 32$; $B = 8$ for $8 \le C < 16$).
     - If $C > B$: `prelimMatches = C - B` single-leg ties are played in Week 2 (`preliminary`) among the lowest-seeded $2(C - B)$ clubs; the top $C - 2(C - B)$ clubs receive byes to the main bracket of size $B$.
     - If $C === B$ (e.g., $C = 16$): no preliminary round; all 16 clubs start directly at `round_of_16` in Week 14.
     - Main bracket stages follow the fixed calendar weeks:
       - 32 clubs: `round_of_32` (Week 6)
       - 16 clubs: `round_of_16` (Week 14)
       - 8 clubs: `quarter_final` (Week 24)
       - 4 clubs: `semi_final` (Week 28)
       - 2 clubs: `final` (Week 32)
3. **Domestic & Continental Super Cups (`src/sim/schedule/supercup.ts`):**
   - Played as a single-match final in Week 1:
     - **29 Domestic Super Cups:** League Champion vs Domestic Cup Champion of the country (or League Runner-up if the same club won the double; in Season 1, top 2 clubs by reputation in that country or historical pair).
     - **6 Continental Super Cups:** C1 Champion vs C2 Champion of that confederation (in Season 1, top 2 clubs by reputation in that confederation).

---

### 4.5. Players, Foreigners, Naturalized / Dual-Nationality, Staff & Referees (`name-pools.json`, `constants.ts`, `referees.ts`, `world.ts`)
- Add full `NamePool` entries (≥ 20 authentic first names and ≥ 20 authentic last names each) in `src/data/seed/name-pools.json` for all 9 countries not yet present:
  - `country:sco`, `country:tur`, `country:crc`, `country:ksa`, `country:aus`, `country:vie`, `country:rsa`, `country:nzl`, `country:fij`.
- Add all 9 countries to `FOOTBALL_POWERS` in `src/domain/constants.ts` (39 countries total).
- `generateSquad`, `generateYouthSquad`, and `generateClubStaff` automatically generate domestic, foreign, and naturalized (`naturalized: true`, `secondNationalityId: birthCountryId`, `nationalityId: club.countryId`) players and foreign/domestic coaches for every club across all 6 continents.
- **Expanded Global Referee Pool (`world.ts`, `referees.ts`):**
  - Increase `REFEREE_COUNT` from `60` to `150` in `src/sim/generation/world.ts`.
  - Ensure `generateReferees` seeds at least one referee per available `FOOTBALL_POWERS` country before filling the remaining slots, so referees from all 6 confederations and all 29 active league nations are present in every career.

---

### 4.6. UI Updates (`CompetitionsPage.tsx`, `CompetitionPage.tsx`)
- In `CompetitionsPage.tsx`, group continental and youth competitions cleanly across all 6 confederations, and update section descriptions so they reflect the global 6-continent scope instead of only Europe.
- In `CompetitionPage.tsx`:
  - Display the confederation name (`UEFA`, `CONMEBOL`, `CONCACAF`, `AFC`, `CAF`, `OFC`) when `competition.countryId === null`.
  - In `zoneFor(competition, index, total)`, only show the `Relegation` badge on Tier-1 leagues that have a paired Tier-2 league in `DOMESTIC_PAIRS`, and label continental qualification places as `Continental places`.

---

## 5. What Is Left to the Builder
- Selecting the exact real-world 2024/25–2025/26 clubs for each new Tier-1 league (with accurate city, stadium, capacity, founded year, primary/secondary hex colors, reputation, and budgets) so that every single club has a verified Wikimedia/Wikipedia crest.
- Fetching and saving all official club and competition logos into `public/assets/clubs/` and `public/assets/competitions/` and recording their Wikimedia source URLs in `src/data/assets-manifest.json`.
- Updating existing test suites (`clubs.test.ts`, `countries.test.ts`, `assets.test.ts`, `continental.test.ts`, `cup.test.ts`, `supercup.test.ts`, `youth.test.ts`, `fullCareer.test.ts`) to validate the expanded dataset and rules.
