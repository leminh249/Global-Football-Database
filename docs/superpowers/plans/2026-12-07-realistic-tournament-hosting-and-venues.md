# Realistic International Tournament Hosting & Multi-Stadium Allocation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace rank-only tournament host selection and club-only venue derivation with a criteria-driven 1–4 host eligibility engine (using club + supplemental major stadiums, real confederation capacity tiers, and geographic/cross-confederation co-host clusters) and stage-aware multi-stadium allocation across World Cup and all continental, youth, and regional tournaments.

**Architecture:** Add a static supplemental stadium seed (`src/data/seed/major-stadiums.json`) merged and deduplicated with live `state.clubs` inside `venues.ts`. Centralize per-competition stadium/development requirements and geographic co-host clustering in a new `src/sim/international/hosting.ts` module consumed by `qualifiers.ts`, `tournaments.ts`, and `u20Qualifiers.ts`, and fix cross-confederation World Cup direct-slot accounting in `qualifiers.ts` and `QualificationPathwayPanel.tsx`.

**Tech Stack:** TypeScript, Vitest (`npm test`), Vite JSON imports, Zod (`gameStateSchema` unchanged).

**Spec:** [2026-12-07-realistic-tournament-hosting-and-venues-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-12-07-realistic-tournament-hosting-and-venues-design.md)

## Global Constraints

- **No save schema changes**: Do not add required fields to `GameState`, `Season`, `Club`, `Country`, `Fixture`, or `InternationalCycleState` (`gameStateSchema` stays backward-compatible with legacy saves).
- **Deterministic RNG only**: Every random choice uses the passed `Rng` or `createRng(...)`; zero `Math.random()`.
- **No FIFA rank ceiling for World Cup**: Stadium-rich nations with lower FIFA rank (e.g., China, India, Indonesia, Qatar) are eligible to host World Cup solo or as co-hosts whenever stadium and development thresholds pass.
- **No host auto-qualification for senior continental & non-Arab regional cups**: UEFA Euro, AFC Asian Cup, CAF AFCON, CONMEBOL Copa América, CONCACAF Gold Cup, OFC Nations Cup, and AFF/WAFF/SAFF/EAFF/CAFA choose hosts strictly from already-qualified participants (`selectParticipantsWithoutHosts`).
- **World Cup invariants**: Exact 32 total finalists for every valid 1–4 host combination (including cross-confederation bids); fresh saves (`lastHostConfederationIndex < 0`) open strictly outside UEFA; sanctioned/inactive nations never host; club-less synthetic test worlds (`Object.keys(state.clubs).length === 0`) fall back cleanly without skew from `major-stadiums.json`.

## Review Focus

1. **Accent/alias deduplication across club & seed stadiums**: A stadium appearing in both `clubs/*.json` and `major-stadiums.json` under slightly different spelling/accents/aliases (e.g., `"Maracanã"` vs `"Maracana"`, `"San Siro"` vs `"Giuseppe Meazza"`) must count once and keep the higher capacity, never double-counting toward a nation's 8-stadium World Cup threshold (pinned in Task 2).
2. **World Editor live capacity override**: Expanding a club stadium's `capacity` in `state.clubs` must supersede the seed capacity in `getCountryStadiumPool` and immediately unlock eligibility (pinned in Task 2).
3. **Cross-confederation primary host ordering (`hosts[0]`)**: When a cross-confederation bid (e.g. `ESP + POR + MAR`) is picked on CAF's rotation turn, `hosts[0]` must belong to CAF so `lastHostConfederationIndex` advances to CAF and next cycle rotates to AFC (pinned in Tasks 3 & 4).
4. **OFC slot boundary on World Cup co-hosts**: Two OFC co-hosts (`NZL + FIJ`) must be rejected for World Cup because OFC has `0` direct slots, whereas `AUS + NZL` must be valid and yield exact 32 finalists (`3 AFC direct + AUS + NZL`) (pinned in Tasks 3 & 4).
5. **Consecutive host non-repeat across `AFC → OFC` rotation**: If Australia hosted the immediately preceding AFC World Cup, `AUS + NZL` must be skipped on the next OFC turn, whereas if Qatar/Japan hosted AFC, `AUS + NZL` remains eligible (pinned in Task 3).

---

## File Structure

