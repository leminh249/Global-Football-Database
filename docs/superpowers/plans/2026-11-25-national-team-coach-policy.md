# National Team Coach Policy & Coach Transfers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate fictional national team coaches using real-world-informed domestic/foreign policy with an exact 25% foreign quota, and allow coaches to move between national teams and clubs in the AI transfer market.

**Architecture:** A static policy module supplies per-country `foreignBias` and an allow-list of realistic foreign source countries. `ensureNationalTeamStaff` allocates a global foreign-slot quota by weighted policy, then hires/generates coaches as before. `runStaffMarket` can poach national team coaches into clubs and refills national teams immediately. Transfer records gain optional national-team origin/destination fields.

**Tech Stack:** TypeScript, React, Vitest, existing zod schema, deterministic `createRng`.

**Spec:** `docs/superpowers/specs/2026-11-25-national-team-coach-policy-design.md`

## Global Constraints

- No runtime network calls; real-world data is encoded once as static TS data. Coaches remain fictional.
- `FOREIGN_NATIONAL_COACH_RATIO = 0.25`; foreign slots are an exact quota capped by eligible teams.
- A staff member must never hold both `clubId` and `nationalTeamId`.
- No `schemaVersion` bump; new `Transfer` fields are optional.
- All randomness goes through `Rng` (`createRng`), never `Math.random`.
- Country IDs must match `src/data/seed/countries.json`. Verified IDs used below: `bra arg ger ita esp fra eng por ned cro uru jpn kor irn chn ind aus ksa qat uae irq vie tha idn mas sgp phi mar egy alg tun sen cmr civ nga gha cod rsa ken mex usa can crc hon`.
- Test commands use `npm test -- <path>`; full verification is `npm run typecheck` and `npm test`.

---

### Task 1: Static coach policy + realistic source-country allow-list

**Files:**
- Create: `src/sim/international/coachPolicy.ts`
- Create: `src/sim/international/coachPolicy.test.ts`
- Modify: `src/sim/generation/staff.ts:59` (reuse exported `CoachMarketTier`, no change needed beyond import in new module)

**Interfaces:**
- Consumes: `ELITE_COACHING_NATIONS`, `foreignCoachOriginChoices`, `CoachMarketTier` from `../generation/staff`; `Country`, `CountryId`, `NamePool`, `NationalTeam` from `../../domain/types`.
- Produces: `NationalCoachPolicy`, `getNationalCoachPolicy(country: Country)`, `coachTierForRank(rank: number): CoachMarketTier`, `foreignCoachSourceWeights(team, countries, namePools)`.

- [ ] **Step 1: Write the failing test**

Create `src/sim/international/coachPolicy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import type { NationalTeam } from '../../domain/types';
import { ELITE_COACHING_NATIONS } from '../generation/staff';
import { foreignCoachSourceWeights, getNationalCoachPolicy } from './coachPolicy';

const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function teamFor(countryId: string, fifaRank: number): NationalTeam {
  return {
    id: `nt:senior:${countryId}`,
    countryId,
    tier: 'senior',
    active: true,
    fifaPoints: 1500,
    fifaRank,
    previousFifaRank: fifaRank,
    strengthTier: 'average',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
  };
}

describe('sim/international/coachPolicy', () => {
  it('uses researched overrides and confederation defaults', () => {
    expect(getNationalCoachPolicy(countries['country:bra']).foreignBias).toBe(0.05);
    expect(getNationalCoachPolicy(countries['country:vie']).foreignBias).toBe(0.85);
    expect(getNationalCoachPolicy(countries['country:jpn']).foreignBias).toBe(0);
    expect(getNationalCoachPolicy(countries['country:smr']).foreignBias).toBeGreaterThan(0);
  });

  it('limits Brazil foreign sources to elite coaching nations, never the host', () => {
    const weights = foreignCoachSourceWeights(teamFor('country:bra', 6), countries, namePools);
    expect(weights.length).toBeGreaterThan(0);
    expect(weights.every((w) => w.value !== 'country:bra')).toBe(true);
    expect(weights.every((w) => ELITE_COACHING_NATIONS.includes(w.value))).toBe(true);
  });

  it('weights Vietnam foreign coaches toward Korea/Japan', () => {
    const weights = foreignCoachSourceWeights(teamFor('country:vie', 95), countries, namePools);
    const kor = weights.find((w) => w.value === 'country:kor')?.weight ?? 0;
    const eng = weights.find((w) => w.value === 'country:eng')?.weight ?? 0;
    expect(kor).toBeGreaterThan(eng);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- src/sim/international/coachPolicy.test.ts`
