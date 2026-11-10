# Design Specification: 34-Nation Full Domestic Parity Expansion

**Date:** 2026-11-10  
**Status:** Proposed — pending approval  
**Author:** AI design session  
**Chosen approach:** Full domestic parity (league + domestic cup + domestic super cup)

---

## 1. Intent & Why

Expand **Global Football Database** from 29 football nations to **63 football nations** by adding **34 new countries** across all six confederations:

- **UEFA:** 8 new nations
- **CONMEBOL:** 5 new nations — completes all 10 CONMEBOL members
- **CONCACAF:** 6 new nations
- **AFC:** 7 new nations
- **CAF:** 6 new nations
- **OFC:** 2 new nations

The expansion must reflect real football development, not just country count. Every new nation gets the same complete domestic structure as the existing 29 nations: a tier-1 league, a domestic knockout cup, and a domestic super cup. Clubs are real clubs with real logos. Coaches and referees keep fictional names. Foreign player generation stops producing implausible combinations such as a Fijian player at Bayern Munich.

The user explicitly chose the full-parity option over “league + cup only” and “league only”.

---

## 2. Goals, Non-goals, Anti-goals

### Goals

1. Add **34 new league nations**, **34 leagues**, **34 domestic cups**, and **34 domestic super cups**.
2. Add **366 new real clubs**, bringing the world to **922 clubs**.
3. Give every new nation a **continental path**: at least one club in its confederation’s tier-3 continental competition, with C1/C2 places redistributed to the strongest new leagues.
4. Use **real FIFA ranking data** (7 October 2026 snapshot) to select countries and calibrate club reputation/budgets.
5. Use **real club and competition logos** from Wikipedia/Wikimedia. Never generate a fake crest.
6. Keep coaches and referees **fictional**, generated from culturally appropriate name pools.
7. Replace the old `FOOTBALL_POWERS` / strength-threshold foreign model with a **FIFA-rank-based origin model**. For elite clubs, players from outside the top 100 remain possible but at roughly **0.01% per foreign player**.
8. Keep the existing 556 clubs and 122 competitions intact.
9. Keep the game within its performance budget after the expansion.

### Non-goals

- Adding every remaining top-100 nation in this wave. The remaining nations are listed as deferred candidates in §7.3.
- Dynamic confederation coefficients or historical continental slot allocation. This wave uses a static zero-sum redistribution.
- Exact real-world league sizes. New leagues use a simulation scale of 8–12 clubs (§7.4).
- Second divisions for new nations.
- Real player, coach, or referee names. All generated people remain fictional.
- Expanding C1/C2/C3 team counts or adding a fourth continental tier.
- Two-legged domestic cup ties. Domestic cups remain single-leg.
- A full UI redesign. Only hardcoded copy/counts and, if needed, a lightweight competition filter are in scope.

### Anti-goals

- Fake, AI-generated, or mismatched club crests.
- Real coach/referee names.
- Elite clubs fielding random players from outside the top 100 at material rates.
- Breaking existing saves/import because of a new country field.
- Silently dropping a new nation from continental or youth competition access.
- Doubling fixture volume beyond the performance budget.

---

## 3. Constraints & Sources

### FIFA ranking source

- **Snapshot:** FIFA/Coca-Cola Men’s World Ranking, official update **7 October 2026**.
- **Next update:** 18 November 2026; this design intentionally pins the 7 October snapshot so the data does not drift mid-implementation.
- **Source used:** full 211-member ranking table at `https://www.footagentexam.com/fifa-world-ranking`, which mirrors the official FIFA ranking. The same ranks were cross-checked against the top-20 list on FIFA Inside and Wikipedia.
- All 34 selected nations except the two OFC nations are inside the top 100. The two OFC nations are included to give Oceania real depth beyond New Zealand and Fiji.

### Repository constraints

- `loadClubs()` auto-loads every `src/data/seed/clubs/*.json`; new club files need no loader change.
- Competitions, countries, and name pools are loaded from JSON through `src/data/seedData.ts`.
- Logo URLs in `assets-manifest.json` must start with `https://upload.wikimedia.org`, `https://thumb.wikimedia.org`, `https://en.wikipedia.org`, or `https://commons.wikimedia.org`.
- Existing tests hardcode 556 clubs, 122 competitions, 39 name pools, 150 referees, 27,244 players, 1,112 staff, and 11,147 fixtures. These counts must be updated deliberately, not discovered through failures.
- `Country.strength` is a 1–5 legacy tier. The new foreign model uses `fifaRank`; `strength` stays for compatibility and coarse display.
- `SCHEMA_VERSION` remains `1`. `fifaRank` is an **optional** country field so old exports still parse.

---

## 4. Current State

| Item | Current value |
|---|---:|
| Country records | 211 |
| Nations with a domestic league | 29 |
| Domestic leagues | 34 (29 tier 1, 5 tier 2) |
| Domestic cups | 29 |
| Domestic super cups | 29 |
| Continental competitions | 18 (C1/C2/C3 × 6) |
| Continental super cups | 6 |
| Youth leagues | 6 |
| Total competitions | 122 |
| Clubs | 556 (454 tier 1, 102 tier 2) |
| Name pools | 39 |
| Referees | 150 |
| Players in season 1 | 27,244 |
| Staff in season 1 | 1,112 |
| Fixtures in season 1 | 11,147 |

Current continental structure:

- Each confederation runs C1, C2, and C3 with the same club count: UEFA 36, CONMEBOL 24, CONCACAF 16, AFC 24, CAF 16, OFC 8.
- C3 is filled by the highest-reputation clubs not already in C1/C2. There is no guarantee that every country is represented.
- C1/C2 slots are explicit per-league maps in `src/sim/schedule/continental.ts`.
- Youth leagues use 32 clubs for UEFA/CONMEBOL/CONCACAF/AFC/CAF and 16 for OFC, with explicit per-league slot maps in `src/sim/schedule/youth.ts`.