- **Create**: `src/data/seed/major-stadiums.json` — real-world national & non-club marquee stadiums across all 6 confederations.
- **Create**: `src/data/majorStadiums.test.ts` — validates JSON schema, country IDs, deduplication keys, and key-nation stadium counts.
- **Modify**: `src/data/seedData.ts` — export `SeedStadium`, `loadMajorStadiums()`, `getMajorStadiumsByCountry(countryId)`.
- **Modify**: `src/sim/international/venues.ts` — add `StadiumVenue`, `normalizeStadiumKey`, `getCountryStadiumPool`, `selectTournamentVenuePool`, stage-aware `pickFixtureVenue`, and update `deriveNationalTeamVenue` / `deriveCountryVenues`.
- **Modify**: `src/sim/international/venues.test.ts` — unit tests for merged pool, alias/accent deduplication, World Editor override, club-less fallback, multi-stadium WC pool (8–12 venues), and stage-aware Opening/Final/SF assignment.
- **Create**: `src/sim/international/hosting.ts` — `HostingRequirementSpec`, `HOSTING_REQUIREMENTS`, `getHostingRequirementSpec`, `GEOGRAPHIC_SUBREGIONS`, `CROSS_CONFEDERATION_CORRIDORS`, `areGeographicallyCompatible`, `evaluateBidEligibility`, `selectQualifiedTournamentHosts`, `getPrimaryHostConfederation`.
- **Create**: `src/sim/international/hosting.test.ts` — unit tests covering 1–4 host eligibility across all tournament types, geographic clustering, cross-confederation corridors, lower-rank stadium-rich WC hosts, non-repeat across `AFC → OFC`, OFC slot guardrail, and synthetic fallback.
- **Modify**: `src/sim/international/qualifiers.ts` — update `getConfederationDirectSlots` for cross-confederation 32-team invariant; delegate `selectWorldCupHosts` to `hosting.ts`.
- **Modify**: `src/features/competitions/QualificationPathwayPanel.tsx` — pass `primaryHostConf` to `getConfederationDirectSlots`.
- **Modify**: `src/sim/international/index.ts` — export new hosting/venue helpers as needed.
- **Modify**: `src/sim/international/qualifiers.test.ts` — add cross-confederation slot & real-club WC host tests; update stale single-confederation/top-6 assertions.
- **Modify**: `src/sim/international/tournaments.ts` — route continental, regional, U-20 WC, and Arab Cup host selection through `hosting.ts` (preserving no auto-qualification for senior continental/regional cups); pass stage/opening context to `pickFixtureVenue`.
- **Modify**: `src/sim/international/u20Qualifiers.ts` — route `selectContinentalU20Hosts` through `hosting.ts`.
- **Modify**: `src/sim/international/nationsLeague.ts` — pass `competitionId` and `stage` to `pickFixtureVenue`.
- **Modify**: `src/sim/international/tournaments.test.ts` — add end-to-end multi-stadium World Cup / Euro / Asian Cup / AFCON / co-host venue distribution tests.
- **Modify**: `src/test/simulationGolden.test.ts` — update golden hash/bytes after all other tests pass.

---

### Task 1: Supplemental Major Stadiums Seed Dataset & Loader

**Files:**
- Create: `src/data/seed/major-stadiums.json`
- Modify: `src/data/seedData.ts`
- Test: `src/data/majorStadiums.test.ts`

**Interfaces:**
- Consumes: `loadCountries()`, `loadClubs()` from `src/data/seedData.ts`; `CountryId` from `src/domain/types.ts`.
- Produces:
  ```ts
  export interface SeedStadium {
    countryId: CountryId;
    stadium: string;
    city: string;
    capacity: number;
    aliases?: string[];
  }
  export function loadMajorStadiums(): SeedStadium[];
  export function getMajorStadiumsByCountry(countryId: CountryId): readonly SeedStadium[];
  ```

- [ ] **Step 1: Write the failing test in `src/data/majorStadiums.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { getMajorStadiumsByCountry, loadClubs, loadCountries, loadMajorStadiums } from './seedData';

describe('seed/major-stadiums.json', () => {
  it('contains valid countryIds, positive capacities, and no duplicate names per country', () => {
    const validCountries = new Set(loadCountries().map((c) => c.id));
    const stadiums = loadMajorStadiums();
    expect(stadiums.length).toBeGreaterThanOrEqual(80);

    const seenByCountry = new Map<string, Set<string>>();
    for (const s of stadiums) {
      expect(validCountries.has(s.countryId), `Invalid countryId ${s.countryId}`).toBe(true);
      expect(s.stadium.trim().length).toBeGreaterThan(0);
      expect(s.city.trim().length).toBeGreaterThan(0);
      expect(s.capacity).toBeGreaterThanOrEqual(5_000);
      const key = s.stadium.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const set = seenByCountry.get(s.countryId) ?? new Set<string>();
      expect(set.has(key), `Duplicate stadium ${s.stadium} in ${s.countryId}`).toBe(false);
      set.add(key);
      seenByCountry.set(s.countryId, set);
    }
  });

  it('supplies major non-club stadiums so real World Cup and continental hosts meet capacity tiers', () => {
    const clubsByCountry = new Map<string, Array<{ stadium: string; capacity: number }>>();
    for (const c of loadClubs()) {
      const list = clubsByCountry.get(c.countryId) ?? [];
      list.push({ stadium: c.stadium, capacity: c.capacity });
      clubsByCountry.set(c.countryId, list);
    }

    const combinedCount = (countryId: string, minCap: number) => {
      const seen = new Map<string, number>();
      const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      for (const c of clubsByCountry.get(countryId) ?? []) {
        const k = norm(c.stadium);
        seen.set(k, Math.max(seen.get(k) ?? 0, c.capacity));
      }
      for (const s of getMajorStadiumsByCountry(countryId)) {
        const k = norm(s.stadium);
        seen.set(k, Math.max(seen.get(k) ?? 0, s.capacity));
      }
      return [...seen.values()].filter((cap) => cap >= minCap).length;
    };

    expect(combinedCount('country:usa', 40_000)).toBeGreaterThanOrEqual(11);
    expect(combinedCount('country:usa', 80_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:can', 40_000)).toBeGreaterThanOrEqual(2);
    expect(combinedCount('country:mex', 40_000)).toBeGreaterThanOrEqual(7);
    expect(combinedCount('country:eng', 80_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:fra', 80_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:qat', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:ksa', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:aus', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:nzl', 40_000)).toBeGreaterThanOrEqual(1);
    expect(combinedCount('country:nzl', 30_000)).toBeGreaterThanOrEqual(2);
    expect(combinedCount('country:mar', 40_000)).toBeGreaterThanOrEqual(6);
    expect(combinedCount('country:egy', 40_000)).toBeGreaterThanOrEqual(4);
    expect(combinedCount('country:jpn', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:kor', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:esp', 40_000)).toBeGreaterThanOrEqual(8);
    expect(combinedCount('country:ita', 40_000)).toBeGreaterThanOrEqual(8);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/data/majorStadiums.test.ts`
