# Realistic International Tournament Hosting & Multi-Stadium Allocation Design

Date: 2026-12-07
Status: Approved

## 1. Intent & Why

International tournament host selection in the simulation currently relies mostly on FIFA rank and a small static list (`HOST_CAPABLE_COUNTRY_IDS`):
- **FIFA World Cup** (`selectWorldCupHosts` in `src/sim/international/qualifiers.ts`) picks 1–4 hosts from the top 6 ranked nations in one confederation that appear in `HOST_CAPABLE_COUNTRY_IDS`, without verifying whether a solo host or co-host group actually has enough stadiums, seating capacities, or football infrastructure to stage a World Cup.
- **Continental & Regional Cups** (`pickTournamentHosts` in `src/sim/international/tournaments.ts`) — UEFA Euro, AFC Asian Cup, CAF AFCON, CONMEBOL Copa América, CONCACAF Gold Cup, OFC Nations Cup, and regional cups — pick 1–4 hosts purely from the top 6 ranked participants with zero infrastructure or stadium checks.
- **Co-hosting geography** is ignored: picking 2–4 hosts inside a large confederation can pair geographically distant nations (e.g. Portugal + Azerbaijan + Sweden, or Japan + Qatar + Uzbekistan), while realistic cross-confederation neighboring bids (e.g. Spain + Portugal + Morocco) are impossible.
- **Venue supply & tournament stadium pools** (`src/sim/international/venues.ts`) derive stadiums exclusively from `state.clubs` (capped at 10). Major national and multi-purpose venues that are not club homes — Wembley, Stade de France, US NFL World Cup stadiums, Canada/Qatar/Saudi/Australia major venues — are missing. As a result, even the USA has only 1 stadium ≥ 40,000 in club seed data, and some host nations stage major tournaments across only 2–3 club venues instead of the 8–12+ stadiums expected of a World Cup or continental championship, with no stage-based assignment (opening/final in the largest stadiums).

The goal is to replace naive random host/venue selection with a **real-world criteria-driven hosting and multi-stadium venue system** across the World Cup and all international continental, youth, and regional tournaments.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Supplement club stadiums with real national & major non-club stadiums** in a dedicated seed dataset (`src/data/seed/major-stadiums.json`), merged and deduplicated with `state.clubs` so every nation's true hosting capacity is represented while preserving World Editor edits to club stadiums.
2. **Enforce real-world hosting criteria per competition** (stadium counts, tiered minimum capacities, and football development/infrastructure score) for **1, 2, 3, and 4 hosts**:
   - **1 host**: must independently satisfy 100% of the tournament's stadium tiers and infrastructure threshold.
   - **2–4 co-hosts**: combined stadium pool must satisfy 100% of the tournament's stadium tiers, and each individual co-host must meet a minimum per-host contribution (stadiums + infrastructure floor) so weak/venue-less nations cannot piggyback.
3. **Geographically coherent co-hosting**, grouping co-hosts by regional/geographic clusters and allowing curated **cross-confederation bordering corridors** for FIFA World Cup (e.g., Spain–Portugal–Morocco, Australia–New Zealand, Egypt–Saudi Arabia–Greece, etc.).
4. **Correct World Cup qualification slot accounting** when co-hosts span multiple confederations so the World Cup always stays at exactly 32 teams.
5. **Multi-stadium tournament venue pools & stage-aware allocation**: World Cup uses 8–12 distinct stadiums (Euro 10, Asian Cup 8, AFCON 6, Copa América 6–10, Gold Cup 8–12, U-20 World Cup 6–8, etc.) spread proportionally across co-hosts, assigning marquee matches (Opening Match, Final, Semi-Finals, Third-Place) to the highest-capacity stadiums meeting stage thresholds and distributing group/early knockout fixtures across the full tournament stadium pool.

### Non-Goals
- Changing the FIFA World Cup format from 32 teams to 48 teams (the game currently runs 32-team senior World Cup and 48-team U-20 World Cup; requirements are calibrated to the in-game format, with easy scaling if 48-team senior WC is added later).
- Simulating multi-year stadium construction, bidding elections, or temporary stadium expansion promises inside `GameState`.
- Changing `GameState` save schema or requiring save-file migrations.
- Redesigning UI screens (existing fixture venue display already reads `venueHostId`, `venueStadium`, `venueCity`).