Expected: FAIL — module `./coachPolicy` cannot be resolved.

- [ ] **Step 3: Write the implementation**

Create `src/sim/international/coachPolicy.ts`:

```ts
import type { Confederation, Country, CountryId, NamePool, NationalTeam } from '../../domain/types';
import {
  ELITE_COACHING_NATIONS,
  foreignCoachOriginChoices,
  type CoachMarketTier,
} from '../generation/staff';

export interface NationalCoachPolicy {
  /** 0 = never foreign, 1 = very open. Used as the quota-selection weight. */
  foreignBias: number;
  /** When present, acts as an allow-list of realistic foreign source countries. */
  preferredForeignCountries?: readonly CountryId[];
}

const EAST_ASIAN_SOURCES: readonly CountryId[] = ['country:kor', 'country:jpn'];
const AFRICAN_FOREIGN_SOURCES: readonly CountryId[] = [
  'country:fra', 'country:por', 'country:esp', 'country:ita', 'country:ger',
  'country:ned', 'country:bel', 'country:eng', 'country:bra',
];

/** Sourced from Wikipedia/VFF/Yonhap/CAF/FIFA research, Sept–Nov 2026. */
const POLICY_OVERRIDES: Partial<Record<CountryId, NationalCoachPolicy>> = {
  'country:bra': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:arg': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:ger': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:ita': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:esp': { foreignBias: 0.08, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:fra': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:por': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:ned': { foreignBias: 0.12, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:cro': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:uru': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:eng': { foreignBias: 0.15, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:kor': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:jpn': { foreignBias: 0 },
  'country:irn': { foreignBias: 0 },
  'country:chn': { foreignBias: 0.10, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:ind': { foreignBias: 0.10, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:aus': { foreignBias: 0.15, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:vie': { foreignBias: 0.85, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:tha': { foreignBias: 0.60, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:idn': { foreignBias: 0.60, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:mas': { foreignBias: 0.55, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:sgp': { foreignBias: 0.50, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:phi': { foreignBias: 0.50, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:ksa': { foreignBias: 0.35, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:qat': { foreignBias: 0.50, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:uae': { foreignBias: 0.50, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:irq': { foreignBias: 0.60, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:mar': { foreignBias: 0.20, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:egy': { foreignBias: 0.20, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:alg': { foreignBias: 0.30, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:tun': { foreignBias: 0.25, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:sen': { foreignBias: 0.25, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:cmr': { foreignBias: 0.25, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:civ': { foreignBias: 0.40, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:nga': { foreignBias: 0.45, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:gha': { foreignBias: 0.50, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:cod': { foreignBias: 0.55, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:rsa': { foreignBias: 0.30, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:ken': { foreignBias: 0.50, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:mex': { foreignBias: 0.30, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:usa': { foreignBias: 0.20, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:can': { foreignBias: 0.30, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:crc': { foreignBias: 0.35, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:hon': { foreignBias: 0.50, preferredForeignCountries: ELITE_COACHING_NATIONS },
};

const CONFEDERATION_BIAS: Record<Confederation, number> = {
  UEFA: 0.12,
  CONMEBOL: 0.12,
  CONCACAF: 0.40,
  CAF: 0.55,
  AFC: 0.50,
  OFC: 0.35,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function coachTierForRank(fifaRank: number): CoachMarketTier {
  if (fifaRank <= 20) return 'elite';
  if (fifaRank <= 50) return 'strong';
  if (fifaRank <= 110) return 'mid';
  return 'lower';
}

export function getNationalCoachPolicy(country: Country | undefined): NationalCoachPolicy {
  if (!country) return { foreignBias: 0 };
  const override = POLICY_OVERRIDES[country.id];
  if (override) return override;
  const rank = country.fifaRank ?? 211;
  return {
    foreignBias: clamp(CONFEDERATION_BIAS[country.confederation] + (rank > 80 ? 0.15 : 0), 0, 1),
  };
}

export function foreignCoachSourceWeights(
  team: NationalTeam,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
): Array<{ value: CountryId; weight: number }> {
  const policy = getNationalCoachPolicy(countries[team.countryId]);
  const base = foreignCoachOriginChoices({
    hostCountryId: team.countryId,
    tier: coachTierForRank(team.fifaRank ?? 211),
    countries,
    namePools,
  });
  const allowed = policy.preferredForeignCountries
    ? new Set<string>(policy.preferredForeignCountries)
    : null;
  return base
    .filter((candidate) => !allowed || allowed.has(candidate.value))
    .map((candidate) => ({ ...candidate, weight: allowed ? candidate.weight * 8 : candidate.weight }));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/sim/international/coachPolicy.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/coachPolicy.ts src/sim/international/coachPolicy.test.ts
git commit -m "feat: add real-world-informed national team coach policy"
```

