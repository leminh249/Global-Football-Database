# World Editor: Leagues & Clubs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a `/editor` World Editor reachable from the Welcome screen to create, edit, move, and delete leagues and clubs, with tier/strength rules, 3–24 (odd/even) league sizing, dynamic country promotion pyramids, and safe mid-season/off-season simulation.

**Architecture:**
1. Extend domain types (`CompetitionTier = 1 | 2 | 3`, `ClubStrength`, `nextTeamCount`, `createdSeasonId`, `nextCompetitionId`), add `src/domain/clubs.ts` helpers, and update Zod + referential integrity checks in `src/domain/schema.ts` without bumping schema version.
2. Implement pure draft-mutating world editor operations and `getWorldReadiness` / `assertWorldReadyForNextSeason` in `src/sim/editor.ts`, then adapt scheduling (`roundRobin`, `domestic`, `continental`, `supercup`, `cup`), `promotion.ts`, and `offseason.ts` to handle dormant leagues, 3–24 sizes, pending moves, and dynamic country pyramids.
3. Remove seed-logo overwrites in `src/lib/storage.ts`, add `applyWorldEdit` to `src/store/careerStore.ts`, build the `/editor` UI + logo upload + Welcome entry, and update existing `clubs` and `competitions` views.

**Tech Stack:** React 19, TypeScript, React Router v7, Zustand, Zod v4, IndexedDB (`idb`), Vitest, Testing Library, Tailwind CSS.