### Anti-Goals
- **No "2–3 stadium World Cups"** in real worlds: a World Cup hosted by real-world nations must never run on just 2–3 stadiums when the host(s) qualify.
- **No unrealistic piggyback co-hosts**: e.g., Germany + San Marino or Brazil + Aruba must never be paired as World Cup co-hosts.
- **No silent 33-team World Cup bug**: cross-confederation co-hosting must never produce more than 32 finalists or negative confederation direct slots.
- **No breaking minimal synthetic test worlds**: tests that build tiny 4–16 team states with minimal or zero clubs must still gracefully fall back rather than returning empty hosts or throwing.

---

## 3. Constraints

- **Save compatibility**: Do not add mandatory fields to `GameState`, `Season`, `Club`, `Country`, or `Fixture` that break legacy saves parsed by `gameStateSchema` (`src/domain/schema.ts`). All new seed stadium data is loaded statically via `src/data/seedData.ts` (like `countries.json`) and merged on read with `state.clubs`.
- **Deterministic simulation**: All host selection, co-host clustering, and venue selection must use the passed `Rng` / deterministic seed strings — zero `Math.random()`.
- **Existing World Cup cycle invariants**:
  - Fresh save opens outside UEFA (`lastHostConfederationIndex < 0` starts in a non-UEFA confederation).
  - Rotation advances across confederations between cycles without repeating the immediately previous hosting confederation(s) when alternatives exist.
  - Sanctioned countries (`SANCTIONED_COUNTRIES`) and inactive national teams are never eligible to host.
  - Existing `WORLD_CUP_SLOTS` totals: UEFA 13 + CAF 5 + AFC 4 + CONMEBOL 4 + CONCACAF 3 + OFC 0 = 29 direct + 2 intercontinental playoff winners + 1 base host berth = 32 teams.
- **Golden test impact**: `src/test/simulationGolden.test.ts` snapshots 3 weeks of a full game including WCQ initialization. Changing World Cup host selection will change that golden hash; it must be re-verified and updated intentionally once all logic tests pass.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **A. Rule-Driven Host Eligibility Engine + Seed Major Stadiums + Geographic Cluster Table** *(Selected)* | Add `major-stadiums.json` merged with `state.clubs`, build a shared `hosting.ts` evaluator with real federation capacity tiers for 1–4 hosts, geographic/cross-confederation clusters, and stage-aware multi-stadium allocation in `venues.ts`. | Dynamic (respects World Editor edits and long-term save progression), realistic across all ~18 international tournaments, no `GameState` schema change. Slightly more logic than hardcoded presets, kept clean in one module. |
| **B. Curated Bid Presets + Supplemental Stadiums** | Hardcode fixed lists of solo hosts and co-host combos per tournament and pick weighted from presets. | Short code and guaranteed real-life pairings, but rigid: ignores World Editor stadium edits, cannot adapt to rising nations in long saves, and requires manually maintaining preset lists for ~18 tournaments. |
| **C. Dynamic Bidding + Stadium Construction Simulation** | Allow partially ready nations to commit to building/expanding stadiums ahead of tournaments and persist new stadiums in `GameState`. | Mirrors FIFA 2030/2034 bidding rules closely, but requires `GameState` schema changes, migrations, and lifecycle simulation far beyond current scope. |

**Decision**: The user selected **Approach A** (with supplemental non-club major stadiums merged with club stadiums, and geographically proximate co-hosting including cross-confederation bordering alliances).

---

## 5. Decided Design

### 5.1 Supplemental Major Stadiums Dataset (`src/data/seed/major-stadiums.json`)

- Create `src/data/seed/major-stadiums.json` storing real-world **national stadiums, major multi-purpose stadiums (NFL/AFL/Olympic), and marquee tournament venues** that are absent from or under-represented in `src/data/seed/clubs/*.json`.
- Entry shape:
  ```ts
  export interface SeedStadium {
    countryId: CountryId;
    stadium: string;
    city: string;
    capacity: number;
    aliases?: string[]; // optional alternate names to aid deduplication against club data
  }
  ```