---

### Task 2: Exact foreign-quota coach assignment

**Files:**
- Modify: `src/sim/international/staff.ts:27-53,222-275`
- Modify: `src/sim/international/staff.test.ts:5-9,141-205`

**Interfaces:**
- Consumes: `getNationalCoachPolicy`, `coachTierForRank`, `foreignCoachSourceWeights` from `./coachPolicy`.
- Produces: `FOREIGN_NATIONAL_COACH_RATIO`, unchanged `ensureNationalTeamStaff`, `processNationalStaffContracts`.

- [ ] **Step 1: Write the failing tests**

In `src/sim/international/staff.test.ts`, change the import to remove `foreignNationalCoachChance` and add `FOREIGN_NATIONAL_COACH_RATIO`:

```ts
import {
  ensureNationalTeamStaff,
  FOREIGN_NATIONAL_COACH_RATIO,
  processNationalStaffContracts,
} from './staff';
```

Replace the four `expect(foreignNationalCoachChance(...)).toBe(0.25)` lines with:

```ts
expect(FOREIGN_NATIONAL_COACH_RATIO).toBe(0.25);
```

Replace the existing `it.each(['senior', 'u20'] ...)` block (lines ~176–205) with:

```ts
  it('assigns exactly 25% foreign coaches across a full world', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('quota-full'), 2025);

    const activeTeams = Object.values(state.nationalTeams!).filter((t) => t.active);
    const slots = activeTeams.length * 2;
    let foreign = 0;
    for (const team of activeTeams) {
      for (const id of [team.headCoachId!, team.assistantCoachId!]) {
        if (state.staff[id].nationalityId !== team.countryId) foreign += 1;
      }
    }
    expect(foreign).toBe(Math.round(FOREIGN_NATIONAL_COACH_RATIO * slots));
  });

  it.each(['country:bra', 'country:kor'] as const)(
    'only gives %s foreign coaches from elite coaching nations',
    (countryId) => {
      for (let seed = 0; seed < 120; seed += 1) {
        const state = makeMinimalState();
        state.nationalTeams = Object.fromEntries(
          Object.entries(state.nationalTeams!).filter(([, t]) => t.countryId === countryId),
        );
        ensureNationalTeamStaff(state, createRng(`elite-source-${countryId}-${seed}`), 2025);
        for (const team of Object.values(state.nationalTeams)) {
          for (const id of [team.headCoachId!, team.assistantCoachId!]) {
            const nationality = state.staff[id].nationalityId;
            if (nationality === team.countryId) continue;
            expect(ELITE_COACHING_NATIONS).toContain(nationality);
          }
        }
      }
    },
  );

  it('sources Vietnam foreign coaches only from East Asia', () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const state = makeMinimalState();
      state.nationalTeams = Object.fromEntries(
        Object.entries(state.nationalTeams!).filter(([, t]) => t.countryId === 'country:vie'),
      );
      ensureNationalTeamStaff(state, createRng(`vietnam-source-${seed}`), 2025);
      for (const team of Object.values(state.nationalTeams)) {
        for (const id of [team.headCoachId!, team.assistantCoachId!]) {
          const nationality = state.staff[id].nationalityId;
          if (nationality === team.countryId) continue;
          expect(['country:kor', 'country:jpn']).toContain(nationality);
        }
      }
    }
  });
```