Current foreign model:

- `FOOTBALL_POWERS` lists 39 nations.
- `minimumForeignOriginStrength` filters by club reputation and `Country.strength`.
- All senior squads generate 8–13 foreign players regardless of club level; U19 squads generate 2–5.
- This allows unrealistic outcomes at both ends: a small club can sign too many foreigners, and the strength bands are too coarse to enforce a top-100 rule.

The existing FIFA-ranking club rebalance is already implemented: `targetAbility = 26 + reputation * 0.53`, exponential player values, and calibrated budgets. This expansion reuses those formulas and budget bands rather than replacing them.

---

## 5. Approaches Considered

### Approach 1 — Full domestic parity (chosen)

Each new nation gets a league, domestic cup, and domestic super cup. All nations get a C3 path; C1/C2 places are redistributed. This is the most consistent with the existing 29 nations, gives every nation a complete season, and makes the database feel like a real global football world. Cost: 366 new clubs, 102 new competitions, 366 club logos, 102 competition logos.

### Approach 2 — League + cup, no super cup

Saves 34 competitions and 34 fixtures, but still requires the same 366 clubs and club logos. The savings are small relative to the data effort, and it breaks the existing “every nation has a full domestic pyramid” pattern. Rejected because it does not materially reduce the hard work while reducing consistency.

### Approach 3 — League only

The smallest data volume (~340 clubs), but the domestic season is shallow and unlike every existing nation. Rejected because it fails the “full parity” requirement and would make new nations feel like second-class entries.

**Decision:** Approach 1, with simulation-scaled league sizes (8–12 clubs) to keep the fixture and asset volume manageable.

---

## 6. Chosen Approach: Full Domestic Parity

Each new nation gets:

1. A tier-1 domestic league with a double round-robin format.
2. A domestic knockout cup containing all clubs from that nation.
3. A domestic super cup between the league champion and cup winner (or the top two clubs in season 1).
4. At least one C3 continental place, plus C1/C2 places for the strongest new leagues.
5. Youth-league access through the existing confederation youth pyramid.

The expansion is deliberately **zero-sum for C1/C2**: the total number of C1 and C2 clubs per confederation does not change. New leagues receive places by reducing the places of existing leagues. C3 keeps its current size, but the selection algorithm gains a **one-club-per-country guarantee**.

---

## 7. Country & League Plan

### 7.1 Selection criteria

Countries were selected using, in order:

1. **FIFA rank on 7 October 2026** — 32 of 34 are top 100.
2. **Real professional league infrastructure** — a stable top division with real clubs and a national cup.
3. **Continental competitiveness** — clubs that regularly appear in confederation competitions.
4. **Confederation balance** — every confederation gets new depth; CONMEBOL is completed.
5. **OFC depth** — the two strongest OFC nations outside New Zealand/Fiji are included even though they are outside the top 100.

Countries with a higher FIFA rank but a weaker professional structure, or a much smaller domestic footprint, are deferred to a later wave. The deferred list is explicit in §7.3.

### 7.2 Selected countries

League size is the simulation scale used in this design, not a claim about the exact real-world league size. The C1/C2 column is the number of clubs from that league in each of C1 and C2. All new leagues are tier 1.

