# Foreign Player Development-Fit Model

**Date:** 2026-11-11
**Status:** Proposed for approval

## Intent

Mid-tier and lower-tier clubs should not be locked to FIFA top-100 origins, nor should every outside-top-100 origin be a 0.01% accident. Foreign recruitment should reflect football development and club fit, not FIFA rank alone.

## Current Behavior

- Recruitment tiers from club reputation: elite `>=85`, strong `75-84`, mid `60-74`, lower `<60`.
- Elite/strong draw from the global top 100 plus a global 0.01% outside-top-100 tail.
- Mid draws from same-confederation top 100 plus the global 0.01% tail.
- Lower draws from same-confederation countries of all ranks.
- `Country.strength` is a curated 1-5 football-development tier but is currently unused by the foreign model.
- Only 64 countries have name pools. The only outside-top-100 pool countries are Vietnam (116), Fiji (148), New Caledonia (156), and Solomon Islands (152).

## Goals

- Mid and lower clubs can sign same-confederation players outside the top 100 at a realistic rate.
- Mid and lower clubs keep a small chance to sign top-100 players from outside their confederation.
- Elite and strong clubs keep the 0.01% outside-top-100 guard.
- Football development (`Country.strength`) and club fit influence origin weights.
- Naturalized players, U19 squads, and staff inherit the same origin model.
- The model stays deterministic, pure, and testable through `foreignOriginChoices`.

## Non-Goals

- Adding new name pools, countries, or seed data.
- Changing squad foreign counts, naturalization chances, or staff foreign chances.
- Changing transfer-market or match logic.

## Approaches Considered

**A. Soft fit (chosen).** Multiply rank weight by a development weight and a club-fit weight; assemble origin pools by region and tier, with normalized target shares. Keeps diversity and allows rare exceptions.

**B. Hard development bands.** Restrict each club tier to a fixed `strength` band before rank weighting. Easier to explain, but too rigid and blocks realistic moves such as a Vietnamese club signing a Brazilian.

## Origin Weight

For every candidate country:

```ts
weight = fifaRankWeight(fifaRank)
  * developmentWeight(country.strength)
  * clubFit(recruitmentTier, country.strength)
```

The existing `fifaRankWeight` bands stay unchanged:

| FIFA rank | Weight |
|---|---:|
| 1-10 | 8 |
| 11-30 | 5 |
| 31-60 | 3 |
| 61-100 | 1 |
| 101-150 | 1.5 |
| 151+ | 1.0 |

The 1.5/1.0 bands remain useful for regional pools and are not used by elite/strong primary pools.

### Development Weight

| `strength` | Weight |
|---:|---:|
| 1 | 0.6 |
| 2 | 1.0 |
| 3 | 1.5 |
| 4 | 2.2 |
| 5 | 3.0 |

### Club Fit

| Tier | s1 | s2 | s3 | s4 | s5 |
|---|---:|---:|---:|---:|---:|
| elite | 0.15 | 0.25 | 0.45 | 0.75 | 1.00 |
| strong | 0.25 | 0.50 | 0.80 | 1.00 | 0.90 |
| mid | 0.60 | 1.00 | 1.00 | 0.80 | 0.45 |
| lower | 1.00 | 1.00 | 0.70 | 0.35 | 0.15 |

This is a soft band: lower clubs can still sign a strength-5 player, but rarely; elite clubs mostly sign from developed football nations, but can still sign from smaller top-100 nations.

## Origin Pool Composition

Target shares are shares of foreign-origin draws. Each component is scaled to its target total; if a component is empty, its share redistributes proportionally across the remaining components.

| Tier | Same-confederation top 100 | Same-confederation outside top 100 | Global top 100 outside confederation | Global outside-top-100 tail |
|---|---:|---:|---:|---:|
| elite | 0% | 0% | 100% | 0.01% of primary |
| strong | 0% | 0% | 100% | 0.01% of primary |
| mid | 85% | 5% | 10% | 0% |
| lower | Same-confederation all ranks: 92% | included in primary | 8% | 0% |

Notes:

- The club's own country is always excluded.
- Elite/strong: primary pool is global top 100; the tail is distributed across all outside-top-100 countries with name pools, weighted by `developmentWeight * clubFit`. Total tail weight is exactly `0.0001 * primaryWeight`.
- Mid: same-confederation top 100 is primary; same-confederation outside top 100 is a normal pool (not a 0.01% tail); global top 100 outside the confederation is a smaller pool.
- Lower: same-confederation all ranks is primary; global top 100 outside the confederation is a smaller pool.
- If a mid club has no same-confederation top-100 candidates, use same-confederation all ranks as primary and keep the global top-100 component.
- If a lower club has no same-confederation candidates, fall back to global all ranks and skip the separate global top-100 component.
- If no candidates exist, return an empty array (existing behavior).

## Files

- `src/sim/generation/foreignOrigins.ts`: add `developmentWeight` and `clubFit`; rewrite `foreignOriginChoices` pool assembly and component scaling.
- `src/sim/generation/foreignOrigins.test.ts`: update raw-weight assertions; add development/club-fit, mid/lower share, fallback, and seeded-frequency tests.
- `src/sim/generation/players.test.ts`: optional non-flaky diversity assertion for mid/lower imports.
- No seed-data changes.

## Test Plan

1. Unit-test `developmentWeight` and `clubFit` tables.
2. Elite Bayern: only top-100 primary choices plus tail; tail fraction `<= 0.0002`; top-100 weight equals the composite formula; own country excluded.
3. Mid AFC club: same-confederation top-100 choices, positive same-confederation outside-top-100 choices, positive global top-100 outside-confederation choices; shares within +/-2 percentage points of 85/5/10.
4. Lower AFC club: same-confederation all-rank choices with positive weights; global top-100 outside-confederation share within +/-2 percentage points of 8%.
5. Fallback: synthetic OFC mid club with no regional top-100 candidates still returns regional all ranks plus global top 100.
6. Seeded simulation: 10,000 Bayern draws have outside-top-100 frequency `<= 0.0002`; 1,000 mid AFC draws have same-confederation outside-top-100 frequency in `0.03-0.08`; 1,000 lower AFC draws have global top-100 frequency in `0.05-0.12`.
7. Existing world, player-count, staff, and determinism tests still pass. Update only assertions that assumed exact raw rank weights or that all lower-tier choices stay in one confederation.

## Risks

- Current seed data limits observable diversity: only Vietnam and the three OFC nations are outside the top 100 and have name pools. The model generalizes, but adding more name pools is a separate data task.
- `Country.strength` is coarse; it is the only curated development signal available without new data.
- The club-fit table is heuristic and may need tuning after inspecting generated squads.
- Changing weights changes generated squads for a given seed. Existing tests assert ranges and counts, not exact player identities.

## Builder Decisions Left Open

- Exact helper shape for component scaling.
- Whether to export `developmentWeight` and `clubFit` for direct unit tests.
- Minor tuning of target shares within +/-2 percentage points and table values, as long as the tier ordering and the elite/strong 0.01% guard stay fixed.
