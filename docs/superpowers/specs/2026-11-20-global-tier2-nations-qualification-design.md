# Design Specification: 82-Nation World, 6-Continent Second Divisions, Continental Qualification & Performance Optimization

**Date:** 2026-11-20  
**Status:** Approved for immediate execution  
**Chosen approach:** Balanced 82-nation + 22-tier-2 expansion with two-legged C1/C2 qualification rounds and zero-mutation simulation lookup caching

---

## 1. Intent & Why

Expand **Global Football Database** across four dimensions requested by the user:

1. **19 new football nations** across UEFA, CONCACAF, AFC, CAF, and OFC (CONMEBOL already has all 10 member nations), covering both **FIFA Top-100** nations (11 countries: Hungary, Greece, Serbia, Czech Republic, Romania, Tunisia, Ghana, Angola, Guatemala, Thailand, China) and **outside-Top-100** nations (8 countries: El Salvador, Trinidad and Tobago, Tanzania, Indonesia, Cyprus, Malaysia, Tahiti, Papua New Guinea). Every new nation receives full domestic parity: a Tier-1 league, a Domestic Cup, and a Domestic Super Cup.
2. **17 new Tier-2 (second division) leagues across all 6 continents**, expanding second divisions from 5 (UEFA Big 5 only) to **22 Tier-2 leagues** spanning UEFA (9 total), CONMEBOL (4), CONCACAF (2), AFC (4), CAF (2), and OFC (1). All Tier-2 clubs participate in their national Domestic Cup and compete for promotion/relegation with promotion play-offs.
3. **Continental Qualification rounds (`stage: 'preliminary'`) for C1 & C2** (Champions League and Europa League equivalents across all 6 confederations) based on real Wikipedia tournament structures, with two-legged ties in Weeks 1–2 where winners advance to the League Phase and losers transfer down (C1 Qualifying losers → C2 League Phase; C2 Qualifying losers → C3 League Phase).
4. **100% real club and competition logos** from Wikipedia/Wikimedia Commons, paired with **load and weekly simulation performance optimizations** so `createNewGame` and `advanceWeek` remain fast and responsive despite growing from 922 to **1,210 clubs** (59,290 players).

---

## 2. World Expansion Scope

### 2.1 New Nations (19 countries: 11 Top-100, 8 Outside Top-100)

Each new Tier-1 league has 8 real clubs (`double_round_robin`), a national Domestic Cup (`single_elimination`, 8 clubs), and a national Domestic Super Cup (`single_match_final`, 2 clubs):