Expected: FAIL (`loadMajorStadiums` / `getMajorStadiumsByCountry` not exported).

- [ ] **Step 3: Create `src/data/seed/major-stadiums.json` and update `src/data/seedData.ts`**

- Curate `src/data/seed/major-stadiums.json` with accurate real-world national stadiums, NFL/AFL/Olympic multi-purpose arenas, and World Cup / continental venues across UEFA, CONMEBOL, CONCACAF, CAF, AFC, and OFC (matching §5.1 of the spec), adding `aliases` wherever a club file uses an alternate name for the same stadium (check existing `src/data/seed/clubs/*.json` for exact stadium names of major countries before finalizing).
- In `src/data/seedData.ts`: import `majorStadiumsJson from './seed/major-stadiums.json'`, export `SeedStadium`, `loadMajorStadiums()`, and a lazy-indexed `getMajorStadiumsByCountry(countryId: CountryId): readonly SeedStadium[]`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/data/majorStadiums.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/seed/major-stadiums.json src/data/seedData.ts src/data/majorStadiums.test.ts
git commit -m "feat(data): add supplemental major national and tournament stadiums seed"
```

---

### Task 2: Merged Country Stadium Pools & Stage-Aware Multi-Stadium Allocation (`venues.ts`)

**Files:**
- Modify: `src/sim/international/venues.ts`
- Modify: `src/sim/international/venues.test.ts`

**Interfaces:**
- Consumes: `getMajorStadiumsByCountry(countryId)` from `src/data/seedData.ts`.
- Produces:
  ```ts
  export interface StadiumVenue extends VenueInfo {
    capacity: number;
    countryId: CountryId;
  }
  export interface TournamentVenuePoolOptions {
    venuePoolMin: number;
    venuePoolMax: number;
    baseMatchMinCapacity: number;
    minStadiumsPerCoHost?: number;
  }
  export interface FixtureVenueOptions {
    stage?: FixtureStage;
    isOpeningMatch?: boolean;
    fixtureIndex?: number;
    poolOptions?: TournamentVenuePoolOptions;
    marqueeMinCapacity?: number;
    semiFinalMinCapacity?: number;
  }
  export function normalizeStadiumKey(name: string): string;
  export function getCountryStadiumPool(state: GameState, countryId: CountryId): StadiumVenue[];
  export function selectTournamentVenuePool(
    state: GameState,
    hosts: readonly NationalTeamId[],
    options?: TournamentVenuePoolOptions,
  ): Array<StadiumVenue & { hostId: NationalTeamId }>;
  export function pickFixtureVenue(
    state: GameState,
    hosts: readonly NationalTeamId[],
    home: NationalTeamId,
    away: NationalTeamId,
    rng: Rng,
    options?: FixtureVenueOptions,
  ): { venueHostId: NationalTeamId; venueStadium: string; venueCity: string } | null;
  ```

- [ ] **Step 1: Write failing tests in `src/sim/international/venues.test.ts`**

Add tests covering:
1. **Merged club + major stadiums & accent/alias deduplication** (Review Focus #1):
   - A state containing real clubs for `country:eng` (e.g. Old Trafford 74,310) includes Wembley Stadium (90,000) in `getCountryStadiumPool` and returns Wembley from `deriveNationalTeamVenue`.
   - A club named `"Maracana"` (capacity 78,000) and seed `"Maracanã"` (capacity 78,838) deduplicate to **one** entry with capacity `78,838`; an alias match (e.g. `"Giuseppe Meazza"` matching `"San Siro"`) deduplicates to **one** entry.
2. **World Editor capacity override** (Review Focus #2):
   - If a club in `state.clubs` has the same stadium as a seed entry but a higher `capacity` (e.g. user expanded it to `95,000`), `getCountryStadiumPool` keeps `95,000`.
3. **Club-less test world guard**:
   - When `state.clubs` is `{}` for `country:eng`, `getCountryStadiumPool` does NOT inject `major-stadiums.json` (returns `[]`), preserving legacy fallback `"England National Stadium"`.
4. **Multi-stadium tournament venue pool (World Cup 8–12 stadiums & co-host balance)**:
   - Given USA (seeded clubs + major stadiums) or 3 co-hosts (USA + CAN + MEX), `selectTournamentVenuePool` with `{ venuePoolMin: 8, venuePoolMax: 12, baseMatchMinCapacity: 40_000, minStadiumsPerCoHost: 1 }` returns 8–12 distinct stadiums, includes at least 1 stadium from each co-host, and sorts/includes the marquee ≥80k stadium.
5. **Stage-aware assignment (`pickFixtureVenue`)**:
   - With `stage: 'final'` or `isOpeningMatch: true` and `marqueeMinCapacity: 75_000`, `pickFixtureVenue` always picks a stadium with `capacity >= 75_000` (largest available).
   - With `stage: 'semi_final'` and `semiFinalMinCapacity: 60_000`, `pickFixtureVenue` picks a stadium with `capacity >= 60_000`.
   - Across 48 group-stage fixtures (`fixtureIndex: 0..47`), `pickFixtureVenue` spreads matches across **all 8–12 stadiums** in the tournament pool (not clustered on 2–3).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/venues.test.ts`