| # | Country | ID | Conf. | FIFA rank | League | ID | Clubs | C1/C2 | Top-club reputation band |
|---:|---|---|---|---:|---|---|---:|---:|---|
| 1 | Switzerland | `country:sui` | UEFA | 12 | Swiss Super League | `competition:sui-super-league` | 12 | 2/2 | 74–78 |
| 2 | Croatia | `country:cro` | UEFA | 14 | HNL | `competition:cro-hnl` | 10 | 1/1 | 74–78 |
| 3 | Denmark | `country:den` | UEFA | 21 | Superliga | `competition:den-superliga` | 12 | 1/1 | 74–78 |
| 4 | Austria | `country:aut` | UEFA | 22 | Bundesliga | `competition:aut-bundesliga` | 12 | 1/1 | 76–80 |
| 5 | Norway | `country:nor` | UEFA | 19 | Eliteserien | `competition:nor-eliteserien` | 12 | 1/1 | 72–76 |
| 6 | Sweden | `country:swe` | UEFA | 34 | Allsvenskan | `competition:swe-allsvenskan` | 12 | 1/1 | 70–74 |
| 7 | Poland | `country:pol` | UEFA | 37 | Ekstraklasa | `competition:pol-ekstraklasa` | 12 | 1/1 | 70–74 |
| 8 | Ukraine | `country:ukr` | UEFA | 36 | Ukrainian Premier League | `competition:ukr-premier-league` | 12 | 1/1 | 76–80 |
| 9 | Ecuador | `country:ecu` | CONMEBOL | 24 | LigaPro | `competition:ecu-ligapro` | 12 | 2/2 | 68–72 |
| 10 | Paraguay | `country:par` | CONMEBOL | 33 | Primera División | `competition:par-primera-division` | 10 | 1/1 | 68–72 |
| 11 | Venezuela | `country:ven` | CONMEBOL | 49 | Liga FUTVE | `competition:ven-liga-futve` | 10 | 1/1 | 58–62 |
| 12 | Peru | `country:per` | CONMEBOL | 53 | Liga 1 | `competition:per-liga-1` | 12 | 1/1 | 64–68 |
| 13 | Bolivia | `country:bol` | CONMEBOL | 78 | División Profesional | `competition:bol-division-profesional` | 10 | 1/1 | 60–64 |
| 14 | Canada | `country:can` | CONCACAF | 27 | Canadian Premier League | `competition:can-canadian-premier-league` | 8 | 2/2 | 58–62 |
| 15 | Panama | `country:pan` | CONCACAF | 46 | Liga Panameña de Fútbol | `competition:pan-lpf` | 10 | 1/1 | 55–60 |
| 16 | Honduras | `country:hon` | CONCACAF | 67 | Liga Nacional | `competition:hon-liga-nacional` | 10 | 1/1 | 60–64 |
| 17 | Jamaica | `country:jam` | CONCACAF | 69 | Jamaica Premier League | `competition:jam-premier-league` | 10 | 1/1 | 52–58 |
| 18 | Curaçao | `country:cuw` | CONCACAF | 80 | Promé Divishon | `competition:cuw-prome-divishon` | 8 | 0/0 | 45–50 |
| 19 | Haiti | `country:hai` | CONCACAF | 84 | Ligue Haïtienne | `competition:hai-ligue-haitienne` | 10 | 0/0 | 45–52 |
| 20 | Iran | `country:irn` | AFC | 23 | Persian Gulf Pro League | `competition:irn-persian-gulf-pro-league` | 12 | 2/2 | 70–74 |
| 21 | Uzbekistan | `country:uzb` | AFC | 59 | Super League | `competition:uzb-super-league` | 10 | 1/1 | 62–66 |
| 22 | Qatar | `country:qat` | AFC | 60 | Stars League | `competition:qat-stars-league` | 10 | 1/1 | 68–72 |
| 23 | Iraq | `country:irq` | AFC | 63 | Iraq Stars League | `competition:irq-stars-league` | 12 | 1/1 | 60–64 |
| 24 | United Arab Emirates | `country:uae` | AFC | 65 | UAE Pro League | `competition:uae-pro-league` | 10 | 1/1 | 68–72 |
| 25 | Jordan | `country:jor` | AFC | 72 | Jordanian Pro League | `competition:jor-pro-league` | 10 | 0/0 | 58–62 |
| 26 | Oman | `country:oma` | AFC | 81 | Oman Professional League | `competition:oma-professional-league` | 10 | 0/0 | 55–60 |
| 27 | Senegal | `country:sen` | CAF | 18 | Ligue 1 | `competition:sen-ligue-1` | 12 | 1/1 | 60–64 |
| 28 | Ivory Coast | `country:civ` | CAF | 29 | Ligue 1 | `competition:civ-ligue-1` | 12 | 1/1 | 62–66 |
| 29 | Nigeria | `country:nga` | CAF | 30 | Nigeria Premier Football League | `competition:nga-npfl` | 12 | 1/1 | 62–66 |
| 30 | DR Congo | `country:cod` | CAF | 40 | Linafoot | `competition:cod-linafoot` | 12 | 1/1 | 64–68 |
| 31 | Cameroon | `country:cmr` | CAF | 42 | Elite One | `competition:cmr-elite-one` | 12 | 1/1 | 60–64 |
| 32 | Mali | `country:mli` | CAF | 47 | Ligue 1 | `competition:mli-ligue-1` | 10 | 1/1 | 56–60 |
| 33 | Solomon Islands | `country:sol` | OFC | 152 | Telekom S-League | `competition:sol-telekom-s-league` | 8 | 1/1 | 38–42 |
| 34 | New Caledonia | `country:ncl` | OFC | 156 | Super Ligue | `competition:ncl-super-ligue` | 10 | 1/1 | 40–44 |

### 7.3 Deferred candidates

These nations are top-100 or near-top-100 but are intentionally deferred to a later wave. They can be added with the same pipeline once this wave is stable.

- **UEFA:** Serbia (44), Greece (41), Czechia (51), Hungary (38), Wales (39), Republic of Ireland (56), Israel (77), Kosovo (76), Montenegro (79), Bulgaria (90), Belarus (94), Albania (66), North Macedonia (71), Iceland (73), Georgia (74), Finland (75), Bosnia and Herzegovina (57).
- **CONCACAF:** Guatemala, El Salvador, Trinidad and Tobago, and other top-100/near-top-100 nations.
- **AFC:** Thailand (93), China PR (96), Bahrain (97), Tajikistan (100).
- **CAF:** Tunisia (61), Burkina Faso (62), Cabo Verde (68), Ghana (70), Guinea (82), Angola (83), Gabon (85), Uganda (87), Benin (89), Zambia (91), Mozambique (98).
- **OFC:** no remaining top-100 nation beyond New Zealand.

The deferred list is a scope boundary, not a claim that these nations are unimportant. It keeps the first wave at 34 nations / 366 clubs / 366 club logos.

### 7.4 League sizes and totals

New leagues use **8–12 clubs**:

- 8 clubs: Canada, Curaçao, Solomon Islands.
- 10 clubs: Croatia, Paraguay, Venezuela, Bolivia, Panama, Honduras, Jamaica, Haiti, Uzbekistan, Qatar, UAE, Jordan, Oman, Mali, New Caledonia.
- 12 clubs: Switzerland, Denmark, Austria, Norway, Sweden, Poland, Ukraine, Ecuador, Peru, Iran, Iraq, Senegal, Ivory Coast, Nigeria, DR Congo, Cameroon.

Totals:

| Confederation | New nations | New clubs | New leagues | New cups | New super cups |
|---|---:|---:|---:|---:|---:|
| UEFA | 8 | 94 | 8 | 8 | 8 |
| CONMEBOL | 5 | 54 | 5 | 5 | 5 |
| CONCACAF | 6 | 56 | 6 | 6 | 6 |
| AFC | 7 | 74 | 7 | 7 | 7 |
| CAF | 6 | 70 | 6 | 6 | 6 |
| OFC | 2 | 18 | 2 | 2 | 2 |
| **Total** | **34** | **366** | **34** | **34** | **34** |

World totals after the expansion:

| Item | New total |
|---|---:|
| Nations with a domestic league | 63 |
| Leagues | 68 (63 tier 1 + 5 tier 2) |
| Domestic cups | 63 |
| Domestic super cups | 63 |
| Continental competitions | 18 |
| Continental super cups | 6 |
| Youth leagues | 6 |
| **Total competitions** | **224** |
| Clubs | 922 (820 tier 1 + 102 tier 2) |
| Players in season 1 | 45,178 |
| Staff in season 1 | 1,844 |
| Referees | 240 |
| Fixtures in season 1 (estimated) | 15,143 |

The fixture estimate is the current 11,147 plus 3,630 new league matches, 332 new cup matches, and 34 new super-cup matches. Continental and youth fixture counts do not change. The exact count will be locked by a snapshot test after the seed data is generated.

---

## 8. Competition Structure

### 8.1 Domestic competitions

Every new nation gets three competitions:

| Type | ID pattern | Format | Team count |
|---|---|---|---|
| League | `competition:<country>-<league-slug>` | `double_round_robin` | 8–12 |
| Domestic cup | `competition:<country>-<cup-slug>` | `single_elimination` | Same as league club count |
| Domestic super cup | `competition:<country>-super-cup` | `single_match_final` | 2 |

Cup names use the real national cup where one exists. Super cups use the real national super cup where one exists; for nations without a real super cup, a clearly labelled “National Super Cup” is a simulation convention. This matches the existing project’s treatment of domestic super cups and avoids inventing a new club competition with a false historical claim.

The 34 cup IDs should be added to `DOMESTIC_CUPS` for clarity, even though `initializeDomesticCups` auto-discovers cup competitions from `GameState.competitions`. The 34 super-cup IDs must be added to `DOMESTIC_SUPER_CUPS`, `SUPER_CUP_LEAGUES`, and `SUPER_CUP_CUPS` because `initializeSuperCups` iterates `ALL_SUPER_CUPS`.

### 8.2 Continental C1/C2 redistribution

C1 and C2 keep their current per-confederation sizes: UEFA 36, CONMEBOL 24, CONCACAF 16, AFC 24, CAF 16, OFC 8. The tables below show `C1/C2` per league. Existing leagues not listed keep their current values; every new league is listed.

**UEFA (36):**

```
ENG 4/4, ESP 4/4, ITA 4/4, GER 3/3, FRA 3/3, POR 2/2, NED 2/2, BEL 2/2, TUR 2/2, SCO 1/1,
SUI 2/2, CRO 1/1, DEN 1/1, AUT 1/1, NOR 1/1, SWE 1/1, POL 1/1, UKR 1/1
```

**CONMEBOL (24):**

```
BRA 5/5, ARG 5/5, COL 3/3, CHI 3/3, URU 2/2,
ECU 2/2, PAR 1/1, VEN 1/1, PER 1/1, BOL 1/1
```

**CONCACAF (16):**

```
USA 5/5, MEX 5/5, CRC 1/1,
CAN 2/2, PAN 1/1, HON 1/1, JAM 1/1, CUW 0/0, HAI 0/0
```

**AFC (24):**

```
JPN 5/5, KSA 5/5, KOR 3/3, AUS 3/3, VIE 2/2,
IRN 2/2, UZB 1/1, QAT 1/1, IRQ 1/1, UAE 1/1, JOR 0/0, OMA 0/0
```

**CAF (16):**

```
EGY 3/3, MAR 3/3, RSA 2/2, ALG 2/2,
SEN 1/1, CIV 1/1, NGA 1/1, COD 1/1, CMR 1/1, MLI 1/1
```

**OFC (8):**

```
NZL 3/3, FIJ 3/3, SOL 1/1, NCL 1/1
```

Each confederation’s C1 sum and C2 sum equal its `clubCount`; this is enforced by the existing allocation assertion. Countries with `0/0` still get at least one C3 club through the guarantee in §8.3.

### 8.3 C3 country guarantee

`selectConfederationClubs` currently fills C3 with the highest-reputation remaining clubs. Change it to:

1. Build the candidate pool of non-relegated clubs in the confederation not already in C1/C2.
2. For each country in `config.countries`, select the best available candidate by `tier`, then reputation, then name/id. Add it to C3.
3. Fill the remaining C3 places with the best remaining candidates by the same ordering.
4. Assert that C3 has exactly `config.clubCount` clubs and that no club appears in more than one continental competition.

Country counts are below C3 capacity in every confederation, so the guarantee cannot overflow:

| Confederation | Countries after expansion | C3 places |
|---|---:|---:|
| UEFA | 18 | 36 |
| CONMEBOL | 10 | 24 |
| CONCACAF | 9 | 16 |
| AFC | 12 | 24 |
| CAF | 10 | 16 |
| OFC | 4 | 8 |

This guarantees that every new nation has a continental representative without changing the continental match format or team counts.

### 8.4 Youth league slot redistribution

Youth league sizes stay unchanged: 32 clubs for UEFA, CONMEBOL, CONCACAF, AFC, CAF; 16 for OFC. The per-league slot maps are redistributed as follows. Existing leagues not listed keep their current values.

**UEFA (32):**

```
ENG 3, ESP 3, ITA 3, GER 3, FRA 3, POR 1, NED 1, BEL 1, TUR 1, SCO 1,
SUI 2, CRO 2, DEN 2, AUT 2, NOR 1, SWE 1, POL 1, UKR 1
```

**CONMEBOL (32):**

```
BRA 6, ARG 6, COL 4, CHI 3, URU 3,
ECU 3, PAR 2, VEN 2, PER 2, BOL 1
```

**CONCACAF (32):**

```
USA 8, MEX 8, CRC 4,
CAN 3, PAN 2, HON 2, JAM 2, CUW 1, HAI 2
```

