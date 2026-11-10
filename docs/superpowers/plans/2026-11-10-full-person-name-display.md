# Full 2–3 Part Display Names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every person name shown in the UI is a full 2–3 part name, never an initial abbreviation such as `A. Moreno`, for new worlds, saved worlds, and imported careers.

**Architecture:** One pure `buildDisplayName` rule in the domain is used by the name generator and by a normalization pass that rewrites `displayName` when loading or importing careers. UI keeps rendering `displayName`; person detail pages use it as their title.

**Tech Stack:** React 19, TypeScript, Vite, Zustand, IndexedDB (`idb`), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-10-full-person-name-display-design.md`

## Global Constraints

- Display name is exactly 2–3 name components: given-first `First Last`; family-first `Last [Middle] First`.
- Full words only; no first-name initials. No character truncation.
- A naturalized person's second surname is omitted from `displayName` but preserved in `fullName`.
- Apply to players, staff, assistant coaches, and referees.
- Apply to new worlds, existing IndexedDB worlds, and imported export files.
- Do not change IDs, ratings, history, `fullName`, schema version, or export shape.

## Review Focus

- Naturalized Vietnamese 4-part `fullName` must display as 3 family-first parts, not 4 and not reversed.
- Multi-word surnames such as `Van der Meulen` and `De los Santos` must stay intact.
- Legacy saves/imports containing `A. Moreno` must be normalized on load/import even before the next save.
- Name-pool exhaustion must append a uniqueness suffix without cutting a long name back to 20 characters.
- Malformed or unexpected `fullName` in imported data must fall back to a 2-part name without throwing.

---

### Task 1: Display-name rule

**Files:**
- Create: `src/domain/personName.ts`
- Create: `src/domain/personName.test.ts`
- Modify: `src/domain/types.ts:64-71`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `export type NameOrder = 'given-first' | 'family-first'` in `src/domain/types.ts`
  - `NamePool.nameOrder?: NameOrder`
  - `export interface PersonNameParts { firstName: string; lastName: string; fullName: string; naturalized?: boolean }`
  - `export function buildDisplayName(person: PersonNameParts, nameOrder: NameOrder): string`

- [ ] **Step 1: Write the failing tests**

Create `src/domain/personName.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildDisplayName } from './personName';

describe('buildDisplayName', () => {
  it('builds a two-part given-first name', () => {
    expect(buildDisplayName({
      firstName: 'Alex', lastName: 'Moreno', fullName: 'Alex Moreno',
    }, 'given-first')).toBe('Alex Moreno');
  });

  it('keeps a three-part family-first name', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'Nguyễn Văn An',
    }, 'family-first')).toBe('Nguyễn Văn An');
  });

  it('drops the second surname from a naturalized family-first name', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'Nguyễn Trần Văn An', naturalized: true,
    }, 'family-first')).toBe('Nguyễn Văn An');
  });

  it('keeps two parts when a naturalized family-first name has no middle name', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'Nguyễn Trần An', naturalized: true,
    }, 'family-first')).toBe('Nguyễn An');
  });

  it('preserves multi-word surnames', () => {
    expect(buildDisplayName({
      firstName: 'Maximiliano', lastName: 'Van der Meulen', fullName: 'Maximiliano Van der Meulen',
    }, 'given-first')).toBe('Maximiliano Van der Meulen');
  });

  it('falls back to a two-part name when fullName is malformed', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'An Nguyễn',
    }, 'family-first')).toBe('Nguyễn An');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/domain/personName.test.ts`

Expected: FAIL because `./personName` does not exist.

- [ ] **Step 3: Implement the type and helper**

In `src/domain/types.ts`, add `NameOrder` and use it in `NamePool`:

```ts
export type NameOrder = 'given-first' | 'family-first';
```

```ts
nameOrder?: NameOrder;
```

Create `src/domain/personName.ts`. For `family-first`, strip the known `lastName` prefix and `firstName` suffix from `fullName`, then drop the first remaining token when `naturalized` is true (that token is the second surname):

```ts
import type { NameOrder } from './types';