- Export a cached read-only lookup (`getMajorStadiumsByCountry(countryId)`) from `src/data/seedData.ts`.
- **Venue Merging & Deduplication** (in `src/sim/international/venues.ts`):
  - New helper `getCountryStadiumPool(state, countryId)` collects:
    1. All stadiums from `state.clubs` belonging to `countryId` (non-empty stadium name, `capacity`).
    2. All stadiums from `major-stadiums.json` belonging to `countryId`, **whenever `state.clubs` is non-empty** (`Object.keys(state.clubs ?? {}).length > 0`). *(Builder-check call)*: When `state.clubs` is completely empty (club-less synthetic unit-test fixtures like `makeQualifiersState`), skip `major-stadiums.json` so club-backed nations like England/Germany are not artificially skewed behind JSON-only nations; `hosting.ts` instead routes club-less worlds through the infrastructure-free fallback path.
  - Both `deriveNationalTeamVenue` (national team home grounds for WCQ/Nations League/friendlies) and `deriveCountryVenues` read from `getCountryStadiumPool` so major national teams play home fixtures at their true national stadiums (e.g., Wembley for England, Stade de France for France) while keeping club-less synthetic tests untouched.
  - Deduplicate by normalized stadium name (case-insensitive, accent-stripped, trimmed, plus matching `aliases`). If a club stadium and a supplemental stadium refer to the same ground, keep the **higher capacity** (respecting any World Editor expansion) and the club's city/name if customized.
  - Sort descending by `capacity`, then deterministically by `stadium` name.