**AFC (32):**

```
JPN 6, KSA 6, KOR 4, AUS 3, VIE 2,
IRN 3, UZB 2, QAT 2, IRQ 1, UAE 1, JOR 1, OMA 1
```

**CAF (32):**

```
EGY 6, MAR 6, RSA 4, ALG 4,
SEN 3, CIV 3, NGA 3, COD 1, CMR 1, MLI 1
```

**OFC (16):**

```
NZL 5, FIJ 5, SOL 2, NCL 4
```

---

## 9. Club Data & Financial Calibration

### 9.1 Club selection rule

For each new league, select real clubs from the most recent top-flight season:

1. Prioritize clubs with the strongest historical/current reputation and continental participation.
2. Fill the league with real clubs from that country’s top division. No invented clubs.
3. Prefer clubs with a verified official crest on Wikipedia/Wikimedia. If a club has no usable crest, replace it with the next real club from the same league that does.
4. Do not reuse another club’s crest. Do not generate a crest.

The implementation plan will contain the full 366-club list. The design only fixes the selection rule and the league size.

### 9.2 Reputation and budget bands

Reputation uses the existing `targetAbility = 26 + reputation * 0.53` calibration. Budget bands are annual and approximate; exact values are set per club within the band. Ukraine clubs receive a 30% budget reduction to reflect the war’s impact on the domestic game, while keeping their historical reputation.

| Group | Leagues | Top-club reputation | Mid-club reputation | Lower-club reputation | Top transfer / wage | Mid transfer / wage | Lower transfer / wage |
|---|---|---|---:|---:|---:|---|---|---|
| A — UEFA | SUI, CRO, DEN, AUT, NOR, SWE, POL, UKR | 70–80 | 60–69 | 50–59 | €5–15m / €10–30m | €1–5m / €3–10m | €0.3–1m / €1–3m |
| B — CONMEBOL | ECU, PAR, PER | 64–72 | 56–63 | 48–55 | €2–6m / €5–12m | €0.5–2m / €2–5m | €0.2–0.8m / €1–3m |
| B — CONMEBOL | VEN, BOL | 58–64 | 50–57 | 42–49 | €1–3m / €3–8m | €0.3–1m / €1–3m | €0.1–0.4m / €0.5–1.5m |
| C — CONCACAF | CAN, PAN, HON, JAM | 52–64 | 46–53 | 38–45 | €0.5–2m / €1.5–5m | €0.2–0.7m / €0.8–2m | €0.05–0.25m / €0.3–0.8m |
| C — CONCACAF | CUW, HAI | 45–52 | 38–44 | 30–37 | €0.2–0.8m / €0.6–2m | €0.08–0.25m / €0.3–0.8m | €0.02–0.08m / €0.1–0.3m |
| D — AFC | IRN, QAT, UAE | 68–74 | 58–67 | 50–57 | €2–8m / €5–15m | €0.5–2m / €2–6m | €0.2–0.8m / €1–3m |
| D — AFC | UZB, IRQ, JOR, OMA | 58–66 | 50–57 | 42–49 | €1–4m / €3–10m | €0.3–1.2m / €1–3m | €0.1–0.4m / €0.5–1.5m |
| E — CAF | SEN, CIV, NGA, COD, CMR | 60–68 | 50–59 | 42–49 | €0.5–2m / €1.5–5m | €0.2–0.6m / €0.6–1.8m | €0.05–0.2m / €0.2–0.8m |
| E — CAF | MLI | 56–60 | 46–55 | 38–45 | €0.3–1m / €1–3m | €0.1–0.35m / €0.4–1m | €0.03–0.1m / €0.15–0.5m |
| F — OFC | SOL, NCL | 38–44 | 32–37 | 26–31 | €0.02–0.08m / €0.08–0.25m | €0.01–0.03m / €0.04–0.1m | €0.005–0.02m / €0.02–0.06m |

All values are integers rounded to €1,000 or €10,000. Reputations stay within 25–99 and use the existing validation.

### 9.3 Club record shape

Every new club uses the existing `Club` shape:

```json
{
  "id": "club:sui-young-boys",
  "name": "BSC Young Boys",
  "shortName": "Young Boys",
  "countryId": "country:sui",
  "city": "Bern",
  "stadium": "Stadion Wankdorf",
  "capacity": 31789,
  "founded": 1898,
  "colors": { "primary": "#FFDD00", "secondary": "#000000" },
  "logo": "/assets/clubs/sui-young-boys.svg",
  "reputation": 78,
  "transferBudget": 12000000,
  "wageBudget": 24000000,
  "competitionId": "competition:sui-super-league",
  "tier": 1,
  "promotionHistory": []
}
```

The example above illustrates the shape; the implementation plan will verify each real value.

---

## 10. Real Logos & Asset Pipeline

### 10.1 Club logos

- **366 new clubs, 366 real crests.** No generated crests, no placeholder crest borrowed from another club.
- Source: Wikipedia/Wikimedia club pages. The crest is usually the page image or the infobox `logo`/`badge` image.
- Local target: `public/assets/clubs/<country>-<club-slug>.<ext>`.
- Manifest entry: `clubs["/assets/clubs/<country>-<club-slug>.<ext>"] = "<direct Wikimedia image URL>"`.
- Validation:
  - URL host is one of the allowlisted hosts.
  - Local file exists, is non-empty, and has an image extension (`.svg`, `.png`, `.jpg`, `.jpeg`, `.webp`).
  - The club’s `logo` field points to the local file.
  - No two clubs share the same local logo path.

### 10.2 Competition logos

- 34 league logos, 34 cup logos, 34 super-cup logos.
- Source: official competition logo on Wikipedia/Wikimedia where available.
- If a domestic super cup has no official logo, use the national federation logo as a real, documented fallback. Never generate a competition crest.
- Local target: `public/assets/competitions/<competition-id-slug>.<ext>`.
- Manifest entry under `competitions`.

