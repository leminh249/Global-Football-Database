# Foreign Player Development-Fit Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the FIFA-rank-only foreign origin model with a development-fit model where mid and lower clubs can sign regional outside-top-100 players at realistic rates, while elite and strong clubs keep the 0.01% guard.

**Architecture:** One pure `foreignOriginChoices` API in `src/sim/generation/foreignOrigins.ts` composes weights from FIFA rank, `Country.strength`, and club fit, then assembles tier-specific pools with scaled secondary components. `generateSquad`, `generateYouthSquad`, and `generateClubStaff` keep consuming the same API unchanged.

**Tech Stack:** TypeScript, Vitest, existing seed data. No UI or data changes.

**Spec:** `docs/superpowers/specs/2026-11-11-foreign-player-development-fit-design.md`

## Global Constraints

- Keep the public signature `foreignOriginChoices(input: ForeignOriginInput): Array<{ value: CountryId; weight: number }>`.
- `Country.strength` is the only development signal. Do not add fields or seed data.
- Only countries present in `namePools` are eligible. The club's own country is always excluded.
- Elite and strong outside-top-100 tail must stay `<= 0.0002` of total origin weight.
- Do not change squad foreign counts, naturalization chances, staff foreign chances, or transfer/match logic.
- Every returned weight must be positive and finite. Never divide by zero.
- Run commands from `D:\global-football-database`. Bare `npm` is intercepted by a PowerShell shim; use `cmd /c npm ...` or direct node binaries.

## Review Focus