- **Coverage priority** for `major-stadiums.json`:
  - Ensure all major hosting nations across all 6 confederations have accurate real-world stadium inventories, especially:
    - **CONCACAF**: USA (11+ NFL World Cup venues: MetLife, SoFi, AT&T, Mercedes-Benz, Arrowhead, Hard Rock, Levi's, Lumen, NRG, Gillette, Lincoln Financial, Rose Bowl), Canada (BC Place, BMO Field expanded 45k, Commonwealth Stadium, Olympic Stadium Montreal), Mexico (Estadio Azteca/Banorte, Akron, BBVA, Jalisco, Universitario, etc. if missing/under-capacity).
    - **UEFA**: England (Wembley 90k), France (Stade de France 80k, plus key Euro venues if missing), Scotland (Hampden Park), Wales (Principality Stadium 74.5k), Ireland (Aviva Stadium, Croke Park), Belgium (King Baudouin), Netherlands (Johan Cruyff ArenA / De Kuip check), Sweden (Strawberry Arena), Poland (PGE Narodowy), Hungary (Puskás Aréna), Romania (Arena Națională), Austria (Ernst-Happel), Greece (Athens Olympic Stadium), Portugal, Spain, Italy, Germany, Turkey, Switzerland, Denmark, Norway, Finland, Czechia, Slovakia, Croatia, Serbia, Ukraine, Russia, Azerbaijan (Baku Olympic Stadium).
    - **AFC**: Qatar (all 8 World Cup 2022 stadiums: Lusail 88k, Al Bayt 68k, Khalifa 45k, Ahmad bin Ali 45k, Education City 44k, Al Thumama 44k, Al Janoub 44k, Stadium 974 44k), Saudi Arabia (King Fahd 70k, King Abdullah Sports City 62k, Riyadh/Jeddah/Al Khobar/Abha/NEOM WC 2034 & Asian Cup 2027 venues), Australia (MCG 100k, Accor/Stadium Australia 83k, Optus 60k, Suncorp 52k, Adelaide Oval 53k, Sydney Football Stadium 42k, Marvel 53k), Japan (Japan National Stadium 68k, Nissan Stadium 72k, Saitama 63k, etc.), South Korea (Seoul World Cup Stadium 66k, Busan Asiad, Daegu, Incheon Munhak, etc.), China, UAE (Zayed Sports City, Hazza bin Zayed, Al Maktoum, etc.), Iran, Iraq, Jordan, Uzbekistan, Indonesia (Gelora Bung Karno, Jakarta International Stadium, etc.), Malaysia (Bukit Jalil), Thailand (Rajamangala), Vietnam (My Dinh), India, Kuwait, Bahrain, Oman.
    - **CONMEBOL**: Brazil (Maracanã, Mané Garrincha, Morumbi, Mineirão, Arena Corinthians, Beira-Rio, Fonte Nova, Castelão, etc.), Argentina (Más Monumental, Mario Alberto Kempes, Estadio Único de La Plata, etc.), Uruguay (Estadio Centenario), Chile (Estadio Nacional), Colombia (Metropolitano Barranquilla, El Campín, Atanasio Girardot), Peru (Estadio Nacional), Ecuador, Paraguay (Defensores del Chaco), Venezuela, Bolivia.
    - **CAF**: Morocco (Grand Stade Hassan II / Tangier / Rabat / Casablanca / Marrakech / Agadir / Fez), South Africa (FNB Stadium, Cape Town, Moses Mabhida, Ellis Park, Loftus, etc.), Egypt (New Administrative Capital Stadium 93k, Borg El Arab 86k, Cairo International 75k, etc.), Algeria, Tunisia, Nigeria (Moshood Abiola 60k, Godswill Akpabio), Ivory Coast (Alassane Ouattara 60k, Bouaké, Korhogo, San Pédro, Yamoussoukro), Cameroon (Olembe, Japoma), Senegal (Diamniadio), Ghana, Kenya, Tanzania, Uganda (PAMOJA 2027 AFCON co-hosts), DR Congo, Mali, Zambia.
    - **OFC**: New Zealand (Eden Park 50k, Sky Stadium 34.5k, Forsyth Barr 30k, Go Media 25k, Te Kaha Christchurch 30k), Fiji (HFC Bank Stadium 15k), Papua New Guinea (Sir John Guise 15k), Tahiti (Stade Pater 11k), New Caledonia (Stade Numa-Daly 10k), Solomon Islands (National Stadium Honiara 10k), Vanuatu (Freshwater Stadium 6.5k).

### 5.2 Real-World Hosting Requirements Matrix (`src/sim/international/hosting.ts`)

Each tournament kind / competition maps to a structured `HostingRequirementSpec`:

```ts
export interface CapacityTierRule {
  minCapacity: number;
  minCount: number; // cumulative stadiums >= minCapacity required across the bid
}

export interface HostingRequirementSpec {
  /** Number of stadiums used for the tournament venue pool (min..max). */
  venuePoolMin: number;
  venuePoolMax: number;
  /** Cumulative capacity tiers (checked against combined pool of all chosen hosts). */
  capacityTiers: readonly CapacityTierRule[];
  /** Minimum capacity for Opening Match & Final (falls back to largest available if unmet in synthetic worlds). */
  marqueeMinCapacity: number;
  /** Minimum capacity for Semi-Finals / Third-Place. */
  semiFinalMinCapacity: number;
  /** Minimum stadiums each individual co-host must contribute when hostCount > 1 (evaluated against coHostMinCapacity ?? baseMatchMinCapacity). */
  minStadiumsPerCoHost: number;
  /** Optional secondary capacity floor for individual co-host contribution (e.g. WC co-hosts need >= 1 stadium >= 40k and >= 2 stadiums >= 30k). */
  coHostPrimaryMinCapacity?: number;
  coHostSecondaryMinCapacity?: number;
  /** Base stadium capacity for general matches and venue pool filtering. */
  baseMatchMinCapacity: number;
  /** Minimum football development score (computeFootballDevelopmentScore) for solo / co-host. */
  minDevScoreSolo: number;
  minDevScoreCoHost: number;
  /** Allowed host counts (e.g. [1, 2, 3, 4], or [1] for Arab Cup / EAFF). */
  allowedHostCounts: readonly number[];
  /** Whether cross-confederation bordering alliances are allowed (true for FIFA World Cup & U-20 World Cup). */
  allowCrossConfederation: boolean;
}
```

Calibrated specifications (based on official FIFA, UEFA, AFC, CAF, CONMEBOL, CONCACAF, OFC standards and in-game tournament sizes):

| Competition | Teams | Venue Pool | Cumulative Capacity Tiers | Marquee (Open/Final) | Semi-Final | Per-Co-Host Min *(Builder-check call)* | Allowed Hosts | Cross-Confed |
|---|---|---|---|---|---|---|---|---|
| **FIFA World Cup** | 32 | 8–12 | `1×75k+` (prefer `80k+`), `2×60k+`, `8×40k+` | 75,000+ (prefer 80k+) | 60,000+ | ≥ 1 stadium ≥ 40k **and** ≥ 2 stadiums ≥ 30k (combined bid must still hit full `8×40k+, 2×60k+, 1×75k+`) | 1–4 | Yes |
| **FIFA U-20 World Cup** | 48 | 6–10 | `1×45k+`, `6×15k+` | 45,000+ | 30,000+ | ≥ 2 stadiums ≥ 15k | 1–4 | Yes |
| **UEFA Euro** | 24 | 8–10 | `1×60k+`, `2×50k+`, `6×40k+`, `10×30k+` (or `8×30k+` fallback) | 60,000+ | 50,000+ | ≥ 2 stadiums ≥ 30k | 1–4 | No |
| **AFC Asian Cup** | 24 | 8–10 | `1×40k+`, `4×25k+`, `8×20k+` | 40,000+ | 30,000+ | ≥ 2 stadiums ≥ 20k | 1–4 | No |
| **CAF AFCON** | 24 | 6–8 | `2×40k+`, `4×20k+`, `6×15k+` | 40,000+ | 30,000+ | ≥ 2 stadiums ≥ 15k | 1–3 | No |
| **CONMEBOL Copa América** | 10 | 6–10 | `1×50k+`, `4×30k+`, `6×20k+` | 50,000+ | 40,000+ | ≥ 2 stadiums ≥ 20k | 1–3 | No |
| **CONCACAF Gold Cup** | 16 | 8–12 | `1×50k+`, `4×25k+`, `8×18k+` | 50,000+ | 35,000+ | ≥ 2 stadiums ≥ 18k | 1–3 | No |
| **OFC Nations Cup** | 8 | 2–4 | `1×15k+`, `2×5k+` | 15,000+ | 10,000+ | ≥ 1 stadium ≥ 5k | 1–2 | No |
| **U-19/U-20 Continental Cups** (UEFA/AFC/CAF/CONCACAF/CONMEBOL/OFC) | 8–16 | 3–6 (OFC: 1–3) | `1×15k+`, `3×8k+` (OFC: `1×5k+`) | 15,000+ (OFC 5k+) | 10,000+ | ≥ 1 stadium ≥ 8k (OFC ≥ 5k) | 1–3 (OFC 1–2) | No |
| **FIFA Arab Cup** | 16 | 4–8 | `1×40k+`, `4×15k+` | 40,000+ | 25,000+ | N/A (solo) | 1 | No |
| **Regional Cups** (AFF, WAFF, SAFF, EAFF, CAFA) | 4–12 | 2–6 (EAFF: 1–3) | `1×20k+`, `2×10k+` (SAFF/CAFA: `1×12k+`, `2×8k+`) | 20,000+ | 15,000+ | ≥ 1 stadium ≥ 10k | 1–2 (EAFF 1) | No |

*Note on FIFA World Cup 75k vs 80k*: Official FIFA 48-team bidding requires 80,000+ for the Opening Match and Final, while historical 32-team finals have used 68,000–80,000+ (e.g. Maracanã 78,838 in Brazil 2014, Luzhniki 78,360 in Russia 2018, Olympiastadion/Signal Iduna/etc.). Setting the solo/bid marquee tier to **75,000+** (while preferring 80,000+ when assigning the Opening/Final stadium) ensures proven 32-team hosts like Brazil (78.8k), Russia (78.3k), and Italy (75.9k San Siro) qualify cleanly alongside 80k+ nations (England, France, Spain, Germany, USA, Mexico, Argentina, Qatar, Egypt, South Africa, Australia, Indonesia).

### 5.3 Geographic Co-Hosting Clusters & Cross-Confederation Corridors

To prevent geographically absurd co-hosts while supporting realistic regional and cross-confederation bids, `hosting.ts` defines:

1. **Intra-confederation Geographic Subregions** (a country may belong to 1 or 2 overlapping border subregions so natural cross-border pairings like Germany+Netherlands, Germany+Austria+Switzerland, or France+Spain+Portugal all work):
   - **UEFA**: British Isles (`eng, sco, wal, nir, irl`), Iberia (`esp, por`), Western Europe (`fra, bel, ned, lux, ger, sui`), Central Europe (`ger, aut, sui, cze, svk, pol, hun`), Southern/Mediterranean Europe (`ita, esp, fra, por, gre, tur, cro, srb, svn`), Nordics (`swe, nor, den, fin, isl`), Balkans/Eastern Europe (`cro, srb, bih, rou, bul, gre, tur, hun, ukr, pol`), Caucasus/Eurasia (`rus, tur, aze, geo, arm, kaz`).
   - **AFC**: East Asia (`jpn, kor, chn, hkg, tpe`), Southeast Asia (`idn, mas, tha, vie, sgp, phi, mya, cam`), Gulf / Arabian Peninsula (`ksa, qat, uae, kuw, bhr, oma`), West Asia / Levant (`ksa, jor, irq, syr, lbn, uae, qat, irn`), Central Asia (`uzb, irn, tjk, kgz, tkm`), South Asia (`ind, ban, pak, sri, nep`), Australasia (`aus`).
   - **CONMEBOL**: Southern Cone (`arg, uru, chi, par`), Atlantic South America (`bra, arg, uru, par`), Andean North (`col, ecu, per, ven, bol`), Andean South (`chi, per, bol, arg`).
   - **CONCACAF**: North America (`usa, can, mex`), Central America (`mex, crc, pan, hon, slv, gua, nca`), Caribbean (`jam, tri, cub, dom, hai, cuw`).
   - **CAF**: North Africa / Maghreb (`mar, alg, tun, egy, lby`), West Africa (`nga, gha, civ, sen, mli, bfa, cmr`), Central Africa (`cmr, cod, gab, cgo, ang`), East Africa (`ken, tan, uga, eth, rwa`), Southern Africa (`rsa, zam, zim, ang, nam, bot, mwi, moz`).
   - **OFC**: Australasia-Pacific (`nzl, fij, png, ncl, tah, sol, van`).

2. **Cross-Confederation Bordering Corridors** (enabled only when `spec.allowCrossConfederation === true`, i.e., FIFA World Cup and FIFA U-20 World Cup):
   - **Iberia–Maghreb** (WC 2030 style): `esp, por, mar` (and optionally `fra, alg, tun`).
   - **Eastern Med / Red Sea**: `egy, ksa, gre, tur, jor` (e.g. Egypt + Saudi Arabia + Greece).
   - **Trans-Tasman** (2023 Women's WC style): `aus, nzl`.
   - **Americas Bridge**: `usa, mex, col` or `mex, col, pan, crc`.
   - **Caucasus–Central Asia** (2027 U-20 WC style): `aze, uzb, geo, arm, kaz, tur`.

Two or more nations can form a co-host bid if and only if there exists **at least one subregion or (when permitted) cross-confederation corridor containing all of them**.

### 5.4 Host Selection Algorithm (1–4 Hosts)

For any tournament with a `HostingRequirementSpec`:

1. **Candidate Pool**:
   - **FIFA World Cup**: Active, non-sanctioned senior teams across the rotating confederation (plus allowed cross-confederation corridor neighbors when co-hosting); hosts automatically qualify for the World Cup as today. **No hard FIFA rank ceiling**: stadium-rich nations with lower FIFA ranks (e.g., China, India, Indonesia, Qatar) are eligible to host World Cup solo or as co-hosts as long as they meet stadium and infrastructure criteria.
   - **FIFA U-20 World Cup, U-19/U-20 Continental Cups, and FIFA Arab Cup**: Active, non-sanctioned teams in the competition's scope (matching existing host-selection behavior in `tournaments.ts` / `u20Qualifiers.ts`).
   - **Senior Continental & Other Regional Cups (UEFA Euro, AFC Asian Cup, CAF AFCON, CONMEBOL Copa América, CONCACAF Gold Cup, OFC Nations Cup, AFF, WAFF, SAFF, EAFF, CAFA)**: Restricted to **already-qualified participants** (`selectParticipantsWithoutHosts` — **no host auto-qualification / no displacing qualifiers**), preserving `getQualifierDetailedStatuses` and EAFF E-1's top-4 field intact.
2. **Avoid Consecutive Repeats**: Exclude the immediately previous host(s) of the same competition (and previous hosting confederation for World Cup / U-20 World Cup) whenever valid alternatives exist.
3. **Host Count Roll & Valid Bid Search**:
   - Draw preferred host count `preferredK` from `pickHostCount(rng)` filtered/clamped to `spec.allowedHostCounts` (e.g. 55% → 1, 30% → 2, 11% → 3, 4% → 4 for tournaments allowing 1–4).
   - Build a search order starting with `preferredK`, then trying the remaining allowed counts in order of proximity (e.g. if `preferredK = 1` finds no solo-qualified nation in that confederation — such as OFC or a weak continent — automatically try `2`, then `3`, then `4`; if `preferredK = 3` finds no valid 3-nation cluster, try `2`, `1`, `4`).
   - **For `k = 1`**:
     - Filter countries whose individual stadium pool satisfies all `spec.capacityTiers` AND `devScore >= spec.minDevScoreSolo` (no hard FIFA rank ceiling).
     - Pick 1 host weighted by `devScore` (plus modest bonus for unused recent hosts).
   - **For `k ∈ {2, 3, 4}`**:
     - First filter countries meeting the individual co-host floor (`devScore >= spec.minDevScoreCoHost` and at least `spec.minStadiumsPerCoHost` stadiums ≥ `spec.baseMatchMinCapacity`).
     - Enumerate valid `k`-combinations that share at least one geographic subregion or allowed cross-confederation corridor (for World Cup, at least one member of the combination must belong to the target rotation confederation so confederation rotation stays honest!).
     - Keep only combinations whose **combined stadium pool** satisfies every tier in `spec.capacityTiers`.
     - Score each valid combination by the average `devScore` of its members (with a small cohesion preference so intra-confederation bids remain common while cross-confederation bids occur naturally when in rotation). Pick 1 combination via weighted random selection.
4. **World Cup Confederation Rotation & Non-Repeat Semantics** *(Builder-check call)*:
   - Iterate through confederations starting from `firstIdx` (non-UEFA on fresh saves; `(lastHostConfederationIndex + 1) % 6` otherwise).
   - Pick the first confederation that yields a valid `1–4` host bid (preferring the rolled `preferredK`, falling back to another valid `k` within that confederation before advancing to the next confederation).
   - **Ordering `hosts[0]`**: Always place a host from the **target rotation confederation** first as `hosts[0]` (highest `devScore` among target-confederation members), and set `lastHostConfederationIndex` to that target confederation's index.
   - **Non-repeat rule (no schema change)**: Infer the immediately previous World Cup's host IDs from prior `state.seasons` (`season.tournamentHosts?.['competition:fifa-world-cup']`) without adding fields to `InternationalCycleState`. Exclude those exact previous host countries from the new bid when alternatives exist, while rotation naturally prevents the same primary confederation back-to-back. This lets `AUS + NZL` happen on OFC's turn after an AFC World Cup hosted by e.g. Japan/Qatar/Saudi Arabia, while preventing Australia from hosting twice in a row.
   - **Fresh save non-UEFA invariant**: When `lastHostConfederationIndex < 0`, also exclude UEFA countries from cross-confederation co-host bids so a fresh save opens strictly outside UEFA.
5. **Graceful Synthetic Fallback** (only when no real-criteria bid exists, e.g., club-less unit tests or tiny custom worlds):
   - When `state.clubs` is empty or no combination meets real stadium tiers, fall back cleanly: for World Cup use `HOST_CAPABLE_COUNTRY_IDS` (if present in pool) + highest `devScore`/rank; for other tournaments pick from top `devScore`/rank candidates within `allowedHostCounts`, guaranteeing existing minimal tests never fail.

### 5.5 Cross-Confederation World Cup Qualification Slot Accounting

In `src/sim/international/qualifiers.ts`:
- Previously, `getConfederationDirectSlots(conf, hostConfCounts)` subtracted `Math.max(0, hostsInConf - 1)` from each confederation independently. If hosts came from two confederations (e.g., 2 UEFA + 1 CAF), only 1 slot was deducted instead of 2, producing 33 World Cup teams instead of 32.
- **Fix** *(Builder-check call)*: Assign the single reserved "base host berth" to one `baseBerthConf` using an unambiguous rule:
  1. If any host confederation has `WORLD_CUP_SLOTS[c].direct === 0` (i.e., OFC), `baseBerthConf` is that confederation (so OFC never drops below 0).
  2. Otherwise (all host confederations have `direct > 0`, e.g. `ESP + POR + MAR`), `baseBerthConf` is the primary host's confederation (`hosts[0]`'s confederation, passed as optional `primaryHostConf` — defaulting to the first host confederation in `CONFEDERATIONS` order for 2-argument callers).
  - For `conf === baseBerthConf`: `directSlots = Math.max(0, WORLD_CUP_SLOTS[conf].direct - Math.max(0, hostsInConf - 1))`.
  - For `conf !== baseBerthConf`: `directSlots = Math.max(0, WORLD_CUP_SLOTS[conf].direct - hostsInConf)`.
  - Total deducted across all confederations is always `totalHosts - 1`, proving `totalHosts + sum(directSlots) + 2 playoffs === 32` for every valid host combination.
- **Guardrail in World Cup bid eligibility**: A multi-host combination is only valid if no confederation's deduction exceeds `WORLD_CUP_SLOTS[conf].direct` (so two OFC co-hosts cannot co-host World Cup, while `AUS [AFC] + NZL [OFC]` IS valid: NZL uses the base berth and AUS deducts 1 from AFC's 4 direct slots → 3 AFC direct + AUS + NZL = 32 teams).
- Update callers in `src/sim/international/qualifiers.ts` and `src/features/competitions/QualificationPathwayPanel.tsx` to pass `primaryHostConf` alongside `hostConfCounts`.