| # | Country | ID | Conf. | FIFA Rank | Top 100? | Tier-1 League | Domestic Cup | Super Cup |
|---:|---|---|---|---:|---|---|---|---|
| 1 | Hungary | `country:hun` | UEFA | 38 | Yes | `competition:hun-nb-i` | `competition:hun-magyar-kupa` | `competition:hun-super-cup` |
| 2 | Greece | `country:gre` | UEFA | 41 | Yes | `competition:gre-super-league` | `competition:gre-greek-cup` | `competition:gre-super-cup` |
| 3 | Serbia | `country:srb` | UEFA | 44 | Yes | `competition:srb-superliga` | `competition:srb-serbian-cup` | `competition:srb-super-cup` |
| 4 | Czech Republic | `country:cze` | UEFA | 51 | Yes | `competition:cze-first-league` | `competition:cze-czech-cup` | `competition:cze-super-cup` |
| 5 | Romania | `country:rou` | UEFA | 55 | Yes | `competition:rou-liga-i` | `competition:rou-cupa-romaniei` | `competition:rou-super-cup` |
| 6 | Cyprus | `country:cyp` | UEFA | 125 | Outside | `competition:cyp-first-division` | `competition:cyp-cypriot-cup` | `competition:cyp-super-cup` |
| 7 | Guatemala | `country:gua` | CONCACAF | 92 | Yes | `competition:gua-liga-nacional` | `competition:gua-copa-guatemala` | `competition:gua-super-cup` |
| 8 | El Salvador | `country:slv` | CONCACAF | 101 | Outside | `competition:slv-primera-division` | `competition:slv-copa-presidente` | `competition:slv-super-cup` |
| 9 | Trinidad and Tobago | `country:tri` | CONCACAF | 104 | Outside | `competition:tri-premier-league` | `competition:tri-fa-trophy` | `competition:tri-super-cup` |
| 10 | Thailand | `country:tha` | AFC | 93 | Yes | `competition:tha-thai-league-1` | `competition:tha-fa-cup` | `competition:tha-super-cup` |
| 11 | China | `country:chn` | AFC | 96 | Yes | `competition:chn-super-league` | `competition:chn-fa-cup` | `competition:chn-super-cup` |
| 12 | Indonesia | `country:idn` | AFC | 115 | Outside | `competition:idn-liga-1` | `competition:idn-piala-indonesia` | `competition:idn-super-cup` |
| 13 | Malaysia | `country:mas` | AFC | 133 | Outside | `competition:mas-super-league` | `competition:mas-fa-cup` | `competition:mas-super-cup` |
| 14 | Tunisia | `country:tun` | CAF | 61 | Yes | `competition:tun-ligue-1` | `competition:tun-tunisian-cup` | `competition:tun-super-cup` |
| 15 | Ghana | `country:gha` | CAF | 70 | Yes | `competition:gha-premier-league` | `competition:gha-fa-cup` | `competition:gha-super-cup` |
| 16 | Angola | `country:ang` | CAF | 83 | Yes | `competition:ang-girabola` | `competition:ang-taca-de-angola` | `competition:ang-super-cup` |
| 17 | Tanzania | `country:tan` | CAF | 114 | Outside | `competition:tan-premier-league` | `competition:tan-fa-cup` | `competition:tan-super-cup` |
| 18 | Tahiti | `country:tah` | OFC | 157 | Outside | `competition:tah-ligue-1` | `competition:tah-tahiti-cup` | `competition:tah-super-cup` |
| 19 | Papua New Guinea | `country:png` | OFC | 167 | Outside | `competition:png-national-soccer-league` | `competition:png-fa-cup` | `competition:png-super-cup` |

### 2.2 New Tier-2 Leagues Across All 6 Continents (17 leagues, 8 clubs each)

| # | Country | Conf. | FIFA Rank | Tier-2 Competition ID | Name | Paired Tier-1 League | Updated Cup Team Count |
|---:|---|---|---:|---|---|---|---:|
| 1 | Portugal | UEFA | 8 | `competition:por-liga-portugal-2` | Liga Portugal 2 | `competition:por-primeira-liga` (18) | 26 |
| 2 | Netherlands | UEFA | 7 | `competition:ned-eerste-divisie` | Eerste Divisie | `competition:ned-eredivisie` (18) | 26 |
| 3 | Belgium | UEFA | 6 | `competition:bel-challenger-pro-league` | Challenger Pro League | `competition:bel-pro-league` (16) | 24 |
| 4 | Türkiye | UEFA | 31 | `competition:tur-1-lig` | TFF First League | `competition:tur-super-lig` (18) | 26 |
| 5 | Brazil | CONMEBOL | 5 | `competition:bra-serie-b` | Campeonato Brasileiro Série B | `competition:bra-serie-a` (20) | 28 |
| 6 | Argentina | CONMEBOL | 1 | `competition:arg-primera-nacional` | Primera Nacional | `competition:arg-primera-division` (20) | 28 |
| 7 | Colombia | CONMEBOL | 9 | `competition:col-primera-b` | Categoría Primera B | `competition:col-primera-a` (12) | 20 |
| 8 | Chile | CONMEBOL | 50 | `competition:chi-primera-b` | Primera B de Chile | `competition:chi-primera-division` (12) | 20 |
| 9 | United States | CONCACAF | 20 | `competition:usa-usl-championship` | USL Championship | `competition:usa-mls` (18) | 26 |
| 10 | Mexico | CONCACAF | 17 | `competition:mex-liga-expansion` | Liga de Expansión MX | `competition:mex-liga-mx` (18) | 26 |
| 11 | Japan | AFC | 16 | `competition:jpn-j2-league` | J2 League | `competition:jpn-j1-league` (18) | 26 |
| 12 | South Korea | AFC | 26 | `competition:kor-k-league-2` | K League 2 | `competition:kor-k-league-1` (12) | 20 |
| 13 | Saudi Arabia | AFC | 54 | `competition:ksa-first-division` | Saudi First Division League | `competition:ksa-pro-league` (18) | 26 |
| 14 | Vietnam | AFC | 116 | `competition:vie-v-league-2` | V.League 2 | `competition:vie-v-league-1` (12) | 20 |
| 15 | Egypt | CAF | 28 | `competition:egy-second-division` | Egyptian Second Division A | `competition:egy-premier-league` (16) | 24 |
| 16 | Morocco | CAF | 15 | `competition:mar-botola-2` | Botola Pro 2 | `competition:mar-botola-pro` (16) | 24 |
| 17 | New Zealand | OFC | 95 | `competition:nzl-nrfl-championship` | NRFL Championship | `competition:nzl-national-league` (12) | 20 |