Add this import at the top:

```ts
import { ELITE_COACHING_NATIONS } from '../generation/staff';
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/sim/international/staff.test.ts`
Expected: FAIL — `FOREIGN_NATIONAL_COACH_RATIO` is not exported; distribution assertions fail.

- [ ] **Step 3: Rewrite the selection logic**

In `src/sim/international/staff.ts`, replace the import of `foreignCoachOriginChoices` and the flat-chance block (lines 15, 27–53) with:

```ts
import { foreignCoachSourceWeights, getNationalCoachPolicy } from './coachPolicy';
import type { Rng } from '../rng';
```

Remove `coachTierForRank`, `FOREIGN_NATIONAL_COACH_CHANCE`, `foreignNationalCoachChance`, and `pickForeignNationality`; insert:

```ts
export const FOREIGN_NATIONAL_COACH_RATIO = 0.25;

interface CoachSlot {
  team: NationalTeam;
  role: StaffRole;
  key: 'headCoachId' | 'assistantCoachId';
}

function pickForeignNationality(
  team: NationalTeam,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
  rng: Rng,
): CountryId {
  const candidates = foreignCoachSourceWeights(team, countries, namePools);
  return candidates.length > 0 ? rng.weighted(candidates) : team.countryId;
}

function pickForeignSlots(
  slots: CoachSlot[],
  count: number,
  countries: Record<CountryId, Country>,
  rng: Rng,
): Set<string> {
  const candidates = slots.filter(
    (slot) => getNationalCoachPolicy(countries[slot.team.countryId]).foreignBias > 0,
  );
  const chosen = new Set<string>();
  while (chosen.size < count && candidates.length > 0) {
    const picked = rng.weighted(
      candidates.map((slot) => ({
        value: slot,
        weight: getNationalCoachPolicy(countries[slot.team.countryId]).foreignBias,
      })),
    );
    chosen.add(`${picked.team.id}:${picked.role}`);
    candidates.splice(candidates.indexOf(picked), 1);
  }
  return chosen;
}
```

Replace the body of `ensureNationalTeamStaff` (lines 222–275) with:

```ts
export function ensureNationalTeamStaff(
  state: GameState,
  rng: Rng,
  seasonYear: number,
): void {
  if (!state.nationalTeams) return;
  const namePools = loadNamePools();

  const teams = Object.values(state.nationalTeams).sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const roles: Array<{ role: StaffRole; key: 'headCoachId' | 'assistantCoachId' }> = [
    { role: 'head_coach', key: 'headCoachId' },
    { role: 'assistant', key: 'assistantCoachId' },
  ];

  const slots: CoachSlot[] = [];
  let totalSlots = 0;
  let currentForeign = 0;
  for (const team of teams) {
    if (!team.active) continue;
    for (const { role, key } of roles) {
      totalSlots += 1;
      const currentId = team[key];
      const current = currentId ? state.staff[currentId] : undefined;
      if (current && !current.retired && current.nationalTeamId === team.id) {
        if (current.nationalityId !== team.countryId) currentForeign += 1;
        continue;
      }
      slots.push({ team, role, key });
    }
  }

  const eligible = slots.filter(
    (slot) => getNationalCoachPolicy(state.countries[slot.team.countryId]).foreignBias > 0,
  ).length;
  const foreignCount = Math.min(Math.max(0, Math.round(FOREIGN_NATIONAL_COACH_RATIO * totalSlots) - currentForeign), eligible);
  const foreignSlots = pickForeignSlots(slots, foreignCount, state.countries, rng);

  for (const slot of slots) {
    const isForeign = foreignSlots.has(`${slot.team.id}:${slot.role}`);
    const targetNat = isForeign
      ? pickForeignNationality(slot.team, state.countries, namePools, rng)
      : slot.team.countryId;

    let hired: Staff | null = null;
    if (rng.chance(0.5)) {
      hired = tryHireExistingStaff(state, slot.team, slot.role, targetNat, rng, seasonYear);
    }
    if (!hired) {
      hired = generateNationalStaffMember(
        state, slot.team, slot.role, targetNat, namePools, rng, seasonYear,
      );
      state.staff[hired.id] = hired;
    }
    slot.team[slot.key] = hired.id;
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/sim/international/staff.test.ts`
Expected: PASS. If the full-world count is off by one, confirm `activeCountryIds.length` is even (20 teams × 2 roles = 40 slots → 10 foreign).

