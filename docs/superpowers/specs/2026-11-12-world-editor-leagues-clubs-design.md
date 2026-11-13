# World Editor: Leagues & Clubs

**Status:** approved  
**Date:** 2026-11-12  
**Updated:** 2026-11-13  
**Scope:** career-sim world editor for leagues and clubs

## 1. Intent

The career world is currently fixed at generation time: the seeded leagues, clubs, badges and squads are the only ones a player can ever have. This feature adds a World Editor so a player can shape the world they manage in:

- add leagues, including second and third divisions;
- add clubs to any league, with generated squads and staff;
- edit league and club names, logos, tiers, team counts and strengths;
- delete leagues and clubs with an explicit, honest warning about what is destroyed.

The user clarified that **league tier is the division level (1/2/3)** and **club strength is strong / average / weak**. They are separate values. A tier-2 club may be average or weak; a tier-3 club must be weak.

A league may have **any number of teams from 3 to 24, odd or even**. Odd sizes are supported with a bye each round. A league with 0 clubs is dormant until it is filled.

**Custom leagues join their country's promotion/relegation pyramid.** For example, if Portugal has a tier-1 league, a new league created in Portugal defaults to the second division and can exchange clubs with the Portuguese tier 1. Only adjacent tiers in the same country exchange clubs; there is no cross-country promotion.

The editor is launched from the **Welcome screen**, not from the in-app sidebar. It edits the active saved world (the one Continue would open). Loading a different world from Load Game makes that world active; the editor then edits that one.

## 2. Goals

- A dedicated `/editor` page reachable from Welcome, with Leagues and Clubs tabs.
- Add a league with name, logo, country, tier and chosen team count. A country has at most one league per tier; suggest the first free tier: no league → 1; tier 1 exists → 2; tiers 1 and 2 exist → 3. The player may choose another free tier.
- Add a club with name, logo, league and strength. Generate a senior squad, a U19 squad and staff so the club can play from next season.
- Edit names, logos, tiers, team counts and strengths of seeded and custom leagues/clubs.
- Move an existing club to another league. A move takes effect next season.
- Delete a club or a league. Deleting a league deletes all its clubs. Players and staff of deleted clubs become free agents.
- Let custom leagues join their country's promotion/relegation pyramid, including second and third divisions.
- Keep saves valid and keep the simulation safe when the world changes mid-season.

## 3. Non-goals

- Creating custom cups, super cups, continental competitions or youth competitions.
- A fourth division, more than one league per country and tier, or cross-country promotion/relegation.
- Promotion play-offs for pairs that involve a custom league.
- Editing players, staff, stadiums, budgets, colours or reputations directly.
- Regenerating an existing club's squad when its strength changes.
- A general-purpose database admin tool outside leagues and clubs.
- Undo. Deletions are permanent after confirmation.

## 4. Anti-goals

- A change that silently corrupts a save or makes the next rollover throw an unexplained error.
- A destructive action without a warning that names the clubs, players and competitions affected.
- A UI that shows an edit as applied when it only lives in React state and is lost on reload.
- Rebalancing every existing match by giving seeded clubs a new strength modifier.

## 5. What the code does today

- `Competition.tier` is `1 | 2`; `Club.tier` mirrors the league level and is also used by player/staff generation and club value. There is no tier 3 and no club strength field.
- `startNextSeason` requires every league to contain exactly `competition.teamCount` clubs, every club to be in exactly one league, and every club to have a squad. It has no notion of a dormant league, a next-season target or a pending move.
- `generateRoundRobin` rejects an odd club count. A 3–24 team league therefore cannot be scheduled for every allowed size.
- `buildDomesticSlots` has 34 weekend weeks plus hard-coded midweek weeks for a few seeded leagues, and throws when the slot count does not match the round count. A custom 24-club league needs 46 rounds and would currently fail.
- Promotion assumes the five `DOMESTIC_PAIRS` always exist, are tier 1 and 2, and have complete play-offs. Deleting, re-tiering or resizing a league would throw during rollover. Custom leagues have no route into the pyramid.
- `CompetitionPage` imports the hard-coded pair list and assumes tier 2 always has a promotion play-off.
- Continental initialization can throw when a confederation no longer has enough clubs. Super cup creation can select a deleted club from a fallback.
- `validateCareer` in `src/lib/storage.ts` overwrites seeded club and competition logos with the seed data on every load. That would erase user-uploaded logos on reload.
- The welcome screen already calls `init()`, which loads the active saved world into the store. The editor can therefore edit the active world without a separate world picker.
- The app has reusable `Modal`, `Input`, `Select`, `Combobox`, `Button`, `DataTable`, `Pagination`, `Badge`, `PageHeader` and `EmptyState` components.

## 6. Approaches considered

### A. Dedicated Editor page, launched from Welcome (chosen)

A `/editor` route with two tabs and modals. It has room for tables of 900+ clubs, validation messages and delete warnings. It does not compete with the dense existing leagues/clubs pages, and it keeps destructive tools away from everyday browsing. The entry point is a fourth Welcome action button; no sidebar item.

Trade-off: one more route and page to maintain. Accepted because inline editing would spread destructive actions through pages used every week, and a welcome modal cannot hold the club list.

### B. Edit in place on Competitions/Clubs pages

Reuses existing pages and lists, but mixes a database editor into pages a player uses daily. Delete warnings and season-timing notes would be scattered, and the clubs page already has filters and pagination to protect. Rejected.

### C. Editor modal on the Welcome screen

Smallest navigation change, but a 900-club list, two entity types, forms and delete confirmations in a modal would be cramped and hard to make accessible. Rejected.

## 7. Decisions

### 7.1 Navigation and placement