Expected: FAIL (`getCountryStadiumPool` / `selectTournamentVenuePool` not defined).

- [ ] **Step 3: Implement merged stadium pools and stage-aware allocation in `src/sim/international/venues.ts`**

- Implement `normalizeStadiumKey(name)`: NFD accent strip, lowercase, trim, collapse whitespace.
- Implement `getCountryStadiumPool(state, countryId)`:
  - Collect clubs in `countryId` with non-empty `stadium`.
  - If `Object.keys(state.clubs ?? {}).length > 0`, merge `getMajorStadiumsByCountry(countryId)`. Build an alias lookup map from `aliases` + canonical normalized name so matching club/seed entries merge into one record keeping `Math.max(club.capacity, seed.capacity)` and club's `stadium`/`city` if club exists (or seed's if not).
  - Sort descending by `capacity`, then `stadium.localeCompare`.
- Update `deriveNationalTeamVenue` and `deriveCountryVenues` to use `getCountryStadiumPool` (falling back to `${name} National Stadium` when empty).
- Implement `selectTournamentVenuePool(state, hosts, options)`:
  - Gather each host's stadiums with `capacity >= baseMatchMinCapacity` (fallback to all host stadiums if below `venuePoolMin`).
  - For multiple co-hosts: first guarantee each co-host's top `minStadiumsPerCoHost` (default 1) stadiums, then fill remaining slots up to `venuePoolMax` by round-robin / highest capacity across hosts so every co-host gets proportional representation and the overall pool contains the largest marquee venues.
- Update `pickFixtureVenue`:
  - When `options` specifies `poolOptions` / `stage` / `isOpeningMatch`:
    - Build tournament pool via `selectTournamentVenuePool`.
    - For `stage === 'final'` or `isOpeningMatch`: filter pool to `capacity >= marqueeMinCapacity` (fallback: top 2 by capacity); if `isOpeningMatch` has a playing host with a qualifying marquee venue, prefer that host's largest marquee venue.
    - For `stage === 'semi_final'` or `stage === 'third_place'`: filter pool to `capacity >= semiFinalMinCapacity` (fallback: top 4 by capacity); prefer a playing host's qualifying venue if present.
    - For other stages: if a playing team is a host and has venues in the pool, pick from that host's pool venues (spread via `fixtureIndex` if provided, else `rng.pick`); otherwise spread across the entire pool via `pool[fixtureIndex % pool.length]` (using a deterministic shuffled pool or index spread) when `fixtureIndex` is given, else `rng.pick(pool)`.
  - Preserve full backward compatibility when `options` is omitted.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/venues.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/venues.ts src/sim/international/venues.test.ts