### 2.3 World Totals After Expansion

| Metric | Before | Added | New Total |
|---|---:|---:|---:|
| Active league nations | 63 | +19 | **82** |
| Name pools | 64 | +18 | **82** |
| Tier-1 domestic leagues | 63 | +19 | **82** |
| Tier-2 domestic leagues | 5 | +17 | **22** |
| Total domestic leagues | 68 | +36 | **104** |
| Domestic cups | 63 | +19 | **82** |
| Domestic super cups | 63 | +19 | **82** |
| Continental club competitions | 18 | 0 | **18** |
| Continental super cups | 6 | 0 | **6** |
| Continental youth leagues | 6 | 0 | **6** |
| **Total competitions** | **224** | **+74** | **298** |
| Tier-1 clubs | 820 | +152 | **972** |
| Tier-2 clubs | 102 | +136 | **238** |
| **Total clubs** | **922** | **+288** | **1,210** |
| Players (49 per club) | 45,178 | +14,112 | **59,290** |
| Staff (2 per club) | 1,844 | +576 | **2,420** |
| Referees | 240 | 0 | **240** |

---

## 3. Continental Qualification Design (`stage: 'preliminary'`)

### 3.1 Real-World Wikipedia Structure Adapted to 6 Confederations

In UEFA (Champions League / Europa League), CONMEBOL (Libertadores / Sudamericana), AFC (ACL Elite / ACL Two), CAF (Champions League / Confederation Cup), CONCACAF (Champions Cup / CONCACAF League), and OFC (OFC Champions League / Development League), top-seeded clubs enter the main stage directly while clubs on the C1/C2 and C2/C3 boundaries contest a **Qualifying Play-off Round** (`stage: 'preliminary'`), and eliminated qualifiers transfer down to the next continental tier:

| Confederation | League Phase Size ($N$) | C1 Qualifying Ties ($Q_{C1}$) | C2 Qualifying Ties ($Q_{C2}$) | C1 Direct + Qualifiers | C2 Direct + C1 Losers + Qualifiers | C3 Direct + C2 Losers |
|---|---:|---:|---:|---|---|---|
| **UEFA** | 36 | 7 ties (14 clubs) | 8 ties (16 clubs) | 29 direct + 7 winners = 36 | 21 direct + 7 C1 losers + 8 winners = 36 | 28 direct + 8 C2 losers = 36 |
| **CONMEBOL** | 24 | 4 ties (8 clubs) | 4 ties (8 clubs) | 20 direct + 4 winners = 24 | 16 direct + 4 C1 losers + 4 winners = 24 | 20 direct + 4 C2 losers = 24 |
| **AFC** | 24 | 4 ties (8 clubs) | 4 ties (8 clubs) | 20 direct + 4 winners = 24 | 16 direct + 4 C1 losers + 4 winners = 24 | 20 direct + 4 C2 losers = 24 |
| **CONCACAF** | 16 | 4 ties (8 clubs) | 4 ties (8 clubs) | 12 direct + 4 winners = 16 | 8 direct + 4 C1 losers + 4 winners = 16 | 12 direct + 4 C2 losers = 16 |
| **CAF** | 16 | 4 ties (8 clubs) | 2 ties (4 clubs) | 12 direct + 4 winners = 16 | 10 direct + 4 C1 losers + 2 winners = 16 | 14 direct + 2 C2 losers = 16 |
| **OFC** | 8 | 2 ties (4 clubs) | 2 ties (4 clubs) | 6 direct + 2 winners = 8 | 4 direct + 2 C1 losers + 2 winners = 8 | 6 direct + 2 C2 losers = 8 |

### 3.2 Mathematical Invariants