- [ ] **Step 5: Commit**

```bash
git add src/sim/international/staff.ts src/sim/international/staff.test.ts
git commit -m "feat: allocate national team coaches by exact foreign quota and policy"
```

---

### Task 3: Transfer records for national-team origin/destination

**Files:**
- Modify: `src/domain/types.ts:455-467`
- Modify: `src/domain/schema.ts:462-474`
- Modify: `src/sim/transfers/ai.ts:55-65,683-704`
- Modify: `src/features/transfers/TransfersPage.tsx:33-45,113-135,223-232`
- Modify: `src/domain/schema.test.ts` (append one test)
- Modify: `src/features/transfers/TransfersPage.test.tsx` (append one test)

**Interfaces:**
- Consumes: `NationalTeamId` from `../../domain/types`.
- Produces: `Transfer.fromNationalTeamId?`, `Transfer.toNationalTeamId?`; `recordStaffTransfer(..., fromNationalTeamId?, toNationalTeamId?)`.

- [ ] **Step 1: Write failing tests**

Append to `src/domain/schema.test.ts`:

```ts
  it('accepts transfers with optional national-team origin and destination', () => {
    const state = validState();
    const withNt = structuredClone(state);
    const head = withNt.staff['staff:a'];
    withNt.seasons[0].transfers.push({
      id: 'transfer:nt', seasonId: withNt.seasons[0].id, type: 'staff', window: 'offseason', week: 1,
      staffId: head.id, fromClubId: null, toClubId: head.clubId,
      fromNationalTeamId: 'nt:senior:country:eng', toNationalTeamId: null,
      fee: 0, salary: head.salary,
    });
    expect(gameStateSchema.safeParse(withNt).success).toBe(true);
  });
```

In `src/features/transfers/TransfersPage.test.tsx`, add to the imports `makeNationalTeam` is not available; build the NT inline. Append inside `describe`:

```ts
  it('shows a national team as the origin of a staff transfer', () => {
    const staff = makeStaff({
      id: 'staff:nt-coach', role: 'head_coach', clubId: to.id,
      displayName: 'National Coach', nationalityId: 'country:eng',
    });
    const ntTransfer = {
      ...transfer, id: 'transfer:nt', type: 'staff' as const, playerId: undefined,
      staffId: staff.id, fromNationalTeamId: 'nt:senior:country:eng',
      fromClubId: null, toClubId: to.id,
    };
    const ntSeason = makeSeason({
      id: 'season:2025-26', year: 2025, currentWeek: 18,
      competitionClubs: { [competition.id]: [from.id, to.id] }, transfers: [ntTransfer],
    });
    useCareerStore.setState((s) => ({
      career: {
        ...s.career!,
        staff: { [staff.id]: staff },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng', countryId: 'country:eng', tier: 'senior', active: true,
            fifaPoints: 1500, fifaRank: 20, previousFifaRank: 20, strengthTier: 'strong',
            headCoachId: staff.id, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
          },
        },
        seasons: [ntSeason], currentSeasonId: ntSeason.id,
      },
    }));
    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    expect(screen.getByText('National Coach')).toBeInTheDocument();
    expect(screen.getByText('England').closest('a')).toHaveAttribute(
      'href', '/national-teams/nt:senior:country:eng',
    );
  });
```