git commit -m "feat(venues): merge major stadiums and add stage-aware multi-stadium allocation"
```

---

### Task 3: Shared Hosting Criteria & Geographic Co-Host Engine (`hosting.ts`)

**Files:**
- Create: `src/sim/international/hosting.ts`
- Create: `src/sim/international/hosting.test.ts`

**Interfaces:**
- Consumes: `getCountryStadiumPool`, `TournamentVenuePoolOptions` from `src/sim/international/venues.ts`; `buildFootballInfraIndex`, `computeFootballDevelopmentScore` from `src/sim/international/u20Qualifiers.ts`; `HOST_CAPABLE_COUNTRY_IDS`, `pickHostCount`, `WORLD_CUP_SLOTS` from `src/sim/international/competitions.ts`.
- Produces:
  ```ts
  export interface CapacityTierRule {
    minCapacity: number;
    minCount: number;
  }
  export interface HostingRequirementSpec {
    venuePoolMin: number;
    venuePoolMax: number;
    capacityTiers: readonly CapacityTierRule[];
    marqueeMinCapacity: number;
    semiFinalMinCapacity: number;
    minStadiumsPerCoHost: number;
    coHostPrimaryMinCapacity?: number;
    coHostSecondaryMinCapacity?: number;
    baseMatchMinCapacity: number;
    minDevScoreSolo: number;
    minDevScoreCoHost: number;
    allowedHostCounts: readonly number[];
    allowCrossConfederation: boolean;
  }
  export function getHostingRequirementSpec(competitionId: CompetitionId): HostingRequirementSpec;
  export function getVenuePoolOptionsForCompetition(competitionId: CompetitionId): TournamentVenuePoolOptions;
  export function areGeographicallyCompatible(
    countryIds: readonly CountryId[],
    allowCrossConfederation: boolean,
  ): boolean;
  export function canFitWorldCupDirectSlots(
    countryIds: readonly CountryId[],
    state: GameState,
  ): boolean;
  export function evaluateBidEligibility(
    state: GameState,
    countryIds: readonly CountryId[],
    spec: HostingRequirementSpec,
    options?: { competitionId?: CompetitionId; infra?: FootballInfraIndex },
  ): { eligible: boolean; avgDevScore: number; totalQualifiedStadiums: number };
  export function selectQualifiedTournamentHosts(
    state: GameState,
    competitionId: CompetitionId,
    candidates: readonly NationalTeam[],
    rng: Rng,
    options?: {
      previousHostIds?: readonly NationalTeamId[];
      targetConfederation?: Confederation;
      excludeConfederations?: readonly Confederation[];
      maxHosts?: number;
    },
  ): NationalTeamId[];
  export function getPrimaryHostConfederation(
    state: GameState,
    hosts: readonly NationalTeamId[],
  ): Confederation | undefined;
  ```

- [ ] **Step 1: Write failing tests in `src/sim/international/hosting.test.ts`**

Using a seeded world fixture built from `loadCountries()` + `loadClubs()` (and active senior/u20 national teams), write tests pinning:
1. **Solo World Cup eligibility**:
   - USA, England, Germany, Brazil, France, Spain, Italy, Qatar, Saudi Arabia, Australia, China (rank ~96, lower rank allowed!) all pass `evaluateBidEligibility` solo for `competition:fifa-world-cup`.
   - New Zealand, Canada, Portugal, San Marino, Venezuela fail solo World Cup eligibility.
2. **2–4 Co-Host World Cup eligibility & anti-piggyback**:
   - `USA + CAN + MEX`, `ESP + POR + MAR`, `AUS + NZL`, `EGY + KSA + GRE`, `ARG + URU + CHI + PAR` all pass `evaluateBidEligibility` for `competition:fifa-world-cup`.
   - `GER + SMR` (San Marino has 0 qualifying stadiums) fails per-co-host floor.
   - `POR + AZE + SWE` fails `areGeographicallyCompatible` (not in any shared subregion/corridor).
   - `NZL + FIJ` fails `canFitWorldCupDirectSlots` (Review Focus #4: OFC has 0 direct slots).
3. **Continental & youth criteria**:
   - UEFA Euro: Germany/England/France/Spain/Italy pass solo; `BEL + NED` passes as 2-host; `AND + GIB` fails.
   - AFC Asian Cup: Japan/Korea/China/Qatar/Saudi/Australia pass solo; ASEAN pair `IDN + MAS` or `THA + VIE + IDN` passes as co-hosts.
   - CAF AFCON: Morocco/Egypt/South Africa/Algeria pass solo; East Africa `KEN + TAN + UGA` passes when merged venues hit 6×15k / 4×20k / 2×40k (or Morocco+Tunisia / Senegal+Ivory Coast pass).
   - OFC Nations Cup: New Zealand passes solo; Fiji+PNG passes as 2-host.
   - FIFA Arab Cup: `allowedHostCounts` is `[1]` (always solo).
4. **Primary host ordering on cross-confederation WC turn** (Review Focus #3):
   - When `targetConfederation: 'CAF'` and candidates include only `MAR, ESP, POR` (with `MAR` solo-ineligible for WC so 3-host `ESP+POR+MAR` is the only valid bid), `selectQualifiedTournamentHosts` returns `hosts[0] === 'nt:senior:country:mar'` (CAF first!).
5. **Consecutive host non-repeat across `AFC → OFC`** (Review Focus #5):
   - With `targetConfederation: 'OFC'` and active pool `NZL, AUS`:
     - When `previousHostIds: ['nt:senior:country:qat']`, `AUS + NZL` IS selected (`hosts[0]` is `NZL`).
     - When `previousHostIds: ['nt:senior:country:aus']`, Australia is excluded so `AUS + NZL` is NOT picked (falls back / returns empty for strict search so caller advances to next confederation).
6. **Club-less synthetic fallback**:
   - When `state.clubs` is `{}`, `selectQualifiedTournamentHosts` returns 1–4 hosts cleanly without throwing and without injecting `major-stadiums.json`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/hosting.test.ts`