1. **Zero-sum $3N$ total club pool:**
   $$(N - Q_{C1}) + 2Q_{C1} + (N - Q_{C1} - Q_{C2}) + 2Q_{C2} + (N - Q_{C2}) \equiv 3N$$
   `selectConfederationClubs(config, input)` continues to select $3N$ disjoint clubs (`c1`, `c2`, `c3` of length $N$ each, with the 1-club-per-country guarantee at the front of `c3`).
2. **Splitting into Direct & Qualifying (`splitConfederationQualification`):**
   - `c1Direct = c1.slice(0, N - Q_C1)`
   - `c1Seeded = c1.slice(N - Q_C1)` ($Q_{C1}$ clubs)
   - `c1Unseeded = c2.slice(0, Q_C1)` ($Q_{C1}$ clubs)
   - `c2Direct = c2.slice(Q_C1, N - Q_C2)` ($N - Q_{C1} - Q_{C2}$ clubs)
   - `c2Seeded = c2.slice(N - Q_C2)` ($Q_{C2}$ clubs)
   - `c3Direct = c3.slice(0, N - Q_C2)` ($N - Q_{C2}$ clubs — always $\ge \text{config.countries.length}$, preserving the 1-club-per-country guarantee in C3!)
   - `c2Unseeded = c3.slice(N - Q_C2)` ($Q_{C2}$ clubs)
3. **Scheduling & Calendar Rest Guarantee:**
   - At season initialization (`initializeContinentalCompetitions`), C1 and C2 generate their two-legged `preliminary` ties in **Week 1** (`leg: 1`, scheduled on Monday via `getEuropeanDate(seasonYear, 1, 'mon')`) and **Week 2** (`leg: 2`, scheduled on Monday via `getEuropeanDate(seasonYear, 2, 'mon')`).
   - Because Monday (`offset -5`) is 2 days after the previous Saturday (`offset -7`), 2 days before Wednesday (`offset -3`, when Super Cups and Domestic Cup Preliminary matches take place), and 5 days before Saturday (`offset 0`, when weekend domestic leagues take place), **no club ever plays two matches on the same date or with fewer than 2 rest days**.
   - At the end of Week 2 (`advanceContinentalStages` when `season.currentWeek === 2`), `preliminary` tie winners and losers are resolved via `getTieWinner`:
     - C1 winners join `c1Direct` to form the $N$-club C1 League Phase (Weeks 3, 5, 7, 9, 11, 13, 15, 17).
     - C1 losers + C2 winners join `c2Direct` to form the $N$-club C2 League Phase.
     - C2 losers join `c3Direct` to form the $N$-club C3 League Phase.
   - To keep `season.competitionClubs` and `season.standings` populated from Week 1 for UI tables and referential integrity while Qualification is underway:
     - During Weeks 1–2, `season.competitionClubs[c1]` holds `[...c1Direct, ...c1Seeded, ...c1Unseeded]` ($N + Q_{C1}$ clubs), `season.competitionClubs[c2]` holds `[...c2Direct, ...c2Seeded, ...c2Unseeded]` ($N - Q_{C1} + Q_{C2}$ clubs), and `season.competitionClubs[c3]` holds `c3Direct` ($N - Q_{C2}$ clubs). These three sets are 100% disjoint and sum to $3N$.
     - At the end of Week 2, `season.competitionClubs` and `season.standings` for C1, C2, and C3 are updated to their final $N$-club League Phase rosters, and their 8-round League Phase fixtures are generated.

---

## 4. Continental & Youth Slot Redistribution for 82 Nations

### 4.1 Continental C1/C2 Slots (`CONFEDERATION_PYRAMIDS`)

- **UEFA (36 C1 / 36 C2 across 24 nations):**
  `ENG 3/3, ESP 3/3, ITA 3/3, GER 3/3, FRA 3/3, POR 2/2, NED 2/2, BEL 2/2, TUR 1/1, SCO 1/1, SUI 1/1, CRO 1/1, DEN 1/1, AUT 1/1, NOR 1/1, SWE 1/1, POL 1/1, UKR 1/1, HUN 1/1, GRE 1/1, SRB 1/1, CZE 1/1, ROU 1/1, CYP 0/0` (Sum = 36/36; Cyprus gets guaranteed C3/Qualifying entry).
- **CONMEBOL (24 C1 / 24 C2 across 10 nations):**
  Unchanged (`BRA 5/5, ARG 5/5, COL 3/3, CHI 3/3, URU 2/2, ECU 2/2, PAR 1/1, VEN 1/1, PER 1/1, BOL 1/1`, Sum = 24/24).