### 5.6 Tournament Multi-Stadium Pool & Stage-Aware Venue Allocation (`src/sim/international/venues.ts`)

1. **Tournament Venue Pool (`selectTournamentVenuePool`)**:
   - Given `(state, hosts, competitionId)` and the competition's `HostingRequirementSpec`:
   - For each host country, take its merged stadium pool (`getCountryStadiumPool(state, host.countryId)`) filtered to `capacity >= baseMatchMinCapacity` (falling back to all available venues if synthetic/small).
   - Build a unified tournament venue pool of size `clamp(available, venuePoolMin, venuePoolMax)` — e.g.:
     - **FIFA World Cup**: **8–12 stadiums** (capped at 12 for 32-team 64-match WC; if 16+ exist across co-hosts, select top 12 balanced across all co-hosts so every host country contributes stadiums proportionally to its capacity, with at least `minStadiumsPerCoHost` per host when available).
     - **UEFA Euro**: **8–10 stadiums**.
     - **AFC Asian Cup**: **8–10 stadiums**.
     - **CAF AFCON**: **6–8 stadiums**.
     - **Copa América / Gold Cup**: **6–12 stadiums**.
     - **U-20 World Cup**: **6–10 stadiums**.
     - **OFC / Regional / Youth Continental**: **2–6 stadiums** (according to spec).