Also add `makeStaff` to the fixture import in that test file.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/domain/schema.test.ts src/features/transfers/TransfersPage.test.tsx`
Expected: FAIL — new `Transfer` fields are stripped/rejected by zod, and no national-team link renders.

- [ ] **Step 3: Add the optional fields and UI rendering**

In `src/domain/types.ts`, add to `Transfer` after `toClubId`:

```ts
  fromNationalTeamId?: NationalTeamId | null;
  toNationalTeamId?: NationalTeamId | null;
```

In `src/domain/schema.ts`, add inside `transferSchema` after `toClubId`:

```ts
  fromNationalTeamId: idSchema.nullable().optional(),
  toNationalTeamId: idSchema.nullable().optional(),
```

In `src/sim/transfers/ai.ts`, add to `TransferInput` (after `toClubId`):

```ts
  fromNationalTeamId?: NationalTeamId | null;
  toNationalTeamId?: NationalTeamId | null;
```

Then change `recordStaffTransfer` signature and body:

```ts
function recordStaffTransfer(
  season: Season,
  staff: Staff,
  fromClubId: ClubId | null,
  toClubId: ClubId | null,
  window: TransferWindow,
  week: number,
  rng: Rng,
  fee = 0,
  existingIds?: Set<string>,
  fromNationalTeamId: NationalTeamId | null = null,
  toNationalTeamId: NationalTeamId | null = null,
): Transfer {
  return pushTransfer(season, {
    type: 'staff',
    window,
    week,
    staffId: staff.id,
    fromClubId,
    toClubId,
    fromNationalTeamId,
    toNationalTeamId,
    fee,
    salary: staff.salary,
  }, rng, existingIds);
}
```

Add `NationalTeamId` to the type import at the top of `ai.ts`.

In `src/features/transfers/TransfersPage.tsx`, add after `ClubCell`:

```tsx
function TeamCell({
  game, transfer, side,
}: {
  game: GameState;
  transfer: Transfer;
  side: 'from' | 'to';
}) {
  const nationalTeamId = side === 'from'
    ? transfer.fromNationalTeamId
    : transfer.toNationalTeamId;
  if (nationalTeamId) {
    const team = game.nationalTeams?.[nationalTeamId];
    const country = team ? getCountryDisplay(game, team.countryId) : null;
    return (
      <Link
        to={`/national-teams/${nationalTeamId}`}
        className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
      >
        {country ? <Flag country={country} width={20} /> : null}
        <span>{country?.name ?? nationalTeamId}</span>
      </Link>
    );
  }
  return <ClubCell game={game} clubId={side === 'from' ? transfer.fromClubId : transfer.toClubId} />;
}
```

Replace the `from`/`to` column renders with:

```tsx
      render: (transfer) => <TeamCell game={game} transfer={transfer} side="from" />,
...
      render: (transfer) => <TeamCell game={game} transfer={transfer} side="to" />,
```

Extend the search haystack in the filtering block:

```ts
          const ntNames = [transfer.fromNationalTeamId, transfer.toNationalTeamId]
            .map((id) => {
              const team = id ? game.nationalTeams?.[id] : undefined;
              return team ? getCountryDisplay(game, team.countryId).name : '';
            })
            .join(' ');
          return normalizeText(`${person.name} ${clubsText} ${ntNames}`).includes(query);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/domain/schema.test.ts src/features/transfers/TransfersPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/schema.ts src/sim/transfers/ai.ts src/features/transfers/TransfersPage.tsx src/domain/schema.test.ts src/features/transfers/TransfersPage.test.tsx