Expected: FAIL (`Cannot find module './hosting'`).

- [ ] **Step 3: Implement `src/sim/international/hosting.ts`**

- Implement `HOSTING_REQUIREMENTS` table matching §5.2 of the spec (including WC per-co-host `coHostPrimaryMinCapacity: 40_000` ≥ 1 AND `coHostSecondaryMinCapacity: 30_000` ≥ 2).
- Implement `GEOGRAPHIC_SUBREGIONS` (covering all 6 confederations from §5.3, with every active country assigned to ≥1 subregion or confederation fallback) and `CROSS_CONFEDERATION_CORRIDORS` (Iberia–Maghreb, Eastern Med/Red Sea, Trans-Tasman, Americas Bridge, Caucasus–Central Asia).
- Implement `evaluateBidEligibility` checking:
  - Combined stadium pool satisfies all `capacityTiers`.
  - If `countryIds.length === 1`: `devScore >= spec.minDevScoreSolo`.
  - If `countryIds.length > 1`: `areGeographicallyCompatible(countryIds, spec.allowCrossConfederation)`, each host has `devScore >= spec.minDevScoreCoHost`, each host meets per-co-host stadium floor (`coHostPrimaryMinCapacity`/`coHostSecondaryMinCapacity` when set, else `minStadiumsPerCoHost` at `baseMatchMinCapacity`), and if `competitionId === 'competition:fifa-world-cup'`, `canFitWorldCupDirectSlots(countryIds, state)` holds.
- Implement `selectQualifiedTournamentHosts`:
  - If `!infra.hasClubs` (`Object.keys(state.clubs ?? {}).length === 0`): execute deterministic club-less fallback (for World Cup prefer `HOST_CAPABLE_COUNTRY_IDS` in `targetConfederation`, else top `devScore`/rank; clamp host count to `allowedHostCounts`).
  - Otherwise:
    - Filter out `excludeConfederations` and (when alternatives exist) `previousHostIds`.
    - Roll `preferredK` from `pickHostCount(rng)` mapped into `spec.allowedHostCounts`, build search order `[preferredK, ...remainingAllowedSortedByProximity]`.
    - For `k = 1`: evaluate each candidate in `targetConfederation` (if specified) or full candidate list; pick weighted by `devScore`.
    - For `k ∈ {2, 3, 4}`: enumerate valid `k`-subsets within each matching geographic cluster (for `targetConfederation`, require ≥1 member from `targetConfederation`; cap per-cluster pre-filter to top 10 co-host-floor-eligible candidates by `devScore` so combinatorics stay O(1) fast even for large subregions), filter by `evaluateBidEligibility`, pick weighted by `avgDevScore` (with 1.15× slight cohesion bonus for intra-confederation bids).
    - Order returned hosts so that if `targetConfederation` is set, the highest-`devScore` host from `targetConfederation` is placed at index 0 (`hosts[0]`).
    - If `targetConfederation` is set and strict search finds no eligible bid for any `k`, return `[]` so World Cup confederation rotation can cleanly advance to the next confederation (only falling back if ALL confederations fail).
    - If `targetConfederation` is NOT set (single-confederation or regional tournament) and strict search finds no eligible bid (e.g., tiny custom world), fall back gracefully to top `devScore` candidates.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sim/international/hosting.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/hosting.ts src/sim/international/hosting.test.ts
git commit -m "feat(international): add criteria-driven tournament hosting and geographic co-host engine"
```

---

### Task 4: Cross-Confederation World Cup Direct Slots & `qualifiers.ts` + UI Wiring

**Files:**
- Modify: `src/sim/international/qualifiers.ts:90-220` (and call sites of `getConfederationDirectSlots`)
- Modify: `src/features/competitions/QualificationPathwayPanel.tsx:530-545,705-720`
- Modify: `src/sim/international/index.ts`
- Modify: `src/sim/international/qualifiers.test.ts`

**Interfaces:**
- Consumes: `selectQualifiedTournamentHosts`, `getPrimaryHostConfederation` from `src/sim/international/hosting.ts`.
- Produces:
  ```ts
  export function getConfederationDirectSlots(
    conf: Confederation,
    hostConfCounts: ReadonlyMap<Confederation, number>,
    primaryHostConf?: Confederation,
  ): number;
  ```

- [ ] **Step 1: Write failing tests in `src/sim/international/qualifiers.test.ts`**

Add tests pinning:
1. **Cross-confederation `getConfederationDirectSlots` 32-team invariant** (Review Focus #3 & #4):
   - Single-confed 3 hosts in CONCACAF → CONCACAF `3 - 2 = 1`, sum of all direct slots + 3 hosts + 2 playoffs = `32`.
   - `ESP + POR + MAR` with `primaryHostConf = 'CAF'` (`{ CAF: 1, UEFA: 2 }`) → CAF stays `5`, UEFA drops `13 → 11`, sum + 3 hosts + 2 playoffs = `32`.
   - `ESP + POR + MAR` with `primaryHostConf = 'UEFA'` (`{ UEFA: 2, CAF: 1 }`) → UEFA drops `13 → 12`, CAF drops `5 → 4`, sum + 3 hosts + 2 playoffs = `32`.
   - `AUS + NZL` (`{ AFC: 1, OFC: 1 }`) with either `primaryHostConf = 'OFC'` or `'AFC'` → OFC stays `0`, AFC drops `4 → 3`, sum + 2 hosts + 2 playoffs = `32`.
2. **Real-club seeded World Cup host selection**:
   - With `loadClubs()` populated, `selectWorldCupHosts` picks 1–4 hosts that satisfy `evaluateBidEligibility` for `competition:fifa-world-cup` and starts outside UEFA on a fresh save (`excludeConfederations: ['UEFA']` when `lastHostConfederationIndex < 0`).
   - Across 6 consecutive World Cup cycles, hosts rotate confederations and do not repeat the immediately previous host country.
3. Update the existing `picks 1-4 plausible World Cup hosts` test in `qualifiers.test.ts` so it asserts eligibility/activity cleanly (instead of forbidding cross-confederation or requiring strict top-6 rank).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/qualifiers.test.ts`
Expected: FAIL on cross-confederation `getConfederationDirectSlots` assertions (currently sums to 33).