2. **Stage-Aware Assignment (`pickFixtureVenue`)**:
   - Extend `pickFixtureVenue` with optional context `{ competitionId?: CompetitionId; stage?: FixtureStage; isOpeningMatch?: boolean; fixtureIndex?: number }` (keeping all existing callers backward-compatible!).
   - **Final & Opening Match**: select from the marquee subset of the tournament venue pool (`capacity >= marqueeMinCapacity`, or the top 1–2 largest stadiums in the pool). If `isOpeningMatch` involves a host nation, prefer that host's largest marquee stadium.
   - **Semi-Finals & Third-Place**: select from stadiums with `capacity >= semiFinalMinCapacity` (or top 3–4 largest stadiums in the pool), preferring a host's marquee venue if a host is playing.
   - **Group Stage, Round of 32, Round of 16, Quarter-Finals**:
     - If one of the playing teams is a host, pick from **that host's** stadiums in the tournament pool.
     - Otherwise, distribute fixtures evenly across the **entire tournament venue pool** (using deterministic round-robin / shuffled-pool indexing keyed by fixture index or RNG) so World Cup matches genuinely spread across all 8–12 stadiums rather than clustering on 2–3.
   - Update call sites in `src/sim/international/tournaments.ts` (both `scheduleGroupStageForSpec` — flagging Group A Round 1 Match 1 as `isOpeningMatch: true` — and `scheduleKnockoutRound`) and `src/sim/international/nationsLeague.ts` to pass `competitionId`, `stage`, and `isOpeningMatch`.