git commit -m "feat: record national team origin and destination on coach transfers"
```

---

### Task 4: Clubs can poach national team coaches; national teams refill

**Files:**
- Modify: `src/sim/transfers/ai.ts:706-729,784-959`
- Modify: `src/sim/transfers/ai.test.ts` (append tests in `describe('runStaffMarket')`)

**Interfaces:**
- Consumes: `ensureNationalTeamStaff` from `../international/staff`; `NationalTeamId` from `../../domain/types`.
- Produces: `findPoachableCoach` result gains `fromNationalTeamId`; `runStaffMarket` refills vacated national teams.

- [ ] **Step 1: Write failing tests**

Add `makeCountry` to the fixture import at the top of `src/sim/transfers/ai.test.ts`, then append inside `describe('runStaffMarket', ...)`:

```ts
  function gameWithNationalCoach() {
    const game = gameWith(22, 22, 0);
    game.countries['country:bra'] = makeCountry({
      id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br',
      confederation: 'CONMEBOL', strength: 5, fifaRank: 5,
    });
    game.clubs[clubA.id].reputation = 98;
    const coach = makeStaff({
      id: 'staff:nt-coach', clubId: null, nationalTeamId: 'nt:senior:country:bra',
      role: 'head_coach', salary: 300_000, nationalityId: 'country:bra',
    });
    game.staff[coach.id] = coach;
    game.nationalTeams = {
      'nt:senior:country:bra': {
        id: 'nt:senior:country:bra', countryId: 'country:bra', tier: 'senior', active: true,
        fifaPoints: 1600, fifaRank: 5, previousFifaRank: 5, strengthTier: 'strong',
        headCoachId: coach.id, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
      },
    };
    return { game, coach };
  }

  it('lets a club sign a head coach away from a national team and refills the national team', () => {
    const { game, coach } = gameWithNationalCoach();
    const transfers = runStaffMarket(game, createRng('nt-poach'), 'midseason');

    const move = transfers.find((t) => (
      t.staffId === coach.id && t.fromNationalTeamId === 'nt:senior:country:bra' && t.toClubId === clubA.id
    ));
    expect(move).toBeDefined();
    expect(game.staff[coach.id].clubId).toBe(clubA.id);
    expect(game.staff[coach.id].nationalTeamId).toBeNull();
    expect(game.nationalTeams!['nt:senior:country:bra'].headCoachId).toBeTruthy();
    expect(game.nationalTeams!['nt:senior:country:bra'].headCoachId).not.toBe(coach.id);
    for (const member of Object.values(game.staff)) {
      expect(member.clubId === null || member.nationalTeamId == null).toBe(true);
    }
  });

  it('respects the reputation gate for national team coaches', () => {
    const { game, coach } = gameWithNationalCoach();
    game.clubs[clubA.id].reputation = 40;
    const transfers = runStaffMarket(game, createRng('nt-poach-blocked'), 'midseason');
    expect(transfers.some((t) => t.staffId === coach.id)).toBe(false);
    expect(game.staff[coach.id].nationalTeamId).toBe('nt:senior:country:bra');
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/sim/transfers/ai.test.ts`
Expected: FAIL — no transfer has `fromNationalTeamId`, NT coach unchanged.

- [ ] **Step 3: Add national team candidates to the poach search**

In `src/sim/transfers/ai.ts`, replace `findPoachableCoach` (lines 706–729) with:

```ts
type PoachCandidate = {
  coach: Staff;
  fromClubId?: ClubId;
  fromNationalTeamId?: NationalTeamId;
  fee: number;
};

function findPoachableCoach(
  state: GameState,
  buyerClubId: ClubId,
  staffByClub: Map<ClubId, Staff[]>,
): PoachCandidate | null {
  const buyer = state.clubs[buyerClubId];
  if (!buyer) return null;
  const candidates: Array<PoachCandidate & { score: number }> = [];

  for (const [sellerClubId, staffList] of staffByClub.entries()) {
    if (sellerClubId === buyerClubId) continue;
    const seller = state.clubs[sellerClubId];
    if (!seller || buyer.reputation < seller.reputation + 8) continue;
    const coach = staffList.find((s) => s.role === 'head_coach' && !s.retired);
    if (!coach) continue;
    const fee = Math.round(coach.salary * 1.5);
    if (buyer.transferBudget < fee) continue;
    candidates.push({ coach, fromClubId: sellerClubId, fee, score: staffScore(coach) });
  }

  for (const team of Object.values(state.nationalTeams ?? {})) {
    if (!team.active || !team.headCoachId) continue;
    const coach = state.staff[team.headCoachId];
    if (!coach || coach.retired || coach.nationalTeamId !== team.id) continue;
    const nationalRep = team.strengthTier === 'strong' ? 88 : team.strengthTier === 'average' ? 70 : 52;
    if (buyer.reputation < nationalRep + 8) continue;
    candidates.push({ coach, fromNationalTeamId: team.id, fee: 0, score: staffScore(coach) });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.coach.id.localeCompare(b.coach.id));
  return candidates[0];
}

function releaseNationalTeamCoach(state: GameState, nationalTeamId: NationalTeamId, coach: Staff): void {
  const team = state.nationalTeams?.[nationalTeamId];
  if (team && team.headCoachId === coach.id) team.headCoachId = null;
  coach.nationalTeamId = null;
}
```

In `runStaffMarket`, add `let fromNationalTeamId: NationalTeamId | null = null;` beside `let fromClubId` in the role-fill loop, and `let replacementFromNationalTeamId: NationalTeamId | null = null;` beside `let replacementFromClubId` in the replacement block. Set them from the poach results:

```ts
          fromClubId = poachable.fromClubId ?? null;
          fromNationalTeamId = poachable.fromNationalTeamId ?? null;
```

```ts
        replacementFromClubId = poachable.fromClubId ?? null;
        replacementFromNationalTeamId = poachable.fromNationalTeamId ?? null;
```

Before assigning the new club, call:

```ts
      if (fromNationalTeamId) {
        releaseNationalTeamCoach(state, fromNationalTeamId, candidate);
      }
```

and for the replacement block likewise:

```ts
      if (replacementFromNationalTeamId) {
        releaseNationalTeamCoach(state, replacementFromNationalTeamId, replacement);
      }
```

Because a national-team origin has `fromClubId === null`, it flows through the existing `else` (free-agent) branch. Pass the origin into the two `else`-branch `recordStaffTransfer` calls:

```ts
          recordStaffTransfer(season, candidate, null, clubId, window, week, rng, 0, existingTransferIds, fromNationalTeamId),
```

```ts
          recordStaffTransfer(
            season, replacement, null, clubId, window, week, rng, 0, existingTransferIds,
            replacementFromNationalTeamId,
          ),
```

The `if (fromClubId)` club-to-club calls keep their existing signature (their optional NT arguments default to `null`).

Finally, add at the end of `runStaffMarket` before `return transfers;`:

```ts
  ensureNationalTeamStaff(state, rng, season.year);
```

Add the import at the top:

```ts
import { ensureNationalTeamStaff } from '../international/staff';
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/sim/transfers/ai.test.ts`
Expected: PASS (including all existing staff-market tests). If a test fails because `ensureNationalTeamStaff` creates coaches in a fixture with `nationalTeams`, add `countries` to that fixture or keep `nationalTeams` absent in unrelated tests.

- [ ] **Step 5: Full verification**

```bash
npm run typecheck
npm test
```
Expected: both succeed.

- [ ] **Step 6: Commit**

```bash
git add src/sim/transfers/ai.ts src/sim/transfers/ai.test.ts
git commit -m "feat: allow clubs to poach national team coaches and refill national teams"
```

---

## Self-Review Notes

- Spec coverage: static policy (Task 1), 25% quota + policy selection (Task 2), club↔NT transfers and history (Tasks 3–4), deterministic tests and invariant checks (all tasks), no schema bump (Task 3).
- Execution order matters: Task 2 depends on Task 1's exports; Task 4 depends on Task 3's `recordStaffTransfer` signature and `fromNationalTeamId`.
- Known limitation: tiny custom worlds with no eligible foreign-open team will fall below 25% (eligible-slot cap), as documented in the spec.