- Add a **World Editor** button to `src/features/welcome/WelcomePage.tsx`, between Continue and Load Game.
- The button is disabled when no saved world exists or the store is busy. It shows the active world name as its subtitle.
- The handler mirrors Continue: if a career is already in memory, navigate to `/editor`; otherwise load the ongoing world first, then navigate.
- Add `{ path: 'editor', element: <EditorPage /> }` inside the existing `AppLayout` in `src/app/router.tsx`. The sidebar gets **no** Editor item.
- The editor header shows the world name and a "Back to welcome" link to `/`.
- If the editor is reached with no career loaded, show an `EmptyState` linking to Welcome. This is a defensive path only.

### 7.2 Domain model

`src/domain/types.ts`:

```ts
export type CompetitionTier = 1 | 2 | 3;
export type ClubStrength = 'strong' | 'average' | 'weak';

export interface Competition {
  // ...existing fields
  tier: CompetitionTier | null;
  teamCount: number;              // size of the season currently in play; 0 when dormant/not yet played
  nextTeamCount?: number;         // user-chosen target for the next season; 0 or 3..24
  createdSeasonId?: SeasonId;     // custom leagues: first season they may appear in
}

export interface Club {
  // ...existing fields
  tier: CompetitionTier;                 // division of the club's current league
  strength?: ClubStrength;               // omitted on seeded clubs; derived from reputation
  nextCompetitionId?: CompetitionId;     // pending move, applied at rollover
}
```

Every country has at most one domestic league per tier. This makes adjacent-tier promotion pairs unambiguous and is enforced by the editor and the save checks. A custom league is marked by `createdSeasonId`; seeded competitions have no such field.

Helpers in `src/domain/clubs.ts` (new, small):

- `getClubStrength(club): ClubStrength` — explicit `strength`, otherwise `reputation >= 80 ? 'strong' : reputation >= 55 ? 'average' : 'weak'`.
- `allowedStrengths(tier): readonly ClubStrength[]` — tier 1 all three; tier 2 `average | weak`; tier 3 `weak`.
- `strengthReputationRange(strength)` — strong `80..99`, average `55..79`, weak `0..54`.
- `applyStrengthChoice(club, strength)` — used when the user explicitly picks a strength: store it and move reputation into that strength's range (up or down).
- `downgradeStrengthForTier(club, tier)` — used for automatic tier changes and relegation: keep the current strength if allowed; otherwise move down to the strongest allowed strength and lower reputation into that range. It never upgrades a club.
- `legalStrengthsForMove(club, targetTier)` — the intersection of the current tier's allowed strengths and the target tier's allowed strengths, so a club is legal both before and after a pending move.
- `getProjectedCompetitionId(club): CompetitionId` — `nextCompetitionId ?? competitionId`.

**Team-count model.** `teamCount` is always the size of the season currently in play, so current-season fixtures, standings, promotion checks and save validation stay internally consistent. `nextTeamCount` is the user's chosen size for the next season. If it is absent, the next season's size is the projected club membership. At rollover, membership must equal the target; `teamCount` becomes that value and `nextTeamCount` is cleared. This lets the player choose 18 teams for next season without rewriting the current season's table.

A playing league has **3–24 clubs, odd or even**. Zero clubs is dormant. A mid-season deletion can leave the current season with 1 or 2 clubs; the save still loads and fixtures already played stay honest, but rollover is blocked until the projected next-season membership is 0 or 3–24. A league only plays with a bye when its size is odd.

**Historical validation.** A single `teamCount` cannot describe every past season after a resize. Size checks therefore apply to the **current season only**. Past seasons are historical records; their stored rosters and results are not compared to the current target. This is what allows mid-season deletions and resizes to leave a valid save.

`getClubStrength` gives seeded clubs a meaningful label without rewriting 922 seed records. A seeded Manchester City (96) reads Strong; a seeded tier-2 club (≤68) reads Average. The label does not add a match-engine modifier. The tier-strength rule is enforced for clubs with an explicit `strength`; derived strength on an untouched seeded club is display-only, so an old save can never fail to load because a historical relegation left a reputation-derived Strong club in tier 2.

### 7.3 What strength means

Strength is the club's world-building band. It is **not** an instant squad rewrite.

- New clubs get reputation `85 / 65 / 45` for strong / average / weak, then generate their squad and staff from that reputation.
- Editing strength on an existing club re-bands its reputation into the strength's range (strong 80–99, average 55–79, weak 0–54) by clamping the current value to the nearest bound; it does not jump to the band's default. This changes future youth intake, player valuation, transfer behaviour and staff generation; it does not rewrite the current squad or past results, and it does not add a match modifier.
- Automatic relegation from tier 1 to tier 2 downgrades a Strong club to Average (cap-only) so the tier rule stays true; tier 2 to tier 3 downgrades Average to Weak. Promotion never upgrades strength, including tier 3 → 2 and tier 2 → 1.
- Lowering a league's tier downgrades only the clubs that are now too strong for the new tier; it never upgrades a Weak club to Average just because Average is allowed. The edit modal says so before saving.
- A club with a pending move must satisfy both its current tier and its target tier. Moving a tier-3 club up can keep it Weak; moving a tier-1 club down to tier 2 requires Average or Weak now; moving to tier 3 requires Weak now. The club is never upgraded while waiting.
- The editor will show: "Strength affects reputation and newly generated players. Existing squads are unchanged."

This keeps the existing match balance intact while making the field real in the world model. If the user later wants strength to alter match strength, that is a separate gameplay change.

### 7.4 Timing semantics

| Change | When it applies |
|---|---|
| League name, short name, logo | Immediately |
| League tier | Immediately; club tiers/strengths downgrade immediately |
| League team count | Stored as the next-season target; current season unchanged |
| Club name, short name, logo | Immediately |
| Club strength | Immediately (reputation band); existing squad unchanged |
| New league | Exists immediately; first scheduled next season |
| New club | Exists immediately with squad; first scheduled next season |
| Move club to another league | Stored as `nextCompetitionId`; applied at next rollover |
| Promotion / relegation | At rollover, using active adjacent-tier pairs in the same country |
| Delete club / league | Immediately, including current-season cleanup |