---

## 6. What's Left to the Builder

- **Exact curation of `major-stadiums.json`**: Compile accurate real-world stadium names, cities, capacities, and aliases for countries across all 6 confederations, verified against existing `src/data/seed/clubs/*.json` so deduplication produces zero duplicates and realistic counts (e.g., USA ≥ 11 venues ≥ 40k, England has Wembley 90k, France has Stade de France 80k, Qatar has all 8 WC 2022 venues, Saudi Arabia has WC 2034 / Asian Cup venues, Australia has MCG/Accor/Optus/Suncorp, New Zealand has Eden Park/Sky/Forsyth Barr, etc.).
- **Exact `minDevScoreSolo` / `minDevScoreCoHost` numeric thresholds**: Calibrate against actual `computeFootballDevelopmentScore` distributions in the seeded 211-nation world so proven hosts qualify cleanly while undeveloped nations cannot.
- **Exact subregion / corridor country lists**: Ensure every active country in `countries.json` belongs to at least one intra-confederation geographic cluster (fallback: its own confederation if isolated).
- **Caching / performance**: Building `FootballInfraIndex` and country stadium pools should be cached per host-selection call or per `state` tick so multi-season simulation and soak tests stay fast.
- **Test updates & new test coverage**:
  - Unit tests for `major-stadiums.json` validity (valid `countryId`s, positive capacities, no duplicate names per country).
  - Unit tests for `hosting.ts` (solo vs 2/3/4 co-host eligibility across WC, Euro, Asian Cup, AFCON, Copa América, Gold Cup, OFC, U-20 WC, regional cups; geographic proximity enforcement; cross-confederation WC co-hosts; per-co-host floor; synthetic fallback).
  - Unit tests for `qualifiers.ts` cross-confederation `getConfederationDirectSlots` (always exactly 32 teams; AUS+NZL valid; ESP+POR+MAR valid; two OFC co-hosts rejected).
  - Unit tests for `venues.ts` (merged club + major stadiums deduplication, World Cup 8–12 stadium spread, Opening/Final assigned to largest marquee stadium, Semi-Finals to ≥60k stadiums).
  - Update any outdated assertions in `qualifiers.test.ts` (e.g., removing strict single-confederation assertion where cross-confederation WC bids are now valid, and updating `topSix` expectation if infrastructure-qualified hosts outside top 6 rank are valid) and update `simulationGolden.test.ts` hash after full verification.
