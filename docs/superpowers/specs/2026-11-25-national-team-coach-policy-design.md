# National Team Coach Policy & Club↔National Team Coach Transfers Design

Date: 2026-11-25

## Intent & Why

`ensureNationalTeamStaff` currently gives every national team a flat 25% chance of a foreign head coach / assistant (`FOREIGN_NATIONAL_COACH_CHANCE`), with source countries gated only by confederation and football prestige. This produces readable but unrealistic appointments: a team such as Brazil can end up with an East Asian coach, while real-world national teams differ sharply in coaching tradition. Research (Wikipedia's current national managers list, VFF, Yonhap, CAF/FIFA, Reuters, Sept–Nov 2026) shows Brazil and Korea are strongly domestic-oriented but not absolute — Brazil's rare foreign hire was elite Italian (Ancelotti, 2025), Korea used a Spanish caretaker in 2026 — while Vietnam consistently hires Koreans (Park Hang-seo, Kim Sang-sik) and African federations mix local coaches with European/Brazilian ones. The unrealistic case is the **source country**, not the mere existence of a foreign coach.

The user wants national team coach generation to follow **real-world coaching policy** while keeping coaches **fictional**. Real-world information is used only to decide (a) whether a national team tends to use a domestic or foreign coach and (b) which countries its foreign coaches typically come from. The overall 75% domestic / 25% foreign distribution must remain. Coaches must also be able to move between national teams and clubs in both directions.

This applies when a **new world is created**; existing saves keep their current coaches and adopt the new policy only when a slot is naturally refilled.

## Goals

1. Per-country coach policy derived from a one-time web research pass, stored as static code data (no runtime network calls, deterministic worlds, offline-first).
2. Exact 25% foreign share of national team coach slots in a full world, distributed according to each team's policy; teams with `foreignBias = 0` never receive a foreign coach.
3. Foreign coaches sourced mainly from the countries that realistically supply that national team, still filtered through the existing prestige/confederation gate to avoid nonsensical pairings.
4. Club → national team and national team → club coach moves simulated during transfer windows, recorded in `Transfer` history, with the national team refilled immediately.
5. Deterministic, testable behavior; no schema version bump.

## Non-Goals

- No real coach names, no live web/API lookups during world creation or simulation.
- No UI for manually moving coaches between national teams and clubs.
- No re-rolling coaches in existing saves.
- No changes to player generation or match-engine coach effects.

## Anti-Goals

- Never generate a foreign coach from outside a team's realistic source pool (e.g. a Korean coach for Brazil). Sports with `foreignBias: 0` stay domestic-only.
- Never let a staff member hold both `clubId` and `nationalTeamId`.
- Never leave an active national team without a head coach after a transfer window.
- Never break loading of saves that lack the new optional `Transfer` fields.

## Approaches Considered

### Approach A — Static curated policy table + exact foreign quota *(Selected)*
A small TS module holds explicit overrides for ~50 notable national teams plus a confederation/rank-based default for the rest. `ensureNationalTeamStaff` computes the number of foreign slots from the target ratio and allocates them by policy weight, capped at the number of eligible slots. Club↔national team movement is added to the existing AI transfer market.

- **Trade-offs:** deterministic, offline, cheap to test, and directly encodes the user's 75/25 requirement. The curated table needs periodic human review if real-world coaching trends change; ~161 countries rely on defaults.

### Approach B — Fetch coach data at world creation (rejected)
Look up each national team's current coach online when generating the world.

- **Trade-offs:** cannot map directly to fictional coaches, non-deterministic across seeds/time, requires network in an offline-first app, and fails for custom worlds.

### Approach C — Keep flat 25% per slot (rejected)
- **Trade-offs:** simple but is the source of the unrealistic appointments the user wants removed.

## Design Details

### 1. Policy data — new `src/sim/international/coachPolicy.ts`

```ts
export interface NationalCoachPolicy {
  /** 0 = domestic-only, 1 = very open to foreign coaches. */
  foreignBias: number;
  /** Real-world typical source countries for this team's foreign coaches. */
  preferredForeignCountries?: readonly CountryId[];
}

export function getNationalCoachPolicy(countryId: CountryId): NationalCoachPolicy;
export function foreignCoachSourceWeights(
  team: NationalTeam,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
): Array<{ value: CountryId; weight: number }>;
```

- Explicit override map for ~50 notable countries, based on a one-time web research pass (current coaching tradition and common foreign source countries). Examples: Brazil and South Korea `foreignBias: 0.05` with preferred sources limited to elite UEFA/CONMEBOL nations; Vietnam `foreignBias: 0.85` with Korea/Japan as preferred sources; several CAF sides `foreignBias: 0.5–0.7` with European/Brazilian sources; Japan/Iran `foreignBias: 0` (strong domestic tradition).
- Default when no override: derive `foreignBias` from confederation and `fifaRank` (weaker sides and confederations with a history of foreign coaches skew higher; CONMEBOL/UEFA powers skew low). Clamped to `[0, 1]`.
- `foreignCoachSourceWeights` merges `preferredForeignCountries` with `foreignCoachOriginChoices` from `src/sim/generation/staff.ts`: preferred countries get a high weight, other eligible countries keep the existing prestige/confederation-derived weight. Host country is always excluded.
- No network, no persisted schema change — the table is versioned with the code.

### 2. Quota selection — `src/sim/international/staff.ts`

- Replace `foreignNationalCoachChance` / `FOREIGN_NATIONAL_COACH_CHANCE` with a single `FOREIGN_NATIONAL_COACH_RATIO = 0.25` (remove the old chance function; its only caller is a test).
- When slots need filling, consider all active teams with an empty/invalid coach slot:
  - `targetForeign = round(FOREIGN_NATIONAL_COACH_RATIO × totalSlots)`.
  - `currentForeign` = number of already-valid national team coaches whose `nationalityId !== team.countryId`.
  - foreign slots to grant now = `max(0, targetForeign - currentForeign)`, capped by the number of fillable slots with `foreignBias > 0`.
  - Select those slots by weighted sampling without replacement using `foreignBias`, breaking equal weights by team id then role (`head_coach` before `assistant`); remaining slots are domestic.
  - Rationale: at world creation all slots are empty so the ratio is exact; in later calls only the deficit is granted so the global ratio stays at ~25% without a save flag.
- For a foreign slot, choose nationality with `rng.weighted(foreignCoachSourceWeights(...))`; for a domestic slot use `team.countryId`. Existing hire/generate, poaching replacement, contract renewal and free-agent bookkeeping stay unchanged.

### 3. National team → club transfers — `src/sim/transfers/ai.ts`

- Extend `findPoachableCoach` to also consider active national team head coaches, using the same reputation gate (`buildNationalTeamClubAdapter(...).reputation` or equivalent strength-tier mapping) and a `fee` of 0 (there is no selling club).
- Return origin as either `fromClubId` or `fromNationalTeamId`; the two call sites (vacant head-coach fill and offseason replacement) clear the national team slot (`team.headCoachId = null`, `coach.nationalTeamId = null`) when the origin is a national team, then continue with the normal `clubId`/`clubHistory` assignment.
- Call `ensureNationalTeamStaff(state, rng, season.year)` at the end of `runStaffMarket` so the vacated national team is refilled by the quota policy in the same tick. Check for import cycles; `international/staff.ts` does not import `transfers/ai.ts`.
- Club → national team stays in `tryHireExistingStaff`, now constrained by the policy-chosen nationality.

### 4. Transfer history

- Add optional `fromNationalTeamId?: NationalTeamId` and `toNationalTeamId?: NationalTeamId` to `Transfer` in `src/domain/types.ts` and `src/domain/schema.ts`. Optional fields keep old saves valid.
- `recordStaffTransfer` gains optional national-team origin/destination arguments.
- `src/features/transfers/TransfersPage.tsx` / `transferDisplay.ts`: render a flag + link to `/national-teams/:id` for national-team origin/destination instead of `Free agent`.

### 5. Tests

- `src/sim/international/staff.test.ts`: exact 25% foreign share on a full world; Brazil/Korea foreign coaches (if any) limited to elite UEFA/CONMEBOL sources across many seeds; Vietnam favors East Asian foreign sources; deterministic repeat calls; poaching invariant; contract turnover preserves the ratio.
- `src/sim/transfers/ai.test.ts`: club poaches a national team coach; national team slot cleared and refilled; `clubId`/`nationalTeamId` mutually exclusive; transfer record has national-team origin.
- `src/domain/schema.test.ts` (if present) / export-import tests: transfers with and without the new optional fields validate.

## What's Left to the Builder

- Exact curated country list and bias values from the research pass.
- UI styling of the national-team flag cell in `TransfersPage` (follow existing `Flag` usage).

## Risks

- Real-world coaching traditions change; the static table may need periodic review.
- In tiny custom worlds with no foreign-open team, the exact 25% quota cannot be met; eligible-slot cap takes precedence over the ratio.
- Adding `ensureNationalTeamStaff` at the end of `runStaffMarket` may re-fill unrelated national team vacancies earlier than before; this is intentional but should be watched in simulation tests.