### 10.3 Asset pipeline

Use a one-off Node script under `scripts/` (kept in the repo for reproducibility) to:

1. Read a curated source table of clubs/competitions and Wikipedia page titles.
2. Resolve the official logo image URL from the Wikipedia page.
3. Download the image to the local asset path.
4. Update `src/data/assets-manifest.json`.
5. Fail loudly on missing files, duplicate URLs, non-image responses, or disallowed hosts.

The script is a development tool, not part of the app runtime. The app continues to serve local files and keep the manifest mapping.

### 10.4 Fallback policy

- **Club:** if no verified official crest exists, replace the club with the next real club from the same league that does have one. Do not invent a crest and do not reuse another club’s crest.
- **Competition:** if no official competition logo exists, use the national federation logo as a real fallback and document the choice in the manifest or a comment in the seed data.
- **No exceptions:** a generated or AI-created crest is never acceptable.

---

## 11. Name Pools & Referees

### 11.1 New name pools

The world grows from 39 to **64 name pools**. Twenty-five new pools are needed; the other nine new nations already have pools (SUI, CRO, DEN, NOR, SWE, SEN, CIV, NGA, CMR).

New pools:

- **UEFA:** AUT, POL, UKR
- **CONMEBOL:** ECU, PAR, VEN, PER, BOL
- **CONCACAF:** CAN, PAN, HON, JAM, CUW, HAI
- **AFC:** IRN, UZB, QAT, IRQ, UAE, JOR, OMA
- **CAF:** COD, MLI
- **OFC:** SOL, NCL

Each pool has at least **24 first names** and **24 last names**, culturally appropriate and not copied from a real player. The existing pools already meet the ≥20 requirement; new pools should meet ≥24 to leave room for duplicate avoidance.

Every country with a league must have a pool. Ghana keeps its existing pool even though it has no league in this wave, because it is used as a foreign origin.

### 11.2 Referee count and distribution

- Increase `REFEREE_COUNT` from 150 to **240**.
- Generate referees from **all countries with a name pool**, not just the old 39 `FOOTBALL_POWERS`.
- Weight the random distribution by FIFA rank band so stronger football nations produce more referees:
  - rank 1–10: weight 5
  - rank 11–30: weight 4
  - rank 31–60: weight 3
  - rank 61–100: weight 2
  - rank 101+: weight 1
- Seed at least one referee per pool country when `count >= poolCount`, then fill the remainder by weighted picks.
- All names remain fictional and are generated from the country’s name pool.

### 11.3 Fictional names guarantee

- Player, coach, and referee names come only from name pools.
- No real player/coach/referee names are imported.
- Name pools contain common given/family names, not famous footballers.
- The test suite validates that every generated person’s nationality has a pool and that names are non-empty.

---

## 12. FIFA Ranking Data & Foreign Player Model

### 12.1 `fifaRank` country field

Add an optional `fifaRank` to the `Country` type and schema:

```ts
export interface Country {
  id: CountryId;
  name: string;
  code: string;
  flagCode: string;
  confederation: Confederation;
  strength: 1 | 2 | 3 | 4 | 5;
  fifaRank?: number | null;
}
```

Schema:

```ts
fifaRank: z.number().int().min(1).max(300).nullable().optional(),
```

Populate `fifaRank` in `src/data/seed/countries.json` for all 211 countries from the 7 October 2026 snapshot. Rank 1 is the strongest; `null` means unranked/non-FIFA. The implementation must validate:

- all 211 seed countries are matched to a ranking row,
- ranks are unique,
- the 34 new countries have the ranks in §7.2.

The mapping uses a manual alias table for FIFA naming differences (e.g. `IR Iran` → Iran, `Congo DR` → DR Congo, `Côte d’Ivoire` → Ivory Coast, `Korea Republic` → South Korea, `China PR` → China, `USA` → United States, `UAE` → United Arab Emirates, `Czechia` → Czech Republic, `Cabo Verde` → Cape Verde).

`Country.strength` remains in the type for compatibility, but the foreign model no longer uses it. `FOOTBALL_POWERS` is removed; the source of truth becomes `Country.fifaRank` plus the set of available name pools.

### 12.2 Club recruitment tiers and foreign counts

Define a recruitment tier from club reputation:

| Tier | Reputation | Origin pool | Senior foreign count | Senior naturalized | U19 foreign | U19 naturalized | Staff foreign chance |
|---|---|---:|---:|---:|---:|---:|---:|
| Elite | ≥85 | Global top 100 + global 0.01% tail | 10–14 | 2 | 3–5 | 1 | 0.50 |
| Strong | 75–84 | Global top 100 + global 0.01% tail | 7–11 | 2 | 2–4 | 1 | 0.40 |
| Mid | 60–74 | Same confederation top 100 + global 0.01% tail | 4–7 | 1 | 1–3 | 1 | 0.30 |
| Lower | <60 | Same confederation, all ranks | 2–4 | 1 | 0–2 | 0 | 0.15 |

For reputation <50, senior foreign count is 0–2 and U19 foreign count is 0–1. These ranges replace the current fixed 8–13 senior and 2–5 U19 foreign counts. The exact integer ranges may be tuned by the builder within these bounds, but the tier ordering is fixed.

### 12.3 Origin weights and the 0.01% tail

`foreignOriginChoices` returns weighted country choices. The weights are:

| Rank band | Weight |
|---|---:|
| 1–10 | 8 |
| 11–30 | 5 |
| 31–60 | 3 |
| 61–100 | 1 |
| 101–150 (lower-tier regional pool only) | 1.5 |
| 151+ (lower-tier regional pool only) | 1.0 |