**Spec:** [docs/superpowers/specs/2026-11-12-world-editor-leagues-clubs-design.md](file:///d:/global-football-database/docs/superpowers/specs/2026-11-12-world-editor-leagues-clubs-design.md)

## Global Constraints
- `CompetitionTier` is `1 | 2 | 3`; `ClubStrength` is `'strong' | 'average' | 'weak'`.
- Playing leagues have `3–24` clubs (odd or even, odd uses a bye); `0` clubs is dormant.
- At most one `type: 'league'` competition per `(countryId, tier)`.
- Tier 1 allows `strong | average | weak`; Tier 2 allows `average | weak`; Tier 3 allows `weak` only. Enforced only when `club.strength` is explicitly set (untouched seeded clubs derive strength from reputation for display only).
- Editor is entered from Welcome (`/` -> `/editor` inside `AppLayout`); no sidebar item.
- Exact user-facing copy from spec:
  - Team-count error: `"Choose 0 (dormant) or 3–24 clubs."`
  - Tier error: `"This country already has a league in that division."`
  - Logo error: `"Choose a PNG, JPEG, WebP or SVG under 2 MB."`
  - Strength note: `"Strength affects reputation and newly generated players. Existing squads are unchanged."`
- Preserve all existing golden simulation tests (untouched seeded clubs keep current squads and match behaviour).

## Review Focus
1. Mid-season deletion of a seeded club in a cup/continental competition: must recompute remaining league standings from completed regular-season fixtures, cancel unfinished non-league competitions containing the club, update `teamCount` to remaining `competitionClubs` length, and still pass `assertReferentialIntegrity` and reload cleanly.
2. Pending club move across tiers (e.g., tier 1 Strong club moved to tier 2): must immediately downgrade `strength` to `'average'` (strongest legal in both tiers) and never upgrade a Weak club when moving up or raising league tier.
3. Odd-sized league (e.g., 3 or 19 clubs) and 24-club league: `generateRoundRobin` must emit byes that never appear as a `clubId` in fixtures, and `buildDomesticSlots` must fit 46 rounds within weeks 1–34 using 12 midweek slots.
4. Custom league promotion pyramid: custom Portuguese tier-2 league plays season 1 without continental eligibility, then exchanges clubs automatically (no play-offs) with tier 1 at rollover; pending movers are excluded from promotion/relegation slots.
5. Edited/uploaded logo persistence: saving and reloading a world must preserve custom/edited logos on seeded clubs and competitions instead of overwriting them with seed assets.

---

### Task 1: Domain Types, Club Strength Helpers, and Schema Validation

**Files:**
- Modify: `src/domain/types.ts`
- Create: `src/domain/clubs.ts`
- Create: `src/domain/clubs.test.ts`
- Modify: `src/domain/schema.ts`
- Modify: `src/domain/schema.test.ts`

**Interfaces:**
- `src/domain/types.ts`:
  - `CompetitionTier = 1 | 2 | 3`
  - `ClubStrength = 'strong' | 'average' | 'weak'`
  - `Competition`: add `nextTeamCount?: number`, `createdSeasonId?: SeasonId`
  - `Club`: add `strength?: ClubStrength`, `nextCompetitionId?: CompetitionId`
- `src/domain/clubs.ts`:
  - `getClubStrength(club: Pick<Club, 'strength' | 'reputation'>): ClubStrength`
  - `allowedStrengths(tier: CompetitionTier): readonly ClubStrength[]`
  - `strengthReputationRange(strength: ClubStrength): readonly [number, number]`
  - `defaultReputationForStrength(strength: ClubStrength): number`
  - `applyStrengthChoice(club: Club, strength: ClubStrength): void`
  - `downgradeStrengthForTier(club: Club, tier: CompetitionTier): boolean`
  - `legalStrengthsForMove(currentTier: CompetitionTier, targetTier: CompetitionTier): readonly ClubStrength[]`
  - `getProjectedCompetitionId(club: Pick<Club, 'competitionId' | 'nextCompetitionId'>): CompetitionId`

- [ ] **Step 1: Write failing tests in `src/domain/clubs.test.ts` and `src/domain/schema.test.ts`**
  - `clubs.test.ts`: test `getClubStrength` (explicit vs reputation thresholds 80/55), `allowedStrengths` for tiers 1/2/3, `applyStrengthChoice` clamping reputation into `80..99`, `55..79`, `0..54`, `downgradeStrengthForTier` (downgrades strong→average for tier 2, average→weak for tier 3, never upgrades weak), `legalStrengthsForMove` intersection.
  - `schema.test.ts`: test tier 3, `teamCount: 0`, optional `strength`/`nextTeamCount`/`createdSeasonId`/`nextCompetitionId`, reject duplicate `(countryId, tier)` leagues, reject illegal explicit `strength` for current or pending target tier, accept historical season size mismatch, accept cup size mismatch, accept 19-team current league.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/domain/clubs.test.ts src/domain/schema.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implement `src/domain/types.ts`, `src/domain/clubs.ts`, and `src/domain/schema.ts`**
  - Update `CompetitionTier`, `ClubStrength`, `Competition`, `Club` in `types.ts`.
  - Implement strength & projection helpers in `clubs.ts`.
  - Update `competitionTierSchema`, `clubStrengthSchema`, `competitionSchema`, `clubSchema`, and `assertReferentialIntegrity` in `schema.ts` per spec section 7.13.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/domain/clubs.test.ts src/domain/schema.test.ts`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/domain/types.ts src/domain/clubs.ts src/domain/clubs.test.ts src/domain/schema.ts src/domain/schema.test.ts && git commit -m "feat(domain): add tier 3, club strength helpers, and editor schema rules"`

---

### Task 2: World Editor Operations & Readiness Checks

**Files:**
- Create: `src/sim/editor.ts`
- Create: `src/sim/editor.test.ts`

**Interfaces:**
- `ReadinessIssue`: `{ severity: 'warning' | 'error'; message: string; competitionId?: CompetitionId; clubId?: ClubId }`
- `suggestLeagueTier(state: GameState, countryId: CountryId): CompetitionTier | null`
- `createLeague(state: GameState, input: { name: string; logo: string | null; countryId: CountryId; tier: CompetitionTier; teamCount: number }): Competition`
- `updateLeague(state: GameState, id: CompetitionId, patch: { name?: string; logo?: string | null; tier?: CompetitionTier; teamCount?: number }): Competition`
- `deleteLeague(state: GameState, id: CompetitionId): void`
- `createClub(state: GameState, input: { name: string; logo: string | null; competitionId: CompetitionId; strength: ClubStrength }): Club`
- `updateClub(state: GameState, id: ClubId, patch: { name?: string; logo?: string | null; strength?: ClubStrength; competitionId?: CompetitionId }): Club`
- `deleteClub(state: GameState, id: ClubId): void`
- `deleteClubs(state: GameState, clubIds: ReadonlySet<ClubId>): void`
- `getWorldReadiness(state: GameState): ReadinessIssue[]`
- `assertWorldReadyForNextSeason(state: GameState): void`

- [ ] **Step 1: Write failing tests in `src/sim/editor.test.ts`**
  - Cover all cases in spec section 10 (`editor.test.ts`), including:
    - `suggestLeagueTier` (none→1, 1→2, 1+2→3, all→null)
    - `createLeague` ID generation (`competition:custom:<slug>-<n>`), empty `competitionClubs`, `createdSeasonId`, `nextTeamCount`, accepts 0/3/19/24, rejects 1/2/25 and occupied `(countryId, tier)`
    - `createClub` defaults (budgets/reputation per strength, stadium, founded, colors), generates senior + U19 + staff without ID/name collisions, does not add to current season fixtures/standings
    - `updateLeague` immediate name/logo, `nextTeamCount` edit, tier change rejects occupied tier and downgrades current + inbound clubs
    - `updateClub` immediate name/logo, move sets `nextCompetitionId`, illegal strength rejected, downgrade applied on move to lower tier
    - `deleteClubs` / `deleteClub`: free agents, `clubHistory` cleanup, transfer `fromClubId`/`toClubId` nulling, league fixture/match removal + regular-season standings recomputation, unfinished non-league competition cancellation, `teamCount` recompute without touching `nextTeamCount`, `collectFreeAgents`
    - `deleteLeague`: cascades current members, cancels pending inbound moves, removes competition/fixtures/standings/continentalStages/`promotionHistory`
    - `getWorldReadiness` & `assertWorldReadyForNextSeason`: dormant 0 warning, 19 clubs valid, mismatch/1-club/25-club/illegal-strength/duplicate-tier errors
    - Integration smoke test on a full `createNewGame` world
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/sim/editor.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implement `src/sim/editor.ts`**
  - Reuse `generateSquad`, `generateYouthSquad`, `generateClubStaff` from `src/sim/generation`, `loadNamePools` from `src/data/seedData` (or pass pools), `collectFreeAgents`, `createRng`, `normalizeText`, `sortStandings`.
  - Ensure `deleteClubs` recomputes affected league standings from remaining completed regular-season (`stage === null`) fixtures only.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/sim/editor.test.ts`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/sim/editor.ts src/sim/editor.test.ts && git commit -m "feat(sim): implement world editor operations and readiness checks"`

---

### Task 3: Scheduling for 3–24 Clubs (Odd & Even) and Knockout/Continental Guards

**Files:**
- Modify: `src/sim/schedule/roundRobin.ts` & `src/sim/schedule/roundRobin.test.ts`
- Modify: `src/sim/schedule/domestic.ts` & `src/sim/schedule/domestic.test.ts`
- Modify: `src/sim/schedule/continental.ts` & `src/sim/schedule/continental.test.ts`
- Modify: `src/sim/schedule/supercup.ts` & `src/sim/schedule/supercup.test.ts`
- Modify: `src/sim/schedule/cup.ts` (update `teamCount` to enrolled club count)

**Interfaces:**
- `generateRoundRobin(clubIds: ClubId[], rng: Rng): Round[]`: supports `clubIds.length >= 2` (odd uses dummy bye slot omitted from pairs).
- `buildDomesticSlots(competitionId: CompetitionId, seasonYear: number, roundCount: number): Slot[]`: supports any `roundCount` up to 46 within 34 weeks (34 weekend + up to 12 midweek).

- [ ] **Step 1: Write failing tests in `roundRobin.test.ts`, `domestic.test.ts`, `continental.test.ts`, `supercup.test.ts`**
  - `roundRobin.test.ts`: 3 clubs → 6 rounds (1 fixture/round), 19 clubs → 38 rounds (9 fixtures/round), 24 clubs → 46 rounds (12 fixtures/round), no bye ID in any pair.
  - `domestic.test.ts`: 3→6 rounds, 19→38 rounds, 20 custom→38 rounds in weeks 1–34, 24→46 rounds in weeks 1–34, 18-club resize→34 weekend slots and 0 midweeks.
  - `continental.test.ts`: insufficient confederation clubs skips without throwing; clubs in custom leagues (`createdSeasonId` set / `competition:custom:`) excluded from continental selection pool.
  - `supercup.test.ts`: deleted fallback participant skips super cup instead of throwing or selecting non-existent club.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/sim/schedule/roundRobin.test.ts src/sim/schedule/domestic.test.ts src/sim/schedule/continental.test.ts src/sim/schedule/supercup.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implement scheduling and knockout guards**
  - Update `roundRobin.ts`, `domestic.ts`, `continental.ts`, `supercup.ts`, `cup.ts`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/sim/schedule/roundRobin.test.ts src/sim/schedule/domestic.test.ts src/sim/schedule/continental.test.ts src/sim/schedule/supercup.test.ts`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/sim/schedule/ && git commit -m "feat(schedule): support 3-24 odd/even leagues and add continental/supercup guards"`

---

### Task 4: Dynamic Promotion/Relegation Pyramid & Season Rollover

**Files:**
- Modify: `src/sim/season/promotion.ts` & `src/sim/season/promotion.test.ts`
- Modify: `src/sim/season/offseason.ts` & `src/sim/season/offseason.test.ts`

**Interfaces:**
- `src/sim/season/promotion.ts`:
  - Remove `DOMESTIC_PAIRS` and `requireCompletePlayoffs`.
  - Export `ActivePromotionPair`: `{ countryId: CountryId; topCompetitionId: CompetitionId; lowerCompetitionId: CompetitionId; topTier: CompetitionTier; lowerTier: CompetitionTier; kind: 'seeded-playoff' | 'automatic'; slots: number }`
  - `getActivePromotionPairs(state: GameState, season: Season): ActivePromotionPair[]`
  - `simulatePromotionPlayoffs(state: GameState, rng: Rng): void`
  - `applyPromotionRelegation(state: GameState, season: Season): void`
- `src/sim/season/offseason.ts`:
  - `applyPendingClubMoves(state: GameState): void`
  - Call `assertWorldReadyForNextSeason(state)` before any mutation in `startNextSeason`.
  - Update `buildDomesticCompetitionClubs` to handle dormant (`0`) and `3–24` targets, updating `teamCount` and clearing `nextTeamCount`.

- [ ] **Step 1: Write failing tests in `promotion.test.ts` and `offseason.test.ts`**
  - `promotion.test.ts`: seeded pairs keep 3-up/3-down + play-offs; custom Portuguese tier 2 exchanges automatically with tier 1; tier 2↔3 custom pair works; adaptive slot count `max(1, min(3, topEligible - 2, lowerEligible - 2))`; seeded pair with <6 lower eligible clubs falls back to automatic; deleted/re-tiered pair skipped; pending movers (`nextCompetitionId`) excluded and replaced; missing play-off final skips pair; relegation calls `downgradeStrengthForTier`, promotion never upgrades.
  - `offseason.test.ts`: custom league schedules next season; dormant league (`nextTeamCount: 0` or `0` clubs) stays dormant with empty `competitionClubs` and no fixtures; bad size/target mismatch throws before mutating state; `nextTeamCount` applied and cleared; 19-team league schedules with byes; pending moves applied after promotion.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/sim/season/promotion.test.ts src/sim/season/offseason.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implement `promotion.ts` and `offseason.ts`**
  - Implement dynamic `getActivePromotionPairs`, exclusion of `nextCompetitionId` movers, adaptive automatic slots, `downgradeStrengthForTier` on relegation, `applyPendingClubMoves`, and `assertWorldReadyForNextSeason` in `startNextSeason`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/sim/season/promotion.test.ts src/sim/season/offseason.test.ts`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/sim/season/ && git commit -m "feat(season): dynamic promotion pyramid, pending moves, and rollover readiness"`

---

### Task 5: Storage Logo Persistence & Store `applyWorldEdit`

**Files:**
- Modify: `src/lib/storage.ts` & `src/lib/storage.test.ts`
- Modify: `src/store/careerStore.ts` & `src/store/careerStore.test.ts`

**Interfaces:**
- `CareerStore.applyWorldEdit(edit: (draft: GameState) => void): Promise<boolean>`

- [ ] **Step 1: Write failing tests in `storage.test.ts` and `careerStore.test.ts`**
  - `storage.test.ts`: edited club/competition logo and name survive save and reload (not overwritten by seed logos).
  - `careerStore.test.ts`: `applyWorldEdit` clones, mutates, validates, saves, syncs worker, and commits; failed edit keeps old state, sets `error`, returns `false`; refuses during `simulating` or `loading`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/lib/storage.test.ts src/store/careerStore.test.ts`
  - Expected: FAIL
- [ ] **Step 3: Implement `storage.ts` and `careerStore.ts` changes**
  - Remove seed-logo overwrite in `validateCareer` in `src/lib/storage.ts`.
  - Add `applyWorldEdit` to `src/store/careerStore.ts` per spec section 7.9.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/lib/storage.test.ts src/store/careerStore.test.ts`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/lib/storage.ts src/lib/storage.test.ts src/store/careerStore.ts src/store/careerStore.test.ts && git commit -m "feat(store): preserve custom logos in storage and add applyWorldEdit"`

---

### Task 6: Editor UI, Logo Upload, Router, and Welcome Entry

**Files:**
- Create: `src/features/editor/logoUpload.ts`
- Create: `src/features/editor/LogoField.tsx`
- Create: `src/features/editor/LeagueModal.tsx`
- Create: `src/features/editor/ClubModal.tsx`
- Create: `src/features/editor/DeleteModal.tsx`
- Create: `src/features/editor/EditorPage.tsx`
- Create: `src/features/editor/EditorPage.test.tsx`
- Modify: `src/app/router.tsx`
- Modify: `src/features/welcome/WelcomePage.tsx`
- Modify: `src/features/welcome/WelcomePage.test.tsx`

**Interfaces:**
- `processLogoFile(file: File): Promise<string>` in `logoUpload.ts` (PNG/JPEG/WebP/SVG, <= 2 MB, 128×128 centre-cover PNG data URL, throws `"Choose a PNG, JPEG, WebP or SVG under 2 MB."`).
- Route `/editor` inside `AppLayout` in `src/app/router.tsx` (no Sidebar item).
- Welcome screen button **World Editor** between Continue and Load Game.

- [ ] **Step 1: Write failing tests in `WelcomePage.test.tsx` and `EditorPage.test.tsx`**
  - `WelcomePage.test.tsx`: World Editor button disabled when no world, enabled with ongoing world name, loads ongoing world if needed then navigates to `/editor`.
  - `EditorPage.test.tsx`: renders Leagues and Clubs tabs, search filters by name/country, add/edit league (auto-suggests free tier, disables occupied tiers, validates 0 or 3–24, shows `now -> next` on edit, warns on tier downgrade), add/edit club (grouped leagues, filtered strength options, `legalStrengthsForMove` on pending move, shows pending move note), delete modal shows current membership count and permanent-history warning, readiness panel lists dormant warnings & errors, actions disabled while `loading`/`simulating`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/features/welcome/WelcomePage.test.tsx src/features/editor/EditorPage.test.tsx`
  - Expected: FAIL
- [ ] **Step 3: Implement `logoUpload.ts`, `LogoField.tsx`, modals, `EditorPage.tsx`, `router.tsx`, `WelcomePage.tsx`**
  - Reuse `PageHeader`, `Tabs`, `Input`, `Select`, `Combobox`, `Button`, `DataTable`, `Pagination`, `Badge`, `Modal`, `EmptyState` from `src/components/ui` and `src/components/domain`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/features/welcome/WelcomePage.test.tsx src/features/editor/EditorPage.test.tsx`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/features/editor/ src/features/welcome/ src/app/router.tsx && git commit -m "feat(editor): add World Editor page, modals, logo upload, and Welcome entry"`

---

### Task 7: Existing Clubs & Competitions UI Updates

**Files:**
- Modify: `src/features/clubs/ClubPage.tsx` & `src/features/clubs/ClubPage.test.tsx`
- Modify: `src/features/clubs/ClubsPage.tsx`
- Modify: `src/features/competitions/competitionFilters.ts` & `src/features/competitions/competitionFilters.test.ts`
- Modify: `src/features/competitions/CompetitionsPage.tsx` & `src/features/competitions/CompetitionsPage.test.tsx`
- Modify: `src/features/competitions/CompetitionPage.tsx` & `src/features/competitions/CompetitionPage.test.tsx`
- Modify: `src/features/competitions/PlayoffBracket.tsx`

- [ ] **Step 1: Write failing tests in `ClubPage.test.tsx`, `competitionFilters.test.ts`, `CompetitionsPage.test.tsx`, `CompetitionPage.test.tsx`**
  - `ClubPage.test.tsx`: displays Strength badge/label + league tier + reputation, and shows `"Current league -> Next season league"` when `nextCompetitionId` is set.
  - `competitionFilters.test.ts` & `CompetitionsPage.test.tsx`: `third` category filter and Third divisions group; dormant leagues show `"No clubs yet"` and next-season target when set.
  - `CompetitionPage.test.tsx`: derives promotion/relegation hints from country adjacent tiers; no hints for unpaired league; tier 3 promotes to tier 2 when present; custom tier 1 has no continental hints; custom pair shows automatic `"Top N promoted / bottom N relegated"` with no bracket; seeded pair keeps play-off bracket.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/features/clubs/ClubPage.test.tsx src/features/competitions/`
  - Expected: FAIL
- [ ] **Step 3: Implement updates across `clubs/` and `competitions/`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/features/clubs/ClubPage.test.tsx src/features/competitions/`
  - Expected: PASS
- [ ] **Step 5: Commit**
  - `git add src/features/clubs/ src/features/competitions/ && git commit -m "feat(ui): surface club strength, pending moves, tier 3, and dynamic pyramid hints"`

---

### Task 8: Full Verification & Smoke Check

- [ ] **Step 1: Run full test suite, typecheck, lint, and production build**
  - Run: `npm test && npm run typecheck && npm run lint && npm run build`
  - Expected: all tests pass, 0 TypeScript errors, 0 lint errors, Vite build succeeds.