- [ ] **Step 3: Implement cross-confederation slot accounting and wire `selectWorldCupHosts`**

- In `src/sim/international/qualifiers.ts`:
  - Update `getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf?)`:
    - Find `baseBerthConf`: first host confederation with `WORLD_CUP_SLOTS[c].direct === 0`; else `primaryHostConf` if it has `> 0` hosts; else first host confederation in `CONFEDERATIONS` order.
    - If `conf === baseBerthConf`, deduct `Math.max(0, hostsInConf - 1)`; else deduct `hostsInConf`.
  - Pass `getPrimaryHostConfederation(state, getWorldCupHostIds(state))` at every `getConfederationDirectSlots` call site in `qualifiers.ts`.
  - Helper `getPreviousWorldCupHostIds(state, targetWorldCupYear)` reading the latest prior season's `tournamentHosts?.['competition:fifa-world-cup'] ?? []`.
  - Update `selectWorldCupHosts` to rotate through `CONFEDERATIONS` (fresh save starts outside UEFA and passes `excludeConfederations: ['UEFA']`), calling `selectQualifiedTournamentHosts(state, 'competition:fifa-world-cup', active, rng, { targetConfederation: conf, previousHostIds, excludeConfederations })`. First confederation returning non-empty hosts wins and sets `lastHostConfederationIndex = confIdx`. If all confederations return empty (exotic synthetic world), fall back to top active team.
- In `src/features/competitions/QualificationPathwayPanel.tsx`:
  - Derive `primaryHostConf` from `hostIds[0]`'s country confederation and pass it to both `getConfederationDirectSlots` calls (lines 538 and 712).
- In `src/sim/international/index.ts`: export `getHostingRequirementSpec`, `evaluateBidEligibility`, `selectTournamentVenuePool` if useful to callers/tests.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/sim/international/qualifiers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/qualifiers.ts src/sim/international/qualifiers.test.ts src/features/competitions/QualificationPathwayPanel.tsx src/sim/international/index.ts
git commit -m "feat(wcq): wire criteria-driven World Cup hosting and cross-confederation slot accounting"
```

---

### Task 5: Wire Continental, Youth & Regional Tournaments + Stage-Aware Venues + Full Verification

**Files:**
- Modify: `src/sim/international/tournaments.ts`
- Modify: `src/sim/international/u20Qualifiers.ts`
- Modify: `src/sim/international/nationsLeague.ts`
- Modify: `src/sim/international/tournaments.test.ts`
- Modify: `src/test/simulationGolden.test.ts` (if golden hash shifts from new WC host logic)

**Interfaces:**
- Consumes: `selectQualifiedTournamentHosts`, `getHostingRequirementSpec`, `getVenuePoolOptionsForCompetition` from `src/sim/international/hosting.ts`; extended `pickFixtureVenue` from `src/sim/international/venues.ts`.
- Produces: End-to-end criteria-checked host selection and stage-aware multi-stadium fixture venues across all international tournaments.

- [ ] **Step 1: Write failing tests in `src/sim/international/tournaments.test.ts`**

Add integration-level tournament tests with seeded clubs (`loadClubs()`):
1. **FIFA World Cup multi-stadium spread & stage-aware marquee venues**:
   - Initialize a 32-team World Cup (testing both a solo host like USA/Brazil and a 3-host bid like USA+CAN+MEX or ESP+POR+MAR), simulate through knockout stages.
   - Assert distinct `venueStadium` count across the tournament is **≥ 8 and ≤ 12** (never 2–3 stadiums!).
   - Assert Group A Opening Match and the Final are assigned to a marquee stadium (`capacity >= 75_000` in the merged stadium pool).
   - Assert both Semi-Finals are assigned to stadiums with `capacity >= 60_000`.
   - For multi-host World Cup, assert every host nation hosts matches in its own stadiums.
2. **Continental cups criteria & multi-stadium spread**:
   - UEFA Euro uses **8–10** distinct stadiums, picks hosts strictly from already-qualified participants (no auto-qualification displacing qualifiers), and puts the Final in a ≥60k stadium.
   - AFC Asian Cup uses **8–10** distinct stadiums and puts the Final in a ≥40k stadium.
   - CAF AFCON uses **6–8** distinct stadiums and puts the Final in a ≥40k stadium.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sim/international/tournaments.test.ts`