- **CONCACAF (16 C1 / 16 C2 across 12 nations):**
  `USA 4/4, MEX 4/4, CAN 2/2, CRC 1/1, PAN 1/1, HON 1/1, JAM 1/1, GUA 1/1, SLV 1/1, TRI 0/0, CUW 0/0, HAI 0/0` (Sum = 16/16).
- **AFC (24 C1 / 24 C2 across 16 nations):**
  `JPN 4/4, KSA 4/4, KOR 3/3, AUS 2/2, IRN 2/2, VIE 1/1, UZB 1/1, QAT 1/1, IRQ 1/1, UAE 1/1, JOR 1/1, THA 1/1, CHN 1/1, IDN 1/1, OMA 0/0, MAS 0/0` (Sum = 24/24).
- **CAF (16 C1 / 16 C2 across 14 nations):**
  `EGY 2/2, MAR 2/2, RSA 2/2, ALG 2/2, SEN 1/1, CIV 1/1, NGA 1/1, COD 1/1, CMR 1/1, MLI 1/1, TUN 1/1, GHA 1/1, ANG 0/0, TAN 0/0` (Sum = 16/16).
- **OFC (8 C1 / 8 C2 across 6 nations):**
  `NZL 2/2, FIJ 2/2, SOL 1/1, NCL 1/1, TAH 1/1, PNG 1/1` (Sum = 8/8).

### 4.2 Youth League Slots (`CONFEDERATION_YOUTH_SLOTS`)

- **UEFA (32):** `ENG 2, ESP 2, ITA 2, GER 2, FRA 2, POR 2, NED 2, BEL 2, TUR 1, SCO 1, SUI 1, CRO 1, DEN 1, AUT 1, NOR 1, SWE 1, POL 1, UKR 1, HUN 1, GRE 1, SRB 1, CZE 1, ROU 1, CYP 1` (Sum = 32).
- **CONMEBOL (32):** Unchanged (Sum = 32).
- **CONCACAF (32):** `USA 7, MEX 7, CRC 3, CAN 3, PAN 2, HON 2, JAM 2, CUW 1, HAI 1, GUA 2, SLV 1, TRI 1` (Sum = 32).
- **AFC (32):** `JPN 5, KSA 5, KOR 3, AUS 2, VIE 2, IRN 2, UZB 2, QAT 2, IRQ 1, UAE 1, JOR 1, OMA 1, THA 2, CHN 1, IDN 1, MAS 1` (Sum = 32).
- **CAF (32):** `EGY 5, MAR 5, RSA 3, ALG 3, SEN 2, CIV 2, NGA 2, COD 2, CMR 2, MLI 1, TUN 2, GHA 1, ANG 1, TAN 1` (Sum = 32).
- **OFC (16):** `NZL 4, FIJ 4, SOL 2, NCL 2, TAH 2, PNG 2` (Sum = 16).

---

## 5. Performance Optimizations (Zero Result Change for Match Engine)

1. **`WeakMap` Club Index in `history.ts` and `staff.ts`:**
   - Pre-index `clubs` by `countryId` and `id` once per `clubList` array reference via `WeakMap<readonly Club[], { byId: Map<string, Club>; byCountry: Map<string, Club[]> }>`.
   - Eliminates ~35 million linear array scans during `createNewGame` across 31,460 senior players and 2,420 staff while preserving identical array order and RNG calls.
2. **`WeakMap` Memoization in `foreignOrigins.ts`:**
   - Memoize `foreignOriginChoices({ club, countries, namePools })` by `${club.countryId}:${getRecruitmentTier(club.reputation)}` in a `WeakMap` keyed by `countries` and `namePools`.
   - Eliminates 3,630 redundant multi-pass country/pool filterings during `createNewGame`.
3. **Unrolled `getOverallRating` in `src/domain/ratings.ts`:**
   - Compute weighted attribute sums directly per `PositionGroup` (`GK`, `DEF`, `MID`, `FWD`) in the exact `ATTRIBUTE_KEYS` addition order without loop/lookup overhead.
4. **Week Fixture Pre-filtering in `advance.ts`:**
   - Keep `advanceWeek` scanning fast and clean while adding Week 2 continental qualification progression.