The 0.01% tail is implemented as an explicit weight, not a post-hoc random check:

```
tailWeight = totalTop100Weight * 0.0001
```

For **elite**, **strong**, and **mid** clubs, distribute `tailWeight` across all outside-top-100 countries that have a name pool. This makes the probability of an outside-top-100 foreign player exactly ~0.01% per foreign player, including at Bayern Munich. The tail is global, even for mid clubs, so the literal requirement is met.

For **lower** clubs, outside-top-100 countries in the same confederation are part of the normal regional pool and use the 1.5/1.0 weights. They are not subject to the 0.01% cap because lower-league regional recruitment is the realistic case; the absurd case the user cares about is an elite club signing a low-ranked player.

The club’s own country is always excluded. If a club’s filtered top-100 pool is empty (for example, a New Zealand club excludes the only OFC top-100 country), fall back to the confederation regional pool.

### 12.4 Naturalized players and U19

- Naturalized players keep the current semantics: birth country is foreign, nationality is the club’s country, `naturalized: true`.
- The birth country is drawn from the same weighted origin pool.
- Lower-tier clubs generate few or no naturalized players; elite clubs keep the current two.
- U19 squads use the same origin model but lower foreign counts.

### 12.5 Foreign-model tests

Deterministic tests (preferred, no flakiness):

1. For Bayern Munich, `foreignOriginChoices` contains no rank >100 in the main pool; the sum of rank >100 weights divided by the total is ≤ `0.0002`.
2. For an elite club, every choice has `fifaRank <= 100` except the tail entries.
3. For a mid club, every non-tail choice is in the same confederation.
4. For a lower club, all choices are in the same confederation, and outside-top-100 choices have positive weight.
5. The club’s own country is never in the choices.
6. Every choice has a name pool.

Seeded simulation tests:

7. Generate 10,000 foreign origin draws for Bayern; outside-top-100 frequency is ≤ 0.0002.
8. Generate a Solomon Islands squad; senior foreign count is ≤ 2 and all foreign origins are OFC.
9. Generate 20 squads for a top club and a lower club; the top club’s average foreign count is materially higher.

Statistical tests use fixed seeds and generous bounds to avoid flakiness.

---

## 13. Simulation & Performance Impact

### 13.1 Counts

| Item | Current | New |
|---|---:|---:|
| Countries | 211 | 211 |
| Nations with a league | 29 | 63 |
| Leagues | 34 | 68 |
| Competitions | 122 | 224 |
| Clubs | 556 | 922 |
| Players | 27,244 | 45,178 |
| Staff | 1,112 | 1,844 |
| Referees | 150 | 240 |
| Fixtures (season 1) | 11,147 | ~15,143 |

The player and staff counts are exact: 922 × 49 = 45,178, and 922 × 2 = 1,844. The fixture count is the current count plus 3,630 league, 332 cup, and 34 super-cup matches; it will be locked by a test after the seed data is generated.

### 13.2 Performance budget and fallback

- `advanceWeek` must stay under the existing 8-second test budget with the expanded world.
- `createNewGame` should be measured and given a generous budget (for example, <60 seconds on the development machine); the existing test only asserts the week budget.
- The full-career test must complete within its 120-second budget.
- If the fixture volume causes a regression, reduce the largest new leagues from 12 to 10 clubs first. The league sizes are simulation scale and can be lowered without changing the country list or competition structure.
- If the logo/asset volume makes the build slow, keep the assets under `public/` (served statically) and avoid importing them into the JS bundle.

---

## 14. Schema, Type, and Code Changes

### 14.1 Country

- `src/domain/types.ts`: add `fifaRank?: number | null` to `Country`.
- `src/domain/schema.ts`: add optional `fifaRank` to `countrySchema`.
- `src/data/seed/countries.json`: add `fifaRank` to all 211 records.
- `src/features/display.ts` and `src/test/fixtures.ts`: add `fifaRank` where a country literal is constructed, or rely on the optional field.
- No `SCHEMA_VERSION` bump; old saves without `fifaRank` remain valid.

### 14.2 Constants and generation

- `src/domain/constants.ts`: remove `FOOTBALL_POWERS`.
- `src/sim/generation/foreignOrigins.ts`: replace `minimumForeignOriginStrength` with `foreignOriginTier` / rank-band logic; keep `foreignOriginChoices` as the single origin API.
- `src/sim/generation/players.ts`: replace fixed foreign/naturalized counts with tier-based counts.
- `src/sim/generation/staff.ts`: foreign chance by recruitment tier.
- `src/sim/generation/referees.ts`: all pool countries, rank-weighted, 240 referees.
- `src/sim/generation/world.ts`: `REFEREE_COUNT = 240`.

### 14.3 Schedule

- `src/sim/schedule/continental.ts`:
  - add the 34 new countries to `CONFEDERATION_PYRAMIDS[].countries`;
  - add the new per-league C1/C2 slots;
  - keep `clubCount` unchanged;
  - add the C3 one-club-per-country guarantee.
- `src/sim/schedule/youth.ts`: add the new per-league youth slots from §8.4.
- `src/sim/schedule/cup.ts`: add the 34 new cup IDs to `DOMESTIC_CUPS`.
- `src/sim/schedule/supercup.ts`: add the 34 new super-cup IDs and `SUPER_CUP_LEAGUES` / `SUPER_CUP_CUPS` entries.

### 14.4 Seed data

- `src/data/seed/competitions.json`: add 102 competitions (34 leagues, 34 cups, 34 super cups).
- `src/data/seed/clubs/*.json`: add 34 club files with 366 clubs.
- `src/data/seed/name-pools.json`: add 25 pools.
- `src/data/assets-manifest.json`: add 366 club and 102 competition entries.
- `public/assets/clubs/`: add 366 logo files.
- `public/assets/competitions/`: add 102 logo files.