Expected: FAIL (old `pickTournamentHosts` ignores stadium criteria and `pickFixtureVenue` ignores stage/pool options).

- [ ] **Step 3: Wire `tournaments.ts`, `u20Qualifiers.ts`, and `nationsLeague.ts`**

- In `src/sim/international/tournaments.ts`:
  - Helper `getPreviousCompetitionHostIds(state, competitionId, beforeSeasonYear)` scanning prior `state.seasons`.
  - Update `pickTournamentHosts` (senior continental & regional cups — receiving already-qualified `participants` from `selectParticipantsWithoutHosts`, **no auto-qualification**) to convert `eligible` IDs to `NationalTeam[]` and call `selectQualifiedTournamentHosts(state, spec.competitionId, teams, rng, { previousHostIds })`.
  - Update `selectArabCupHost` to delegate to `selectQualifiedTournamentHosts(state, ARAB_CUP_COMPETITION_ID, activeArab, rng, { previousHostIds })`.
  - Update `selectU20WorldCupHosts` to rotate non-repeating confederation weighted by eligible bids via `selectQualifiedTournamentHosts(state, 'competition:fifa-u20-world-cup', activeU20, rng, { targetConfederation, previousHostIds })`.
  - In `scheduleGroupStageForSpec`: track `groupFixtureIndex` and flag `isOpeningMatch = groupName === 'A' && r === 0 && pairIdx === 0`, passing `{ stage: 'group_stage', isOpeningMatch, fixtureIndex, poolOptions: getVenuePoolOptionsForCompetition(spec.competitionId), marqueeMinCapacity: req.marqueeMinCapacity, semiFinalMinCapacity: req.semiFinalMinCapacity }` to `pickFixtureVenue`.
  - In `scheduleKnockoutRound`: pass `{ stage, fixtureIndex: i, poolOptions, marqueeMinCapacity, semiFinalMinCapacity }` to `pickFixtureVenue`.
- In `src/sim/international/u20Qualifiers.ts`:
  - Update `selectContinentalU20Hosts` to delegate to `selectQualifiedTournamentHosts` (preserving OFC prelim-team exclusion and `maxHosts = Math.min(4, Math.floor(targetTeams / 2))`).
- In `src/sim/international/nationsLeague.ts`:
  - Pass `{ stage, fixtureIndex: idx }` to `pickFixtureVenue` in `scheduleSingleLegRound`.

- [ ] **Step 4: Run international test suite, full test suite, and typecheck**

Run:
1. `npx vitest run src/sim/international/`
2. `npm run typecheck`
3. `npm test`

Check whether `src/test/simulationGolden.test.ts` fails solely due to the expected deterministic shift in World Cup hosts / national team venues; if so, verify the new 3-week simulation snapshot is healthy, update `GOLDEN_BYTES` and `GOLDEN_HASH` in `src/test/simulationGolden.test.ts`, and re-run `npm test` + `npm run typecheck` until 100% green.

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/tournaments.ts src/sim/international/u20Qualifiers.ts src/sim/international/nationsLeague.ts src/sim/international/tournaments.test.ts src/test/simulationGolden.test.ts
git commit -m "feat(international): apply hosting eligibility and stage-aware venues across all tournaments"
```

---

## Self-Review Notes (Completed)

- **Spec coverage**: Every section of the approved spec (§5.1 `major-stadiums.json` + deduplication + `deriveNationalTeamVenue`, §5.2 capacity tiers + WC per-co-host 40k/30k floor + no WC FIFA rank cap, §5.3 geographic subregions + cross-confed corridors, §5.4 1–4 host algorithm + no auto-qualification for senior continental/regional + AFC→OFC non-repeat + fresh-save non-UEFA + club-less fallback, §5.5 cross-confed 32-team WCQ slot accounting + `QualificationPathwayPanel.tsx`, §5.6 multi-stadium pool 8–12 WC + stage-aware marquee/SF allocation) maps 1:1 to Tasks 1–5.
- **Type consistency**: `SeedStadium`, `StadiumVenue`, `TournamentVenuePoolOptions`, `FixtureVenueOptions`, `HostingRequirementSpec`, `getHostingRequirementSpec`, `getVenuePoolOptionsForCompetition`, `getPrimaryHostConfederation`, `selectQualifiedTournamentHosts` match identically across producer and consumer tasks.
- **Review Focus**: All 5 high-risk edge cases are explicitly pinned by tests in Tasks 2, 3, and 4.