- A mid club in a confederation with no outside-top-100 name pool (UEFA, CAF, CONMEBOL, CONCACAF) must still return a valid mix and redistribute the empty share; no division by zero.
- A mid club in a confederation with no regional top-100 name pool (synthetic OFC mid club) must fall back to regional all ranks and still add global top-100 choices.
- A lower club with no same-confederation name pool (unknown/orphan country) must fall back to global all ranks without duplicate countries.
- A country with `fifaRank: null` must be treated as outside the top 100 and keep a positive weight.
- No foreign name pools (only the club's own country) must return an empty array; `generateSquad` keeps its existing explicit error rather than silently generating locals.

## File Structure

- `src/sim/generation/foreignOrigins.ts` — tables, composite weight, tier pool assembly, component scaling. Only production file changed.
- `src/sim/generation/foreignOrigins.test.ts` — unit, share, fallback, and seeded tests.
- `src/sim/generation/players.test.ts`, `staff.test.ts`, `world.test.ts` — regression only; no planned change.
- `docs/superpowers/specs/2026-11-11-foreign-player-development-fit-design.md` — approved spec, read-only reference.

---

### Task 1: Composite Development-Fit Weights

**Files:**
- Modify: `src/sim/generation/foreignOrigins.ts`
- Test: `src/sim/generation/foreignOrigins.test.ts`

**Interfaces:**
- Consumes: `RecruitmentTier`, `Country['strength']`.
- Produces:
  - `export function developmentWeight(strength: Country['strength']): number`
  - `export function clubFit(tier: RecruitmentTier, strength: Country['strength']): number`
  - Unchanged `foreignOriginChoices` signature; private `originWeight`, `toChoices`, `scaleToTotal`.

- [ ] **Step 1: Add the failing table and composite-weight tests**

Add to `foreignOrigins.test.ts`:

```ts
import type { Club, Country, CountryId } from '../../domain/types';
import {
  clubFit,
  developmentWeight,
  fifaRankWeight,
  foreignOriginChoices,
  getRecruitmentTier,
  type RecruitmentTier,
} from './foreignOrigins';

function expectedOriginWeight(country: Country, tier: RecruitmentTier): number {
  return fifaRankWeight(country.fifaRank)
    * developmentWeight(country.strength)
    * clubFit(tier, country.strength);
}

it('weights football development by country strength', () => {
  expect([1, 2, 3, 4, 5].map((s) => developmentWeight(s as Country['strength'])))
    .toEqual([0.6, 1.0, 1.5, 2.2, 3.0]);
});

it('applies a soft club-fit band per recruitment tier', () => {
  expect(clubFit('elite', 5)).toBe(1.0);
  expect(clubFit('elite', 1)).toBe(0.15);
  expect(clubFit('mid', 3)).toBe(1.0);
  expect(clubFit('mid', 5)).toBe(0.45);
  expect(clubFit('lower', 1)).toBe(1.0);
  expect(clubFit('lower', 5)).toBe(0.15);
  expect(clubFit('elite', 4)).toBeGreaterThan(clubFit('mid', 4));
  expect(clubFit('lower', 4)).toBeLessThan(clubFit('mid', 4));
});
```

Update the three existing exact-weight assertions to the composite formula:

```ts
expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, 'elite'));
expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, 'mid'));
expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, 'lower'));
```

Add two guard tests:

```ts
it('treats unranked countries as outside the top 100 with positive weight', () => {
  const lowerClub = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
  const unrankedId = 'country:test-unranked';
  const countries = {
    ...countryMap,
    [unrankedId]: { ...countryMap[lowerClub.countryId]!, id: unrankedId, name: 'Testland', fifaRank: null },
  };
  const pools = { ...namePools, [unrankedId]: namePools[lowerClub.countryId]! };
  const choice = foreignOriginChoices({ club: lowerClub, countries, namePools: pools })
    .find((item) => item.value === unrankedId);

  expect(choice).toBeDefined();
  expect(choice!.weight).toBeGreaterThan(0);
});

it('returns no choices when no foreign name pool exists', () => {
  const club = findClub((c) => c.reputation >= 85);
  const choices = foreignOriginChoices({
    club,
    countries: countryMap,
    namePools: { [club.countryId]: namePools[club.countryId]! },
  });

  expect(choices).toEqual([]);
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: FAIL because `developmentWeight` and `clubFit` are not exported and the returned weights are still raw rank weights.

- [ ] **Step 3: Implement the tables and composite weight**

In `foreignOrigins.ts`, add:

```ts
const DEVELOPMENT_WEIGHTS: Record<Country['strength'], number> = {
  1: 0.6, 2: 1.0, 3: 1.5, 4: 2.2, 5: 3.0,
};

const CLUB_FIT: Record<RecruitmentTier, Record<Country['strength'], number>> = {
  elite: { 1: 0.15, 2: 0.25, 3: 0.45, 4: 0.75, 5: 1.0 },
  strong: { 1: 0.25, 2: 0.5, 3: 0.8, 4: 1.0, 5: 0.9 },
  mid: { 1: 0.6, 2: 1.0, 3: 1.0, 4: 0.8, 5: 0.45 },
  lower: { 1: 1.0, 2: 1.0, 3: 0.7, 4: 0.35, 5: 0.15 },
};

export function developmentWeight(strength: Country['strength']): number {
  return DEVELOPMENT_WEIGHTS[strength];
}

export function clubFit(tier: RecruitmentTier, strength: Country['strength']): number {
  return CLUB_FIT[tier][strength];
}

type WeightedChoice = { value: CountryId; weight: number };

function originWeight(country: Country, tier: RecruitmentTier): number {
  return fifaRankWeight(country.fifaRank)
    * developmentWeight(country.strength)
    * clubFit(tier, country.strength);
}

function toChoices(countries: readonly Country[], tier: RecruitmentTier): WeightedChoice[] {
  return countries.map((country) => ({ value: country.id, weight: originWeight(country, tier) }));
}

function scaleToTotal(choices: readonly WeightedChoice[], targetTotal: number): WeightedChoice[] {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  if (total <= 0) return [];
  return choices.map((choice) => ({
    value: choice.value,
    weight: (choice.weight / total) * targetTotal,
  }));
}
```

Keep the existing pool logic exactly. Replace the current choice maps with `toChoices`, and use `scaleToTotal(toChoices(outsideTop100, tier), totalTop100Weight * 0.0001)` for the tail. Do not add the new mid/lower pools yet.

- [ ] **Step 4: Run the focused test and verify it passes**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: PASS.

- [ ] **Step 5: Run player and staff regressions**

Run: `cmd /c npm test -- src/sim/generation/players.test.ts src/sim/generation/staff.test.ts`

Expected: PASS. These assert counts and top-100 shares, not exact origin weights.

- [ ] **Step 6: Commit**

```powershell
git add src/sim/generation/foreignOrigins.ts src/sim/generation/foreignOrigins.test.ts
git commit -m "feat(sim): weight foreign origins by development and club fit"
```

---

### Task 2: Mid-Tier Origin Pools

**Files:**
- Modify: `src/sim/generation/foreignOrigins.ts`
- Test: `src/sim/generation/foreignOrigins.test.ts`

**Interfaces:**
- Consumes: `toChoices`, `scaleToTotal`, `RecruitmentTier`.
- Produces: same public API. Mid choices contain up to three components: regional top 100, regional outside top 100, and global top 100 outside the confederation.

- [ ] **Step 1: Replace the mid test with failing share tests**

Add the shared test helper, replace the existing mid test, and add three tests. The key assertions:

```ts
type OriginChoices = ReturnType<typeof foreignOriginChoices>;

function weightShare(
  choices: OriginChoices,
  predicate: (choice: OriginChoices[number]) => boolean,
): number {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  return choices.filter(predicate).reduce((sum, choice) => sum + choice.weight, 0) / total;
}

it('mixes regional and global top-100 origins for mid clubs', () => {
  const club = findClub((c) => c.reputation >= 60 && c.reputation < 75 && c.countryId === 'country:aus');
  const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
  const conf = countryMap[club.countryId]!.confederation;
  const sameConf = (id: CountryId) => countryMap[id]!.confederation === conf;
  const top100 = (id: CountryId) => (countryMap[id]!.fifaRank ?? 211) <= 100;

  expect(choices.some((c) => c.value === club.countryId)).toBe(false);
  expect(choices.some((c) => sameConf(c.value) && top100(c.value))).toBe(true);
  expect(choices.some((c) => sameConf(c.value) && !top100(c.value))).toBe(true);
  expect(choices.some((c) => !sameConf(c.value) && top100(c.value))).toBe(true);

  const sample = choices.find((c) => sameConf(c.value) && top100(c.value))!;
  expect(sample.weight).toBeCloseTo(expectedOriginWeight(countryMap[sample.value]!, 'mid'));

  const regionalTop100 = weightShare(choices, (c) => sameConf(c.value) && top100(c.value));
  const regionalOutside = weightShare(choices, (c) => sameConf(c.value) && !top100(c.value));
  const globalTop100 = weightShare(choices, (c) => !sameConf(c.value) && top100(c.value));

  expect(regionalTop100).toBeGreaterThanOrEqual(0.80);
  expect(regionalTop100).toBeLessThanOrEqual(0.88);
  expect(regionalOutside).toBeGreaterThanOrEqual(0.03);
  expect(regionalOutside).toBeLessThanOrEqual(0.08);
  expect(globalTop100).toBeGreaterThanOrEqual(0.08);
  expect(globalTop100).toBeLessThanOrEqual(0.12);
  expect(regionalTop100 + regionalOutside + globalTop100).toBeCloseTo(1);
});
```

Add these tests:

- `redistributes the empty regional-outside share for mid clubs`: use a UEFA mid club; assert no same-confederation outside-top-100 choice and global top-100 share `0.08-0.14`.
- `falls back to regional all ranks for mid clubs without a regional top-100 pool`: clone Auckland City (NZ) with `reputation: 62`; assert no self-origin, a same-confederation outside-top-100 choice, a global top-100 outside-confederation choice, and unique choice IDs.
- `draws regional outside-top-100 mid origins at a realistic rate`: use the Australian mid club and `createRng('mid-regional-outside')`; 1,000 weighted draws; assert same-confederation outside-top-100 frequency `0.03-0.08`.

Add `import { createRng } from '../rng';`.

- [ ] **Step 2: Run the test and verify it fails**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: FAIL on missing regional-outside/global-top-100 choices and the seeded frequency.

- [ ] **Step 3: Implement the mid branch**

Split the current combined mid/elite/strong section. For `tier === 'mid'`:

```ts
const MID_REGIONAL_OUTSIDE_SHARE = 5 / 85;
const MID_GLOBAL_TOP100_SHARE = 10 / 85;

const regionalTop100 = availableCountries.filter(
  (c) => clubConfederation && c.confederation === clubConfederation
    && c.fifaRank != null && c.fifaRank <= 100,
);
const regionalOutside100 = availableCountries.filter(
  (c) => clubConfederation && c.confederation === clubConfederation
    && (c.fifaRank == null || c.fifaRank > 100),
);
const regionalAll = availableCountries.filter(
  (c) => clubConfederation && c.confederation === clubConfederation,
);
const globalTop100Outside = availableCountries.filter(
  (c) => (!clubConfederation || c.confederation !== clubConfederation)
    && c.fifaRank != null && c.fifaRank <= 100,
);

let primaryCountries: Country[];
let includeRegionalOutside: boolean;
let includeGlobalTop100: boolean;

if (regionalTop100.length > 0) {
  primaryCountries = regionalTop100;
  includeRegionalOutside = true;
  includeGlobalTop100 = true;
} else if (regionalAll.length > 0) {
  primaryCountries = regionalAll;
  includeRegionalOutside = false;
  includeGlobalTop100 = true;
} else {
  primaryCountries = availableCountries;
  includeRegionalOutside = false;
  includeGlobalTop100 = false;
}

const primaryChoices = toChoices(primaryCountries, tier);
const primaryTotal = primaryChoices.reduce((sum, choice) => sum + choice.weight, 0);
const result = [...primaryChoices];

if (includeRegionalOutside) {
  result.push(...scaleToTotal(
    toChoices(regionalOutside100, tier),
    primaryTotal * MID_REGIONAL_OUTSIDE_SHARE,
  ));
}
if (includeGlobalTop100) {
  result.push(...scaleToTotal(
    toChoices(globalTop100Outside, tier),
    primaryTotal * MID_GLOBAL_TOP100_SHARE,
  ));
}
return result;
```

Keep the elite/strong branch unchanged from Task 1.

- [ ] **Step 4: Run the focused test and verify it passes**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/sim/generation/foreignOrigins.ts src/sim/generation/foreignOrigins.test.ts
git commit -m "feat(sim): expand mid-tier foreign origin pools"
```

---

### Task 3: Lower-Tier Global Top-100 Pool

**Files:**
- Modify: `src/sim/generation/foreignOrigins.ts`
- Test: `src/sim/generation/foreignOrigins.test.ts`

**Interfaces:**
- Consumes: `toChoices`, `scaleToTotal`, `weightShare` from Task 2.
- Produces: same public API. Lower choices are regional all ranks plus a small global top-100 outside-confederation component.

- [ ] **Step 1: Replace the lower and Auckland tests with failing share tests**

Replace the existing lower test and the old Auckland fallback test. Key assertions:

```ts
it('adds a small global top-100 pool for lower clubs', () => {
  const club = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
  const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
  const conf = countryMap[club.countryId]!.confederation;
  const sameConf = (id: CountryId) => countryMap[id]!.confederation === conf;
  const top100 = (id: CountryId) => (countryMap[id]!.fifaRank ?? 211) <= 100;

  expect(choices.some((c) => c.value === club.countryId)).toBe(false);
  expect(choices.some((c) => sameConf(c.value) && !top100(c.value))).toBe(true);
  expect(choices.some((c) => !sameConf(c.value) && top100(c.value))).toBe(true);

  const sample = choices.find((c) => sameConf(c.value))!;
  expect(sample.weight).toBeCloseTo(expectedOriginWeight(countryMap[sample.value]!, 'lower'));

  const globalShare = weightShare(choices, (c) => !sameConf(c.value) && top100(c.value));
  expect(globalShare).toBeGreaterThanOrEqual(0.05);
  expect(globalShare).toBeLessThanOrEqual(0.12);

  const ids = choices.map((c) => c.value);
  expect(new Set(ids).size).toBe(ids.length);
});
```

Add three tests:

- `falls back to global all ranks when a lower club has no regional pool`: use the Australian lower club with `countryId: 'country:not-in-seed'`; assert non-empty, positive weights, unique IDs.
- `keeps lower OFC clubs regional while allowing rare global top-100 imports`: use Auckland City; assert no self-origin, a same-confederation outside-top-100 choice, and a global top-100 outside-confederation choice.
- `draws occasional global top-100 lower origins at a realistic rate`: use the Australian lower club and `createRng('lower-global-top100')`; 1,000 weighted draws; assert global top-100 outside-confederation frequency `0.04-0.12`.

- [ ] **Step 2: Run the test and verify it fails**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: FAIL because lower choices contain no global top-100 outside-confederation countries.

- [ ] **Step 3: Implement the lower branch**

Replace the current lower branch with:

```ts
const LOWER_GLOBAL_TOP100_SHARE = 8 / 92;

const regionalAll = availableCountries.filter(
  (c) => clubConfederation && c.confederation === clubConfederation,
);
const primaryCountries = regionalAll.length > 0 ? regionalAll : availableCountries;
const primaryChoices = toChoices(primaryCountries, tier);
const primaryTotal = primaryChoices.reduce((sum, choice) => sum + choice.weight, 0);

if (regionalAll.length === 0) {
  return primaryChoices;
}

const globalTop100Outside = availableCountries.filter(
  (c) => (!clubConfederation || c.confederation !== clubConfederation)
    && c.fifaRank != null && c.fifaRank <= 100,
);

return [
  ...primaryChoices,
  ...scaleToTotal(toChoices(globalTop100Outside, tier), primaryTotal * LOWER_GLOBAL_TOP100_SHARE),
];
```

Keep the existing empty-`availableCountries` guard before the tier logic.

- [ ] **Step 4: Run the focused test and verify it passes**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/sim/generation/foreignOrigins.ts src/sim/generation/foreignOrigins.test.ts
git commit -m "feat(sim): allow lower-tier global top-100 imports"
```

---

### Task 4: Seeded Elite Guard and Full Verification

**Files:**
- Test: `src/sim/generation/foreignOrigins.test.ts`
- No production file changes expected.

**Interfaces:**
- Consumes: all functions produced by Tasks 1-3.
- Produces: a regression guard for the elite 0.01% tail and a verified branch.

- [ ] **Step 1: Add the elite tail frequency test**

```ts
it('keeps the elite outside-top-100 draw frequency at the 0.01% tail', () => {
  const bayern = findClub((c) => c.id === 'club:ger-bayern-munich');
  const choices = foreignOriginChoices({ club: bayern, countries: countryMap, namePools });
  const rng = createRng('elite-tail-frequency');
  const draws = 10_000;
  let outside = 0;

  for (let i = 0; i < draws; i += 1) {
    const country = countryMap[rng.weighted(choices)]!;
    if ((country.fifaRank ?? 211) > 100) outside += 1;
  }

  expect(outside / draws).toBeLessThanOrEqual(0.0002);
});
```

- [ ] **Step 2: Run the focused test and verify it passes**

Run: `cmd /c npm test -- src/sim/generation/foreignOrigins.test.ts`

Expected: PASS. If it fails, the tail scaling is wrong; fix the implementation, do not loosen the assertion.

- [ ] **Step 3: Run the generation regression suites**

Run: `cmd /c npm test -- src/sim/generation/players.test.ts src/sim/generation/staff.test.ts src/sim/generation/world.test.ts`

Expected: PASS. The world suite builds the full world; allow up to five minutes.

- [ ] **Step 4: Run the full test suite**

Run: `cmd /c npm test`

Expected: PASS. This proves squad counts, naturalization rates, staff rates, and world invariants are unchanged.

- [ ] **Step 5: Run typecheck and lint**

Run: `node node_modules/typescript/bin/tsc -b --noEmit`

Expected: no output, exit code 0.

Run: `cmd /c npm run lint`

Expected: PASS with no errors.

- [ ] **Step 6: Commit**

```powershell
git add src/sim/generation/foreignOrigins.test.ts
git commit -m "test(sim): guard foreign origin development-fit invariants"
```

---