The current season's fixtures, standings and cup brackets are never regenerated. A new club simply has no current-season fixtures. A moved club finishes the current season under its old league's fixtures and table; its club page shows "Current league → Next season league" while a move is pending.

A newly created custom league is dormant (`teamCount = 0`) until the next rollover. It cannot take part in promotion in the season it is created because it has no completed table; its pair becomes active from its first playing season onward.

### 7.5 League operations

All operations live in `src/sim/editor.ts` and mutate a draft `GameState`; they throw user-facing errors for invalid input. The editor only creates **domestic leagues**: `type = 'league'`, `format = 'double_round_robin'`. It never creates cups, super cups, continental competitions or youth competitions, and it does not edit those seeded records. Update/delete operations reject any competition that is not `type: 'league'`.

**Create league**

```ts
createLeague(state, { name, logo, countryId, tier, teamCount })
```

- Validate country exists, name is non-empty after trim, tier is 1/2/3, the tier is free in that country, and `teamCount` is 0 (dormant) or 3–24 (odd or even).
- Generate `competition:custom:<slug>-<n>`; increment `n` until unused. `slug` is `normalizeText(name)` with non-alphanumerics collapsed to `-`, falling back to `league` when empty.
- `shortName = name`, `type = 'league'`, `format = 'double_round_robin'`, `teamCount = 0`, `nextTeamCount = chosen teamCount`, `createdSeasonId = state.currentSeasonId`.
- Add an empty `currentSeason.competitionClubs[id] = []` so the current save remains valid.
- No standings or fixtures are created now.
- A league with 0 clubs is dormant and valid. A positive target of 3–24 is the size the league must reach before its first season.
- The custom league immediately joins its country's pyramid: once it has played a season, it is paired with the adjacent free tier above and below, if any.

**Update league**

```ts
updateLeague(state, id, { name?, logo?, tier?, teamCount? })
```

- Name and logo apply immediately.
- `teamCount` edits set `nextTeamCount` and use the same 0 or 3–24 validation, odd or even. The current season's `teamCount`, fixtures and table are untouched. The player must make membership match before rollover (readiness shows "18 / 20").
- Tier change is rejected when the target tier is already occupied in that country by another league. Downgrades current members' `tier` and strength where needed. Clubs whose `nextCompetitionId` points at this league are downgraded too, because they must be legal when they arrive.
- Tier change never touches fixtures, standings or results.
- A tier change can alter which adjacent-tier pairs are active. The relevant pair becomes active, inactive or changes direction according to the new tiers (see 7.8) rather than throwing.

**Suggest tier**

```ts
suggestLeagueTier(state, countryId): CompetitionTier | null
```

- Return the first free tier in 1, 2, 3 order.
- No `type: 'league'` competition with tier 1 in the country → 1 (this includes the empty-country case and a country that only has a custom tier 2/3).
- Has a league tier 1, no league tier 2 → 2.
- Has league tiers 1 and 2, no tier 3 → 3.
- All three tiers occupied → `null`; the form says the country has no free division and cannot add a league.
- The user may override to another free tier, but never to an occupied tier.

**Delete league**

`deleteLeague(state, id)`:

1. Delete every club whose current `competitionId` is this league, using the club cascade below. A club with a pending move out is still a current member and is deleted; a pending inbound club is not yet a member and survives.
2. Cancel pending moves into the league: clear `nextCompetitionId` on clubs pointing at it. Those clubs stay in their current leagues.
3. Remove the competition record.
4. Remove it from every season's `competitionClubs`, `standings` and `continentalStages`, and delete every fixture/match belonging to that competition.
5. Remove `promotionHistory` records on surviving clubs that name this competition.
6. Recompute free-agent lists.

A warning names the **current** membership count that will be deleted and the competitions that will be canceled for the current season. Current membership means every club whose current `competitionId` is this league, which can exceed the current season's `competitionClubs` length when clubs were added for next season. Pending inbound clubs are not counted. The warning must match the cascade and also states that those clubs' players and staff become free agents. There is no undo.

### 7.6 Club operations

**Create club**

```ts
createClub(state, { name, logo, competitionId, strength })
```

- Validate the target is an existing `type: 'league'` competition with a 1/2/3 tier, and that the strength is allowed by that tier.
- Generate `club:custom:<slug>-<n>`; increment `n` until unused, using the same slug rule with a `club` fallback.
- Defaults for fields the editor does not ask for:
  - `shortName = name`
  - `countryId = league.countryId`
  - `city = country.name`
  - `stadium = "<name> Stadium"`
  - `capacity = 15_000`, `founded = current season year`
  - `colors = { primary: '#1F7A4D', secondary: '#FFFFFF' }`
  - `reputation` and budgets from the strength band:
    - strong: reputation 85, transfer 80M, wage 200M
    - average: reputation 65, transfer 20M, wage 50M
    - weak: reputation 45, transfer 3M, wage 8M
  - `tier = league.tier`, `promotionHistory = []`
- Generate a senior squad with `generateSquad`, a U19 squad with `generateYouthSquad`, and staff with `generateClubStaff`, reusing the generators from `src/sim/generation`. Countries come from `state.countries`; name pools come from the seed loader used by `createNewGame`. Pass the existing player/staff ID sets so generated IDs cannot collide, and the existing player list so generated names stay unique. Use deterministic RNG keys based on `state.seed`, the new club ID and the current season year.
- Add the generated people to `state.players` / `state.staff`.
- Do **not** add the club to current-season `competitionClubs`, standings or fixtures. It plays from next season.
- New clubs are not given pre-career history.

**Update club**

```ts
updateClub(state, id, { name?, logo?, strength?, competitionId? })
```