export interface PersonNameParts {
  firstName: string;
  lastName: string;
  fullName: string;
  naturalized?: boolean;
}

export function buildDisplayName(person: PersonNameParts, nameOrder: NameOrder): string {
  if (nameOrder === 'given-first') {
    return `${person.firstName} ${person.lastName}`;
  }

  const prefix = `${person.lastName} `;
  const suffix = ` ${person.firstName}`;
  if (
    person.fullName.length <= prefix.length + suffix.length
    || !person.fullName.startsWith(prefix)
    || !person.fullName.endsWith(suffix)
  ) {
    return `${person.lastName} ${person.firstName}`;
  }

  const between = person.fullName
    .slice(prefix.length, person.fullName.length - suffix.length)
    .split(/\s+/)
    .filter(Boolean);
  const middle = person.naturalized ? between.slice(1) : between;
  return [person.lastName, ...middle, person.firstName].join(' ');
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/domain/personName.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/personName.ts src/domain/personName.test.ts
git commit -m "feat: add two-to-three-part display name rule"
```

---

### Task 2: Generate full display names

**Files:**
- Modify: `src/sim/generation/names.ts`
- Modify: `src/sim/generation/names.test.ts`
- Modify: `src/sim/generation/players.ts:41,449-478`
- Modify: `src/sim/generation/players.test.ts`
- Modify: `src/sim/generation/staff.ts:32,125-146`
- Modify: `src/sim/generation/staff.test.ts:32`
- Modify: `src/sim/generation/referees.test.ts:30`
- Modify: `src/sim/generation/world.test.ts:1-3,75-76`

**Interfaces:**
- Consumes: `buildDisplayName(person, nameOrder)` from Task 1.
- Produces: `GeneratedName.displayName` is now the 2–3 part name; generation fallback suffixes no longer truncate names.

- [ ] **Step 1: Update the naming tests to the new behavior**

In `src/sim/generation/names.test.ts`, replace every `displayName.length <= 20` assertion with the new expectations below (and rename the naturalized test to mention the three-part display name):

```ts
it('produces a full two-part display name and a full name', () => {
  const countries = loadCountries();
  const pools = loadNamePools();
  const country = countries.find((c) => c.id === 'country:fra')!;
  const name = generatePersonName(country, pools[country.id], createRng('name-seed'));
  expect(name.fullName.length).toBeGreaterThan(0);
  expect(name.displayName).toBe(`${name.firstName} ${name.lastName}`);
  expect(name.displayName).not.toMatch(/^[A-Z]\./);
  expect(name.firstName.length).toBeGreaterThan(0);
  expect(name.lastName.length).toBeGreaterThan(0);
});
```

Update the Vietnamese test:

```ts
expect(name.displayName).toBe(name.fullName);
expect(name.displayName.split(' ')).toHaveLength(3);
```

Update the naturalized Vietnamese test:

```ts
const parts = name.fullName.split(' ');
expect(parts).toHaveLength(4);
expect(parts[0]).toBe(name.lastName);
expect(parts[3]).toBe(name.firstName);
expect(name.displayName).toBe(`${name.lastName} ${parts[2]} ${name.firstName}`);
```

Update the long naturalized test:

```ts
expect(name.displayName).toBe(`${name.firstName} ${name.lastName}`);
expect(name.displayName).not.toMatch(/^[A-Z]\./);
```

- [ ] **Step 2: Run the naming tests to verify they fail**

Run: `npm test -- src/sim/generation/names.test.ts`

Expected: FAIL because the generator still produces initials or truncates.

- [ ] **Step 3: Implement the generator change**

In `src/sim/generation/names.ts`:

- Import `buildDisplayName`.
- Replace the `displayName` expression with:

```ts
displayName: buildDisplayName(
  { firstName, lastName, fullName, naturalized: secondLastName !== null },
  pool.nameOrder ?? 'given-first',
),
```

- Delete `MAX_DISPLAY_NAME_LENGTH`, `buildFamilyFirstDisplayName`, `buildGivenFirstDisplayName`, and `truncate`.

- [ ] **Step 4: Run the naming tests to verify they pass**

Run: `npm test -- src/sim/generation/names.test.ts`

Expected: PASS.

- [ ] **Step 5: Update the generation invariant tests**

In `src/sim/generation/players.test.ts`, import `buildDisplayName` and `NamePool`, replace the `displayName.length <= 20` assertion with helper equality, and add the exhaustion test:

```ts
expect(squad.every((p) => p.displayName === buildDisplayName(
  p, namePools[p.birthCountryId]!.nameOrder ?? 'given-first',
))).toBe(true);
expect(squad.every((p) => !/^[A-Z]\./.test(p.displayName))).toBe(true);
```

```ts
it('keeps long names intact when a name pool is exhausted', () => {
  const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
  const tinyPool: NamePool = {
    countryId: club.countryId,
    firstNames: ['Maximiliano'],
    lastNames: ['Van der Meulen'],
    nameOrder: 'given-first',
  };
  const squad = generateSquad({
    club,
    countries: countryMap,
    namePools: { ...namePools, [club.countryId]: tinyPool },
    rng: createRng('name-exhaustion'),
    seasonYear: 2025,
  });
  const localPlayers = squad.filter((p) => p.nationalityId === club.countryId && !p.naturalized);
  expect(localPlayers.length).toBeGreaterThan(1);
  expect(localPlayers.some((p) => p.displayName === 'Maximiliano Van der Meulen 2')).toBe(true);
});
```

In `src/sim/generation/staff.test.ts` and `src/sim/generation/referees.test.ts`, replace the `<= 20` assertion with the same helper equality using the person's `nationalityId` name order. In `src/sim/generation/world.test.ts`, import `loadNamePools` and `buildDisplayName`, build `const namePools = loadNamePools();` once, and replace the `<= 20` assertion with:

```ts
expect(player.displayName).toBe(buildDisplayName(
  player, namePools[player.birthCountryId]!.nameOrder ?? 'given-first',
));
```

- [ ] **Step 6: Run the generation tests to verify the fallback test fails**

Run: `npm test -- src/sim/generation/names.test.ts src/sim/generation/players.test.ts src/sim/generation/staff.test.ts src/sim/generation/referees.test.ts src/sim/generation/world.test.ts`

Expected: FAIL on the name-pool exhaustion test because the fallback still truncates to 20 characters.

- [ ] **Step 7: Remove the 20-character fallback**

In `src/sim/generation/players.ts` and `src/sim/generation/staff.ts`, remove `MAX_DISPLAY_NAME_LENGTH` and change the exhaustion fallback to keep the full base name:

```ts
const base = candidate.displayName.replace(/\s+\d+$/, '');
let suffixNumber = 2;
let displayName: string;
do {
  displayName = `${base} ${suffixNumber}`;
  suffixNumber += 1;
} while (usedNames.has(displayName));
```

- [ ] **Step 8: Run the generation tests to verify they pass**

Run: `npm test -- src/sim/generation/names.test.ts src/sim/generation/players.test.ts src/sim/generation/staff.test.ts src/sim/generation/referees.test.ts src/sim/generation/world.test.ts`

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/sim/generation
git commit -m "feat: generate full two-to-three-part display names"
```

---

### Task 3: Normalize stored person names

**Files:**
- Create: `src/lib/personNames.ts`
- Create: `src/lib/personNames.test.ts`

**Interfaces:**
- Consumes: `buildDisplayName` from Task 1, `loadNamePools` from `src/data/seedData.ts`.
- Produces: `export function normalizeCareerDisplayNames(state: GameState): GameState` — mutates each person's `displayName` and returns `state`.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/personNames.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeCountry, makeGameState, makePlayer } from '../test/fixtures';
import { normalizeCareerDisplayNames } from './personNames';

describe('normalizeCareerDisplayNames', () => {
  it('normalizes abbreviated player, staff, and referee names and is idempotent', () => {
    const state = makeGameState();
    state.players['player:eng-001'].displayName = 'S. Green';
    state.staff['staff:eng-001'].displayName = 'A. Morgan';
    state.referees['referee:eng-001'].displayName = 'M. Cole';

    normalizeCareerDisplayNames(state);
    normalizeCareerDisplayNames(state);

    expect(state.players['player:eng-001'].displayName).toBe('Sam Green');
    expect(state.staff['staff:eng-001'].displayName).toBe('Alex Morgan');
    expect(state.referees['referee:eng-001'].displayName).toBe('Mark Cole');
  });

  it('keeps a naturalized Vietnamese display name to three family-first parts', () => {
    const vietnam = makeCountry({ id: 'country:vie', name: 'Vietnam', code: 'VIE', flagCode: 'vn' });
    const player = makePlayer({
      id: 'player:vie-nat',
      firstName: 'An',
      lastName: 'Nguyễn',
      fullName: 'Nguyễn Trần Văn An',
      displayName: 'N. An',
      nationalityId: 'country:bra',
      birthCountryId: vietnam.id,
      naturalized: true,
    });
    const state = makeGameState({ players: { [player.id]: player } });

    normalizeCareerDisplayNames(state);

    expect(state.players[player.id].displayName).toBe('Nguyễn Văn An');
  });

  it('falls back to two parts for a malformed full name', () => {
    const player = makePlayer({
      firstName: 'An',
      lastName: 'Nguyễn',
      fullName: 'An Nguyễn',
      displayName: 'A. Nguyễn',
      birthCountryId: 'country:vie',
    });
    const state = makeGameState({ players: { [player.id]: player } });

    normalizeCareerDisplayNames(state);

    expect(state.players[player.id].displayName).toBe('Nguyễn An');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/lib/personNames.test.ts`

Expected: FAIL because `./personNames` does not exist.

- [ ] **Step 3: Implement the normalization pass**

Create `src/lib/personNames.ts`:

```ts
import { loadNamePools } from '../data/seedData';
import { buildDisplayName } from '../domain/personName';
import type { GameState, NameOrder } from '../domain/types';

const NAME_ORDER_BY_COUNTRY = new Map<string, NameOrder>(
  Object.values(loadNamePools()).map((pool) => [pool.countryId, pool.nameOrder ?? 'given-first']),
);

function nameOrderFor(countryId: string): NameOrder {
  return NAME_ORDER_BY_COUNTRY.get(countryId) ?? 'given-first';
}

export function normalizeCareerDisplayNames(state: GameState): GameState {
  for (const player of Object.values(state.players)) {
    player.displayName = buildDisplayName(player, nameOrderFor(player.birthCountryId));
  }
  for (const member of Object.values(state.staff)) {
    member.displayName = buildDisplayName(member, nameOrderFor(member.nationalityId));
  }
  for (const referee of Object.values(state.referees)) {
    referee.displayName = buildDisplayName(referee, nameOrderFor(referee.nationalityId));
  }
  return state;
}
```

Players use `birthCountryId` because that is always the country whose name pool generated the name, including naturalized players. Staff and referees use `nationalityId` because that is their name-pool country.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/lib/personNames.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/personNames.ts src/lib/personNames.test.ts
git commit -m "feat: normalize stored person display names"
```

---

### Task 4: Normalize on load and import

**Files:**
- Modify: `src/lib/storage.ts:111-133`
- Modify: `src/lib/storage.test.ts`
- Modify: `src/store/careerStore.ts:316-327`
- Modify: `src/store/careerStore.test.ts`

**Interfaces:**
- Consumes: `normalizeCareerDisplayNames(state)` from Task 3.
- Produces: `validateCareer` returns normalized state; `replaceCareer` saves and exposes normalized state.

- [ ] **Step 1: Write the failing load test**

Add to `src/lib/storage.test.ts`:

```ts
it('normalizes legacy abbreviated names when loading a saved world', async () => {
  const state = career('legacy-names');
  const player = Object.values(state.players)[0];
  player.displayName = 'S. Green';

  await saveWorld('world-legacy-names', 'Legacy Names', state);
  const loaded = await loadWorld('world-legacy-names');

  expect(loaded?.record.state.players[player.id].displayName).toBe('Sam Green');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/lib/storage.test.ts`

Expected: FAIL; the loaded `displayName` is still `S. Green`.

- [ ] **Step 3: Normalize in `validateCareer`**

In `src/lib/storage.ts`, import `normalizeCareerDisplayNames` and call it after `assertReferentialIntegrity` succeeds, before the logo refresh loops:

```ts
normalizeCareerDisplayNames(parsed.data);
```

- [ ] **Step 4: Run the load test to verify it passes**

Run: `npm test -- src/lib/storage.test.ts`

Expected: PASS.

- [ ] **Step 5: Write the failing import test**

Add to `src/store/careerStore.test.ts` (and add `currentWorldId: null, currentWorldName: ''` to the file's existing `beforeEach` reset so this test cannot leak state):

```ts
it('normalizes imported career names before saving and exposing them', async () => {
  const state = makeGameState();
  state.players['player:eng-001'].displayName = 'S. Green';
  saveWorld.mockResolvedValue(undefined);

  useCareerStore.setState({ currentWorldId: 'world-import', currentWorldName: 'Imported' });
  await useCareerStore.getState().replaceCareer(state);

  expect(useCareerStore.getState().career?.players['player:eng-001'].displayName).toBe('Sam Green');
  expect(saveWorld).toHaveBeenCalledWith('world-import', 'Imported', state);
});
```

- [ ] **Step 6: Run the import test to verify it fails**

Run: `npm test -- src/store/careerStore.test.ts`

Expected: FAIL; `replaceCareer` saves and exposes the old `S. Green`.

- [ ] **Step 7: Normalize in `replaceCareer`**

In `src/store/careerStore.ts`, import `normalizeCareerDisplayNames` and use the returned state:

```ts
async replaceCareer(career) {
  set({ status: 'simulating', error: null });
  try {
    const normalized = normalizeCareerDisplayNames(career);
    const worldId = get().currentWorldId ?? 'legacy-world';
    const worldName = get().currentWorldName || 'Thế giới của tôi';
    await saveWorld(worldId, worldName, normalized);
    getSimulationClient().syncState(toWorkerState(normalized));
    set({ career: normalized, status: 'ready', error: null, restoredFromBackup: false });
  } catch (error) {
    set({ status: 'ready', error: errorMessage(error) });
  }
},
```

- [ ] **Step 8: Run the store test to verify it passes**

Run: `npm test -- src/store/careerStore.test.ts`

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/lib/storage.ts src/lib/storage.test.ts src/store/careerStore.ts src/store/careerStore.test.ts
git commit -m "feat: normalize display names on load and import"
```

---

### Task 5: Person detail pages and test fixtures

**Files:**
- Modify: `src/features/players/PlayerPage.tsx:339-351`
- Modify: `src/features/staff/StaffMemberPage.tsx:91-102`
- Modify: `src/features/referees/RefereePage.tsx:125-136`
- Modify: `src/features/players/PlayersPage.test.tsx`
- Modify: `src/features/staff/StaffPage.test.tsx`
- Create: `src/features/referees/RefereePage.test.tsx`
- Modify: `src/test/fixtures.ts:65-74,119-128,141-147`
- Modify: `src/domain/selectors.test.ts:49-51`

**Interfaces:**
- Consumes: normalized `displayName` from earlier tasks.
- Produces: detail page titles use `displayName`; no `Known as` line is rendered.

- [ ] **Step 1: Update the player test and verify it fails**

In `src/features/players/PlayersPage.test.tsx`, change the fixtures and assertions:

```ts
displayName: 'Alice Smith',
fullName: 'Alice Silva Smith',
```

```ts
displayName: 'Bob Jones',
fullName: 'Bob Jones',
```

Replace `A. Smith` with `Alice Smith` and `B. Jones` with `Bob Jones` in the existing assertions. Add to the `PlayerPage` test:

```ts
expect(screen.getByRole('heading', { name: 'Alice Smith' })).toBeInTheDocument();
expect(screen.queryByText(/Known as/)).not.toBeInTheDocument();
expect(screen.queryByText('Alice Silva Smith')).not.toBeInTheDocument();
```

Run: `npm test -- src/features/players/PlayersPage.test.tsx`

Expected: FAIL because `PlayerPage` still uses `fullName` as the title and renders `Known as`.

- [ ] **Step 2: Update `PlayerPage`**

Change the `PageHeader` title to `player.displayName` and delete the `Known as` block. Run the test again:

Run: `npm test -- src/features/players/PlayersPage.test.tsx`

Expected: PASS.

- [ ] **Step 3: Add the staff detail test and verify it fails**

In `src/features/staff/StaffPage.test.tsx`, change `activeCoach` to have a longer legal name:

```ts
displayName: 'Active Coach',
fullName: 'Active Silva Coach',
```

Import `Route`, `Routes`, and `StaffMemberPage`, then add:

```ts
it('uses the display name on the staff detail page and hides the old known-as line', () => {
  render(
    <MemoryRouter initialEntries={['/staff/staff:active']}>
      <Routes>
        <Route path="/staff/:staffId" element={<StaffMemberPage />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { name: 'Active Coach' })).toBeInTheDocument();
  expect(screen.queryByText(/Known as/)).not.toBeInTheDocument();
});
```

Run: `npm test -- src/features/staff/StaffPage.test.tsx`

Expected: FAIL because `StaffMemberPage` still uses `fullName`.

- [ ] **Step 4: Update `StaffMemberPage`**

Change the title to `member.displayName` and remove the `Known as` block. Re-run the test:

Run: `npm test -- src/features/staff/StaffPage.test.tsx`

Expected: PASS.

- [ ] **Step 5: Add the referee detail test and verify it fails**

Create `src/features/referees/RefereePage.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeGameState, makeReferee } from '../../test/fixtures';
import { RefereePage } from './RefereePage';

const referee = makeReferee({
  id: 'referee:detail',
  displayName: 'Mark Cole',
  fullName: 'Mark Anthony Cole',
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({ referees: { [referee.id]: referee } }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('RefereePage', () => {
  it('uses the display name as the title and hides the old known-as line', () => {
    render(
      <MemoryRouter initialEntries={['/referees/referee:detail']}>
        <Routes>
          <Route path="/referees/:refereeId" element={<RefereePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Mark Cole' })).toBeInTheDocument();
    expect(screen.queryByText(/Known as/)).not.toBeInTheDocument();
    expect(screen.queryByText('Mark Anthony Cole')).not.toBeInTheDocument();
  });
});
```

Run: `npm test -- src/features/referees/RefereePage.test.tsx`

Expected: FAIL because `RefereePage` still uses `fullName`.

- [ ] **Step 6: Update `RefereePage`**

Change the title to `referee.displayName` and remove the `Known as` block. Re-run the test:

Run: `npm test -- src/features/referees/RefereePage.test.tsx`

Expected: PASS.

- [ ] **Step 7: Update shared fixtures and selector expectations**

In `src/test/fixtures.ts`, change the defaults to:

```ts
displayName: 'Sam Green',
```

```ts
displayName: 'Alex Morgan',
```

```ts
displayName: 'Mark Cole',
```

In `src/domain/selectors.test.ts`, update the three expectations to `Sam Green`, `Alex Morgan`, and `Mark Cole`.

Run: `npm test -- src/domain/selectors.test.ts`

Expected: PASS.

- [ ] **Step 8: Run the full test suite**

Run: `npm test`

Expected: PASS.

- [ ] **Step 9: Run TypeScript**

Run: `npm run typecheck`

Expected: PASS with no TypeScript errors.

- [ ] **Step 10: Run ESLint**

Run: `npm run lint`

Expected: PASS with no ESLint errors.

- [ ] **Step 11: Commit**

```bash
git add src/features/players/PlayerPage.tsx src/features/players/PlayersPage.test.tsx src/features/staff/StaffMemberPage.tsx src/features/staff/StaffPage.test.tsx src/features/referees/RefereePage.tsx src/features/referees/RefereePage.test.tsx src/test/fixtures.ts src/domain/selectors.test.ts
git commit -m "feat: show full display names on person pages"
```