### 14.5 UI copy

- `src/features/competitions/CompetitionsPage.tsx`: update hardcoded “29 active football nations” to “63 active football nations”.
- If the longer list is unwieldy, add a lightweight confederation filter. This is a builder call, not a blocker.
- No other UI redesign is required.

---

## 15. Test Plan

### 15.1 Seed-data tests

- 211 countries, 211 unique IDs, 211 flag codes; all countries have `fifaRank` 1–211 or null; ranks are unique.
- 64 name pools; every country with a league has a pool; every pool has ≥20 first and ≥20 last names; 25 new pools match the list in §11.1.
- 224 competitions; 68 leagues (63 tier 1, 5 tier 2); 63 cups; 63 domestic super cups; 18 continental; 6 continental super cups; 6 youth.
- 922 clubs; 820 tier 1; 102 tier 2; unique IDs.
- Each new league’s club count equals its `teamCount`; each new cup’s `teamCount` equals the country’s club count; each new super cup has `teamCount: 2`.
- 366 new clubs have a local logo file, a manifest entry, and a unique logo path.
- 102 new competitions have a local logo file and a manifest entry.

### 15.2 Generation tests

- `createNewGame`: 922 clubs, 45,178 players, 1,844 staff, 240 referees, 15,143 fixtures, one season, 2025.
- Each new league has the expected number of fixtures.
- Each new domestic cup and super cup initializes and completes in a full season.
- Every new nation has at least one club in its C3 competition.
- C1/C2 totals per confederation equal the configured `clubCount`.
- No club appears in more than one continental competition; no club appears in more than one domestic league or cup.
- Youth league slot totals per confederation are 32/32/32/32/32/16; new nations are represented.

### 15.3 Foreign-model tests

See §12.5. Add a test that a Bayern squad generated with a fixed seed contains no outside-top-100 foreign player, or at most the deterministic tail allows it. The deterministic weight assertion is the primary guard.

### 15.4 Import/export and performance

- Old export without `fifaRank` still parses (optional field).
- New expanded world passes `assertReferentialIntegrity` and export/import round-trip.
- `advanceWeek` stays under 8 seconds; full career stays under 120 seconds.
- `npm run build` passes.

### 15.5 Fictional-name checks

- Every generated player/coach/referee has a non-empty first/last/display/full name.
- Every generated person’s nationality has a name pool.
- No generated person is copied from a real-person list; this is enforced by construction, not by a brittle name blacklist.

---

## 16. Implementation Phases

1. **Data foundation**
   - Add `fifaRank` to the type/schema and all 211 country records.
   - Add the 25 name pools.
   - Remove `FOOTBALL_POWERS` and update the dependent tests.
2. **Competition and club seed**
   - Add the 34 league, 34 cup, and 34 super-cup competition records.
   - Add the 366 club records in 34 JSON files.
   - Add the continental/youth slot tables and the C3 guarantee.
3. **Assets**
   - Source and download 366 club crests and 102 competition logos.
   - Update `assets-manifest.json`; run the logo validation tests.
4. **Generation model**
   - Rewrite `foreignOrigins.ts` with recruitment tiers, rank bands, and the 0.01% tail.
   - Update `players.ts`, `staff.ts`, and `referees.ts`.
5. **Test and count updates**
   - Update every hardcoded count: competitions, clubs, players, staff, referees, fixtures, pools.
   - Update the Competitions page copy.
6. **Full verification**
   - Run the full Vitest suite, full-career test, performance test, and production build.
   - Verify a sample of new clubs, logos, squads, continental allocations, and foreign-origin distributions.

The implementation plan will break these phases into small tasks with exact file paths and verification commands.

---

## 17. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| 366 real logos are slow or incomplete | Batch by confederation; use the scripted Wikipedia resolver; replace clubs without a verified crest; never fake one. |
| Some competitions lack official logos | Use the national federation logo as a real fallback for super cups; document it. |
| Fixture volume hurts performance | Measure early; reduce the largest new leagues from 12 to 10 clubs if needed. |
| Hardcoded test counts cause noisy failures | Update counts in one pass; prefer computed invariants where practical; keep exact snapshot counts in a single test helper. |
| FIFA rank mapping errors | Validate 211 unique ranks; fail loudly on unmatched countries; use a manual alias table. |
| Foreign model still produces odd nationalities | Deterministic weight tests + seeded simulation; tier-based foreign counts. |
| C3 guarantee overflows | Assert country count ≤ C3 capacity; add a test for each confederation. |
| New super cups for countries without a real one feel invented | Label them as simulation conventions; use real cup/league champions; do not claim a historical competition. |
| UI becomes too long | Add a confederation filter only if needed; this is a builder call. |
| Existing saves break | `fifaRank` is optional and `SCHEMA_VERSION` stays 1; add a backward-compatibility test. |

---

## 18. Decisions Left to the Builder

These are intentionally not fixed by this design:

- The exact 366-club list and each club’s city, stadium, capacity, founded year, and colors. The rule is real clubs, real metadata, real crests; replace a club if its crest cannot be verified.
- Exact reputation, transfer-budget, and wage-budget values within the bands in §9.2.
- The exact first/last name lists for the 25 new pools, within the ≥24/≥24 requirement.
- The exact logo URLs and the competition-logo fallback choices.
- Whether a lightweight confederation filter is added to the Competitions page.
- The exact fixture-count snapshot after the seed data is generated.
- Any minor tuning of the foreign-count ranges within the tier bounds in §12.2.

---

## 19. Approval

- [ ] User approves this design document.
- [ ] Builder check completed and any “theirs” questions resolved.
- [ ] `superpowers:writing-plans` invoked to produce the implementation plan.
- [ ] No product code written before approval.