- Name/logo apply immediately.
- If `competitionId` differs from the current league, store it in `nextCompetitionId`; do not change `competitionId` or `tier` now.
- A pending mover must be legal in both tiers immediately. If the target tier does not allow its current strength, the modal selects the strongest strength allowed by both tiers and applies that downgrade now (with a note). A move never upgrades a club.
- If the user explicitly chooses a different strength, it must be legal in both the current and target tiers; `legalStrengthsForMove` defines the options.
- If the target equals the current league, clear `nextCompetitionId`.
- A moved club keeps its `countryId`; cup entry and other country-based rules follow the club, not the league. Moving across countries is allowed and does not change nationality.
- Explicit strength choices re-band reputation (see 7.3). Automatic downgrades never upgrade.

**Delete club**

`deleteClub(state, id)` delegates to `deleteClubs(state, new Set([id]))`.

`deleteClubs(state, clubIds)`:

1. For every season:
   - Remove the IDs from every `competitionClubs` array.
   - Remove their standings rows.
   - Remove fixtures where either side is in `clubIds`; delete the linked matches.
   - Recompute the standings of every affected **league** competition from the remaining completed regular-season fixtures (play-off fixtures are not table matches). This prevents opponents keeping phantom wins/goals from removed matches and keeps promotion/relegation honest. Player season stats are not rolled back; recorded appearances/goals stay as they happened.
   - For the **current** season, if a non-league competition (`cup`, `domestic_cup`, `super_cup`, `continental`, `continental_super_cup`, `youth`) had a deleted club and still has scheduled fixtures, cancel that competition for the season: remove all its fixtures/matches/standings/`competitionClubs` entry and its `continentalStages` entry. A finished competition keeps its remaining completed history.
   - For past seasons, only remove the affected fixtures/rows; do not wipe other history.
2. Every player and staff member whose `clubId` is deleted becomes `clubId = null`; remove their `clubHistory` entries for deleted clubs.
3. Transfers and player transfer histories keep their records but replace deleted `fromClubId`/`toClubId` with `null`.
4. Remove the club records.
5. Recompute each affected league's **current-season** `teamCount` from the remaining `competitionClubs` membership, so the save still validates. Do not change `nextTeamCount`; the player's chosen target stays.
6. Recompute free-agent lists with `collectFreeAgents`.

The warning states: players and staff become free agents, current-season fixtures and standings involving the clubs are removed, affected current-season cups/continental competitions are canceled, and history for the deleted clubs is removed. There is no undo.

### 7.7 Season readiness and rollover

**Readiness** — `getWorldReadiness(state)` returns structured issues (`severity: 'warning' | 'error'`, message, optional `competitionId` / `clubId`). `assertWorldReadyForNextSeason(state)` throws one error joining every `error` issue, so the editor and rollover cannot drift. It computes each league's projected membership (`nextCompetitionId ?? competitionId`) and reports:

- a league with 0 projected clubs is a **warning** (dormant), not an error;
- membership does not equal `nextTeamCount`, when that target is set;
- a positive target is not an integer from 3 to 24;
- a league with no target but positive membership is not an integer from 3 to 24;
- a league with a 0 target still has members;
- a club's projected league is missing or is not a league;
- an explicit club strength is not allowed by its current tier or its pending target tier;
- two leagues in the same country claim the same tier.

Zero clubs is allowed and means dormant. A valid playing league has **3–24 clubs, odd or even**. A 3-club league needs 6 rounds; a 24-club league needs 46 rounds, which fits 34 weekend slots plus 12 midweek slots. A league whose current season fell to 1 or 2 clubs after a deletion is not itself a readiness error while its target is valid; the editor shows the current size and the target separately.

The editor displays the same checks as warnings/errors before the player reaches rollover. Rollover calls the check **before any mutation**, so a bad world cannot be half-advanced. The readiness check remains valid across the promotion sequence because promotion/relegation preserves both league sizes, and pending moves are applied after it.

**Rollover changes** in `src/sim/season/offseason.ts`:

1. `assertWorldReadyForNextSeason(state)`.
2. Existing player lifecycle, contracts, retirements, squad filling, youth intake and staff steps.
3. `applyPromotionRelegation` using only active pairs. Clubs with a pending move are excluded from promotion, relegation and promotion play-offs: a club that is leaving must not occupy a promotion/relegation slot. Seeded pairs move three eligible clubs each way; automatic pairs move `max(1, min(3, topEligibleCount - 2, lowerEligibleCount - 2))` each way. If a seeded pair's play-off final is missing or unfinished, that pair is skipped for this transition (see 7.8).
4. `applyPendingClubMoves(state)`: set `competitionId = nextCompetitionId`, `tier = target.tier`, clear the pending field. Strengths were already validated legal for the target.
5. Rebuild league rosters:
   - `target = nextTeamCount ?? projected membership`; assert membership equals it.
   - Set `teamCount = target` and clear `nextTeamCount`.
   - Dormant leagues (`target = 0`) get `competitionClubs[id] = []`, no standings and no fixtures.
   - Playing leagues get standings and fixtures as today.
6. Continental cups, domestic cups, super cups and youth are initialized with the new guards below.

`buildDomesticCompetitionClubs` becomes the single place that validates 0 or 3–24, and writes `teamCount`. It must ignore dormant leagues but still record their empty entry.

**Scheduling** — `generateRoundRobin` and `buildDomesticSlots` support every size from 3 to 24:

- Odd club counts get a bye each round. The bye is a dummy slot, never a club; a round with a bye has one fewer fixture. A 3-club league plays 6 rounds; a 19-club league plays 38; a 23-club league and a 24-club league both play 46.
- Always build the 34 weekend slots.
- If `roundCount <= 34`, use the first `roundCount` weekend slots and no midweek slots. This handles a seeded league resized down to 18 teams.
- If `roundCount > 34`, take `midweekCount = roundCount - 34`. Use configured midweek weeks first, then fill any shortfall with weeks 1–34 that do not already have a midweek slot; a week may hold both a midweek and a weekend round. Trim configured weeks when there are more than needed.
- Sort the chosen weekend/midweek slots by week, with midweek before weekend in the same week, then take exactly `roundCount`.
- A 20-club league gets 38 rounds (34 + 4); a 24-club league gets 46 (34 + 12); a 20-club seeded league with four configured midweeks still gets its current 38.
- All fixture weeks stay within 1–34, and the old "N slots for M rounds" throw is removed for supported sizes.

### 7.8 Promotion, relegation and knockout guards

Promotion is **dynamic by country**, not a fixed list of five pairs. At the end of a season, build the active pairs from the leagues that actually played that season.

**Pair discovery** — `getActivePromotionPairs(state, season)`:

- Group domestic leagues by `countryId`; at most one league per tier. If duplicated tiers exist, skip that tier rather than guessing.
- Consider adjacent tiers only: 1↔2 and 2↔3.
- A pair is active only when both competitions exist, both have a roster in `season.competitionClubs`, and both rosters match their competition's `teamCount`. A dormant league, a league created this season, a deleted league or an unplayed league produces no pair.
- Exclude clubs with `nextCompetitionId` from every eligible table. A club that is leaving must not occupy a promotion, relegation or play-off slot.
- If either eligible list is empty, the pair is inactive.
- A pair is a **seeded play-off pair** only when both competitions are seeded (no `createdSeasonId`), it is tier 1↔2, the eligible top list has at least 3 clubs, and the eligible lower list has at least 6. Seeded pairs keep 3-up/3-down and the lower-division play-offs.
- Every other active pair is **automatic**: it has no play-offs and moves `slots = max(1, min(3, topEligibleCount - 2, lowerEligibleCount - 2))` clubs each way. A seeded pair whose lower division has fewer than six eligible clubs falls back to automatic slots. So does any pair involving a custom league.
- A missing, deleted or re-tiered league simply produces no pair for that country/tier; nothing throws.

`simulatePromotionPlayoffs` and `applyPromotionRelegation` both use this list. The global `DOMESTIC_PAIRS` constant is deleted.

**Seeded play-off pair:**

- The bottom 3 eligible clubs in the top table are relegated.
- The top 2 eligible clubs in the lower table are promoted automatically.
- The lower-division play-off bracket uses eligible positions 3–6 (the next four eligible clubs). Its winner is the third promoted club.
- If a pending mover would occupy any of those places, the next eligible club fills it. If the play-off winner is a pending mover (for example, a move was set after the final), the highest-ranked eligible non-promoted club is promoted instead.
- If the play-off final is missing or unfinished, the whole pair is skipped for this transition; `requireCompletePlayoffs` is removed. No error is thrown.
- If a seeded pair has no play-off winner and no eligible replacement, skip the pair.

**Automatic pair:**

- The top `slots` eligible clubs in the lower table are promoted.
- The bottom `slots` eligible clubs in the top table are relegated.
- No play-off fixture is created or simulated. A custom league never has a play-off bracket.

**Applying movements:**

- The promoted club takes the target league's tier (2 or 1); the relegated club takes the target league's tier (2 or 3). No hard-coded `tier = 1/2`.
- Promotion never upgrades strength. Relegation and tier changes call `downgradeStrengthForTier` so a tier-2 club is never Strong and a tier-3 club is never Strong or Average.
- Reputation and budget changes keep the existing promotion/relegation behaviour.
- A pair never moves the same club twice; duplicate clubs or duplicate pairs are impossible because each country/tier is unique.

**Continental and knockout guards:**

- **Continental:** `initializeContinentalCompetitions` skips a confederation competition when the confederation does not have `clubCount * 3` existing clubs, or when the selector returns an invalid/duplicate set. It must not throw because a league was deleted. The selection pool excludes clubs currently in a custom league (`createdSeasonId` set / `competition:custom:` id); after promotion or a move into a seeded league they become eligible normally.
- **Super cups:** after selecting participants, require both club IDs to exist and differ; otherwise skip that super cup for the season. Fix the existing fallback that can point at a deleted seeded club.
- **Cups/youth:** existing `clubs.length < 8` and youth `length < youthClubCount` skips stay; a smaller world simply has fewer competitions. When a domestic cup is enrolled, set its `teamCount` to the enrolled club count so the competition header matches the actual bracket.
- **Cup entry:** custom clubs in a country enter that country's existing domestic cup from their first playing season. No custom cup is generated.

### 7.9 Storage and state updates

**Storage** — remove the seed-logo overwrite from `validateCareer` in `src/lib/storage.ts`. This is what makes uploaded and edited logos survive a reload. The validation, display-name normalization, backup recovery and world summaries stay unchanged.

**Store** — add to `src/store/careerStore.ts`:

```ts
applyWorldEdit(edit: (draft: GameState) => void): Promise<boolean>
```

- Requires a loaded career and `currentWorldId`; otherwise sets the store error.
- Refuses to run while `status` is `simulating` or `loading`. The worker may be advancing the same career; an edit during a simulation could be overwritten by the worker result. The editor disables its actions in those states, and the store guard is the backstop.
- Clones the career with `structuredClone`, applies the edit, sets `updatedAt`, and runs `assertReferentialIntegrity`.
- Saves via `saveWorld(currentWorldId, currentWorldName, next)`.
- Syncs the worker with `toWorkerState(next)`.
- Commits the new state to the store and returns `true`.
- On any error, keeps the previous state, sets `error`, and returns `false`.
- The editor closes a modal only after `true`. The modal disables its submit button while the promise is pending, so a double-click cannot save two divergent drafts.

This reuses the existing save/sync path rather than inventing a second persistence mechanism. It also keeps IndexedDB atomic: a failed save never leaves a half-edited state in memory.

### 7.10 Logo upload

New helper `src/features/editor/logoUpload.ts`:

- Accept PNG, JPEG, WebP and SVG.
- Reject files over 2 MB and other MIME types with an inline form error.
- Read via `FileReader` / object URL, draw the image with a centre-cover crop onto a 128×128 canvas, and return `canvas.toDataURL('image/png')` (a data URL).
- Catch decode/canvas security errors and show the same inline error.
- 128×128 PNG keeps each logo small enough for IndexedDB and export files.
- `LogoField` shows a 64×64 preview, a "Choose image" file input styled as a button, and a "Remove logo" action. Every preview has alt text. The file input remains keyboard-accessible.

### 7.11 Editor UI

`src/features/editor/EditorPage.tsx`:

- `PageHeader` title "World Editor", world name and "Back to welcome" action.
- A banner explaining immediate changes versus next-season changes.
- `Tabs` with **Leagues** and **Clubs**.
- Shared search input filters by name and country.
- **Leagues table:** logo, name, country, tier badge, current club count, next-season target (when set), actions Edit / Delete.
- **Clubs table:** logo, name, country, current league, strength badge, actions Edit / Delete. Paginate 20 rows at a time with the existing `Pagination`.
- Empty states for no results and for a world with no leagues/clubs.
- A readiness panel driven by `getWorldReadiness`, listing dormant leagues (warnings) and rollover errors, with links to the affected league rows and club names in messages.
- Buttons "Add league" and "Add club" open modals. All mutating actions are disabled while the store is `loading` or `simulating`; a short note explains that the world is busy.
- A short note in the league form says custom leagues join the country's pyramid; seeded pairs keep promotion play-offs, custom pairs use automatic promotion/relegation.

**League modal** (add/edit):

- Name, logo, country, tier, team count.
- On add, country changes refresh the suggested first free tier. Tier remains editable but occupied tiers are disabled; if all three tiers are occupied, the form says the country has no free division and cannot add a league.
- Team count on add is the chosen size for the league's first season: 0 (dormant, add clubs later) or 3–24 (odd or even). It is stored as `nextTeamCount`; the current season is untouched.
- On edit, team count is the target for next season and is shown next to the current size ("now 20 → next 18"). The player must then add, move or delete clubs to match before rollover; readiness shows the gap.
- On edit, country is read-only; tier can be changed to a free tier. Lowering it warns that club strengths will be reduced; raising it changes nothing about strengths. Changing tier can change the country's active promotion pairs.
- Inline validation for name/country/tier/team count and for the strength downgrade.

**Club modal** (add/edit):

- Name, logo, league, strength.
- League options are grouped by country and show the tier.
- Strength options are filtered by the selected league's tier. When the selected league differs from the club's current league, options use `legalStrengthsForMove`, because the club must stay legal in both tiers until the move. Choosing a league refreshes the list; if the current strength is not allowed, the strongest allowed strength is selected with a short note.
- On edit, the league field is labelled "League (takes effect next season)" when changed.
- A pending move shows "Currently: <league>. Moves to: <league> next season."

**Delete modal:**

- Names the entity and the exact consequences.
- Destructive button labelled "Delete club" / "Delete league".
- For a league, the club count comes from the **current** membership (clubs whose `competitionId` is the league), not the projected next-season membership. This is the same set the cascade deletes.
- Cancellation is the default focus.

Filters, forms and warnings use the existing UI primitives and app tokens; no new design system.

### 7.12 Existing pages that must reflect the model

- `src/features/clubs/ClubPage.tsx`: replace the reputation card detail with a Strength card (badge/label) plus the league tier; keep reputation visible. Show the pending move when `nextCompetitionId` is set.
- `src/features/clubs/ClubsPage.tsx`: add a Strength column/badge.
- `src/features/competitions/competitionFilters.ts`: add a `third` category.
- `src/features/competitions/CompetitionsPage.tsx`: add a Third divisions group and filter option. Dormant leagues show "No clubs yet", plus the next-season target when one is set.
- `src/features/competitions/CompetitionPage.tsx`: derive promotion/relegation hints from the country's adjacent tiers, not from the hard-coded pairs. Tier 2 shows promotion to tier 1 when that league exists and relegation to tier 3 when that league exists; tier 3 shows promotion to tier 2 only; tier 1 shows relegation to tier 2 only. An active seeded pair shows the play-off bracket and the 3-up/3-down text. An automatic pair shows "Top N promoted / bottom N relegated" with the adaptive slot count and no bracket. A league with no adjacent partner says it has no automatic promotion/relegation. Continental-place hints appear only for seeded tier-1 leagues; custom leagues show none.
- `src/features/competitions/PlayoffBracket.tsx`: continue to render only the seeded pair's completed fixtures; no bracket for custom pairs.
- `src/features/welcome/WelcomePage.tsx`: the World Editor button described in 7.1.

### 7.13 Schema and referential integrity

`src/domain/schema.ts`:

- `competitionTierSchema = 1 | 2 | 3`.
- `competitionSchema.teamCount` minimum 0, to allow a dormant or temporarily short league. Cup competition sizes are unchanged.
- `nextTeamCount` optional integer, either 0 or 3–24; `createdSeasonId` optional ID; club `strength` and `nextCompetitionId` optional.
- `assertReferentialIntegrity` changes:
  - league size checks compare **only the current season's** `competitionClubs` entry to `competition.teamCount`. Past seasons are historical and may have any size. The current season may temporarily have 0, 1 or 2 clubs after a deletion; readiness, not the loader, decides whether rollover is possible;
  - cup, super cup, continental and youth entries are **not** compared to `teamCount`. Cup enrollment is per-country and past-season cup sizes may differ from the current value; the old check would reject a world after the first custom club joins a country;
  - at most one league exists per country and tier;
  - a club with an explicit `strength` must have a strength allowed by its `tier`;
  - `nextCompetitionId`, when present, exists and is a `type: 'league'`;
  - a club with an explicit `strength` must also have a strength allowed by its pending target's tier;
  - a league is only required in a season's `competitionClubs` from its `createdSeasonId` onward (seeded leagues have no `createdSeasonId` and are required in every season); `createdSeasonId`, when present, names an existing season;
- All existing remaining checks stay: map keys, fixture/match IDs, a club appearing in at most one domestic league, cup/continental single entry, and current-season references.
- Strength legality is enforced only when `strength` is present. Seeded clubs have no `strength`, so an old save with a reputation-derived Strong club in tier 2 still loads; the editor shows the derived label without forcing a rewrite.

No schema version bump is needed: old saves simply lack the optional fields, and the Zod object schemas tolerate missing optional values. New saves carry them.

## 8. Data-flow examples

**Add a third division and its clubs**

1. Editor calls `createLeague` with country, tier 3 and 18 teams. League exists with `teamCount = 0`, `nextTeamCount = 18`, `createdSeasonId = current`.
2. Editor calls `createClub` for each club. Squads/staff are generated and stored. The clubs have no current-season fixtures.
3. Readiness shows the league's projected club count against the target (18 / 18).
4. At rollover, `teamCount` becomes 18, `nextTeamCount` is cleared, standings/fixtures are created, and the league appears in the new season.

**Add a Portuguese second division**

1. Portugal already has a tier-1 league, so `suggestLeagueTier` returns 2. The player creates "Portugal Second Division" with 18 teams and adds 18 clubs.
2. The league has `teamCount = 0`, `nextTeamCount = 18`, no current-season fixtures, and its clubs enter the Portuguese cup next season.
3. During its first season, the custom tier-2 league plays 34 rounds.
4. At the following rollover, the Portugal 1↔2 pair is active. Because it involves a custom league, it uses automatic slots, not play-offs: three clubs are promoted and three relegated. The promoted clubs are now in a seeded league and become continental-eligible.

**Move a club**

1. `updateClub` sets `nextCompetitionId`.
2. Current season fixtures/standings are untouched; the club page shows the pending move.
3. At rollover, promotions/relegations run first (excluding the mover), then the pending move is applied, so the user's move wins.
4. The club's `tier` becomes the target league's tier and its strength is legal for that tier. The move never upgrades its strength.

**Delete a seeded club mid-season**

1. Confirmation names the club, its players/staff becoming free agents, and affected current-season competitions.
2. The club and its current-season fixtures/standings rows are removed; affected league tables are recomputed from the remaining completed fixtures.
3. Affected unfinished cups/continental competitions are canceled for this season.
4. The league's `teamCount` drops to 19, which is a valid playing size. If the league had a `nextTeamCount` target, readiness reports the mismatch; otherwise the next season is scheduled with a bye.
5. The save validates and reloads; no engine call throws.

## 9. Error handling and user-facing copy

- Invalid form fields stay in the modal with inline messages.
- Store/save failures keep the old state and show the existing error banner.
- Rollover readiness failure lists every broken league in one message, e.g.  
  "Next season needs attention: England Third Division has 19 clubs (target 20); Sunday League has 1 club (needs 3–24, or 0 to stay dormant); Portugal already has a tier-2 league; Averages FC is too strong for tier 2."
- Team-count validation says "Choose 0 (dormant) or 3–24 clubs." There is no odd/even message.
- Tier validation says "This country already has a league in that division."
- Delete confirmation shows the exact number of clubs and the warning that history is permanent.
- Logo errors: "Choose a PNG, JPEG, WebP or SVG under 2 MB."

## 10. Tests

**Domain / engine**

- `src/sim/editor.test.ts` (new):
  - auto tier suggestion (none → 1, 1 → 2, 1+2 → 3, all occupied → null);
  - create league ID, empty current-season entry, `createdSeasonId`, chosen `nextTeamCount`;
  - create league accepts 3, 19, 24; rejects 1, 2, 25 and an occupied country/tier;
  - create club defaults, generated senior/U19/staff, ID collisions avoided;
  - strength/tier constraints (tier 2 rejects strong, tier 3 rejects strong/average);
  - update name/logo immediately; move stores `nextCompetitionId`; illegal combined current/target strength is rejected; tier edit to an occupied tier is rejected;
  - delete club: free agents, history cleanup, fixture/standings removal, standings recompute, cup cancellation;
  - delete league: cascades current members, leaves pending inbound clubs, cancels pending moves, removes pair;
  - pending moves applied at rollover; movers excluded from promotion;
  - readiness errors for target/count mismatch, 1 club, 25 clubs, illegal explicit strength, duplicate tier; dormant 0 allowed; 19 clubs allowed.
- `src/sim/schedule/roundRobin.test.ts`: 3 clubs produce 6 rounds with a bye, 19 produce 38, 24 produce 46; no bye appears as a club ID.
- `src/sim/schedule/domestic.test.ts`: 3-club league builds 6 rounds; 19-club builds 38; 20-club custom league builds 38 rounds within weeks 1–34; 24-club builds 46; an 18-club resize uses 34 weekend slots and no midweek.
- `src/sim/season/offseason.test.ts`: custom league schedules the next season; dormant league is skipped; a bad size or target mismatch throws before mutating; `nextTeamCount` is applied and cleared; 19-team league schedules with byes.
- `src/sim/season/promotion.test.ts`: seeded pairs keep 3-up/3-down and play-offs; a custom Portuguese tier 2 is promoted/relegated with tier 1 automatically; a tier 2↔3 custom pair works; adaptive slots for 3–24; a seeded pair with fewer than 6 lower clubs falls back to automatic slots; deleted or re-tiered pair is skipped; pending movers are excluded and replaced by the next eligible club; a missing play-off final skips the pair; relegation downgrades strong to average and average to weak; promotion never upgrades; no throw.
- `src/sim/schedule/continental.test.ts`: insufficient confederation clubs skips instead of throwing; custom-league clubs are excluded from the pool.
- `src/sim/schedule/supercup.test.ts`: deleted fallback participant skips.
- `src/domain/schema.test.ts`: tier 3, teamCount 0, missing optional strength, invalid pending move/strength, duplicate country/tier, historical season size mismatch accepted, cup size mismatch accepted, 19-team current league accepted.
- `src/lib/storage.test.ts`: an edited logo/name survives save and reload (seed overwrite removed).
- `src/sim/editor` operations should also be exercised against a full `createNewGame` world at least once to catch interactions with seeded data.

**Store / UI**

- `src/store/careerStore.test.ts`: `applyWorldEdit` saves, syncs and commits; a failed edit leaves the old state; an edit during `simulating`/`loading` is refused.
- `src/features/welcome/WelcomePage.test.tsx`: Editor button is disabled with no world, enabled with one, loads then navigates.
- `src/features/editor/EditorPage.test.tsx`: tabs, search, add/edit league including 3–24 team count and occupied-tier validation, add/edit club, filtered strength options, delete warning uses current membership, readiness panel, actions disabled while simulating.
- `src/features/competitions/competitionFilters.test.ts`: third category.
- `src/features/competitions/CompetitionPage.test.tsx`: no promotion hints for an unpaired league; tier 3 promotes to tier 2 when present; custom tier 1 has no continental hints; custom pair shows automatic slots and no bracket; seeded pair keeps the play-off bracket.
- `src/features/clubs/ClubPage.test.tsx`: strength and pending move shown.
- No existing golden simulation test should change: untouched seeded clubs keep their current squads and match behaviour.

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Deleting a club destroys match history and current-season results | Explicit confirmation lists consequences; no undo. This is the requested behaviour. |
| Deleting a league breaks cups/continental/promotion | Cancel affected current-season knockouts; skip incomplete continental/super cups; active-pair filtering. |
| A league below 3 or above 24 blocks rollover | Readiness panel shows it immediately; the player adds, moves or deletes clubs. 19 clubs is valid and uses byes. |
| Team-count target and membership drift apart | Readiness compares projected membership to `nextTeamCount` and names the gap; the league modal shows "now → next". |
| Historical validation loosened lets a broken past season load | Past seasons are immutable display/history data; all live simulation decisions use the current season. This is what makes resizing and mid-season deletion possible without rewriting history. |
| An edit races an in-flight simulation | Store refuses edits while `loading`/`simulating`; editor actions are disabled in those states. |
| Removing seed-logo refresh means future asset updates do not reach old saves | Accepted so user edits persist; seed logo refresh never belonged in load validation. |
| Uploaded data URLs bloat saves | 128×128 PNG cap plus 2 MB input limit; typical logos are tens of KB. |
| Re-tiering a built-in league changes or disables promotion | UI warns; the dynamic pair helper reacts immediately, and restoring tiers changes it back. |
| Custom pairs have no play-offs | The editor and competition page label them automatic; seeded pairs keep their play-offs. |
| One league per country and tier limits the pyramid to three divisions | The add-league form explains when a country has no free tier; no fourth division is invented. |
| A 24-club league squeezes 46 rounds into 34 weeks | The scheduler uses 12 midweek rounds; the league table and fixture list show the compact calendar. |
| Strength edit feels cosmetic for existing squads | UI states that current squads are unchanged; reputation re-banding affects future generation/transfers. |
| Custom clubs join the country's existing cup but custom leagues have no custom cup | Documented in the editor add-league note; no unrequested cup generation. |

## 12. Implementation order (for the planner)

1. Domain types, helpers, schema and integrity checks.
2. Editor operations (`create/update/delete`, readiness, pending moves) with unit tests.
3. Scheduling, rollover, promotion and continental/super-cup guards with tests.
4. Storage logo fix and store `applyWorldEdit` with tests.
5. Editor page, modals, logo upload and welcome entry with tests.
6. Existing clubs/competitions/welcome surfaces and tests.
7. Full-suite pass, then a manual smoke test: add a league + clubs, edit a seeded logo, delete a club mid-season, advance to next season.

## 13. Calls made in this document (check these while reading)

1. The editor is entered only from Welcome; the route lives inside the app layout, but the sidebar is unchanged.
2. It edits the active/ongoing world. To edit another world, load it first.
3. Club strength re-bands reputation but does not add a match modifier or regenerate existing squads. This avoids rebalancing every seeded match.
4. Lowering a league tier automatically downgrades the clubs that become too strong, instead of blocking the edit, with a warning. It never upgrades a club.
5. Custom leagues join their country's adjacent-tier pyramid. Seeded tier-1/2 pairs keep 3-up/3-down with play-offs; pairs involving a custom league use adaptive automatic slots and no play-offs.
6. A league with zero clubs is dormant; 3–24 clubs, odd or even, is required to play. A league below 3 or above 24 blocks rollover with a clear error, while 19 clubs is valid and uses byes.
7. Deleting clubs removes their history permanently, as requested; current-season affected knockouts are canceled, not silently broken.
8. New club city/stadium/capacity/colours/budgets use the defaults in 7.6.
9. `teamCount` is the current season's size; `nextTeamCount` is the chosen next-season size. Validation compares current-season league rosters only.
10. Strength rules are enforced only when `strength` is explicit, so untouched old saves always load; derived strength stays display-only.
11. Pending movers are excluded from promotion/relegation/play-offs, and an incomplete play-off final skips its pair instead of throwing.
12. Clubs in custom leagues are not continental-eligible until they move to a seeded league.
13. A country has at most one league per tier. New leagues default to the first free tier; if tiers 1–3 are occupied, no further league can be added there.
14. Odd sizes use a bye. 3 clubs play 6 rounds; 24 clubs play 46, with 12 midweek rounds inside the 34-week season.
