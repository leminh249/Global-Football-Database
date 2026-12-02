import { downgradeStrengthForTier } from '../../domain/clubs';
import { PROMOTION_RELEGATION_COUNT } from '../../domain/constants';
import { currentSeason } from '../../domain/selectors';
import type {
  ClubId,
  Competition,
  CompetitionId,
  CompetitionTier,
  CountryId,
  Fixture,
  GameState,
  Season,
  Standing,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import { createRng, type Rng } from '../rng';
import { getWeekDate } from '../schedule/calendar';
import { buildClubRosterBuckets, simulateFixture } from './advance';
import { applyMatchResult } from './apply';
import { sortStandings } from './standings';

const AUTOMATIC_PROMOTION_COUNT = 2;
const ADJACENT_TIER_PAIRS: ReadonlyArray<readonly [CompetitionTier, CompetitionTier]> = [
  [1, 2],
  [2, 3],
];

export interface ActivePromotionPair {
  countryId: CountryId;
  topCompetitionId: CompetitionId;
  lowerCompetitionId: CompetitionId;
  topTier: CompetitionTier;
  lowerTier: CompetitionTier;
  kind: 'seeded-playoff' | 'automatic';
  slots: number;
}

interface Movement {
  clubId: ClubId;
  fromCompetitionId: CompetitionId;
  toCompetitionId: CompetitionId;
  targetTier: CompetitionTier;
  type: 'promoted' | 'relegated';
  reputationDelta: number;
  budgetFactor: number;
}

export function getFinalStandings(season: Season, competitionId: CompetitionId): Standing[] {
  return sortStandings(season.standings[competitionId] ?? []);
}

function getEligibleStandings(
  state: GameState,
  season: Season,
  competitionId: CompetitionId,
): Standing[] {
  return getFinalStandings(season, competitionId).filter((row) => {
    const club = state.clubs[row.clubId];
    return Boolean(club && !club.nextCompetitionId);
  });
}

export function getActivePromotionPairs(
  state: GameState,
  season: Season,
): ActivePromotionPair[] {
  const byCountry = new Map<CountryId, Map<CompetitionTier, Competition[]>>();

  for (const competition of Object.values(state.competitions)) {
    if (competition.type !== 'league' || !competition.countryId || !competition.tier) continue;
    let byTier = byCountry.get(competition.countryId);
    if (!byTier) {
      byTier = new Map();
      byCountry.set(competition.countryId, byTier);
    }
    const list = byTier.get(competition.tier);
    if (list) list.push(competition);
    else byTier.set(competition.tier, [competition]);
  }

  const pairs: ActivePromotionPair[] = [];
  for (const countryId of [...byCountry.keys()].sort()) {
    const byTier = byCountry.get(countryId)!;
    for (const [topTier, lowerTier] of ADJACENT_TIER_PAIRS) {
      const topList = byTier.get(topTier) ?? [];
      const lowerList = byTier.get(lowerTier) ?? [];
      if (topList.length !== 1 || lowerList.length !== 1) continue;

      const topComp = topList[0];
      const lowerComp = lowerList[0];
      const topRoster = season.competitionClubs[topComp.id];
      const lowerRoster = season.competitionClubs[lowerComp.id];
      if (!topRoster || !lowerRoster) continue;
      if (topComp.teamCount <= 0 || lowerComp.teamCount <= 0) continue;
      if (topRoster.length !== topComp.teamCount || lowerRoster.length !== lowerComp.teamCount) {
        continue;
      }

      const topEligible = getEligibleStandings(state, season, topComp.id);
      const lowerEligible = getEligibleStandings(state, season, lowerComp.id);
      if (topEligible.length === 0 || lowerEligible.length === 0) continue;

      const isSeededPlayoff =
        !topComp.createdSeasonId
        && !lowerComp.createdSeasonId
        && topTier === 1
        && lowerTier === 2
        && topEligible.length >= PROMOTION_RELEGATION_COUNT
        && lowerEligible.length >= 6;

      const slots = isSeededPlayoff
        ? PROMOTION_RELEGATION_COUNT
        : Math.max(
            1,
            Math.min(
              PROMOTION_RELEGATION_COUNT,
              topEligible.length - 2,
              lowerEligible.length - 2,
            ),
          );

      pairs.push({
        countryId,
        topCompetitionId: topComp.id,
        lowerCompetitionId: lowerComp.id,
        topTier,
        lowerTier,
        kind: isSeededPlayoff ? 'seeded-playoff' : 'automatic',
        slots,
      });
    }
  }

  return pairs;
}

function createPlayoffFixture(
  season: Season,
  competitionId: CompetitionId,
  round: number,
  week: number,
  slot: 'weekend' | 'midweek',
  homeClubId: ClubId,
  awayClubId: ClubId,
): Fixture {
  return {
    id: `fixture:${season.id}:${competitionId}:promotion-playoff:${round}`,
    seasonId: season.id,
    competitionId,
    week,
    round,
    date: getWeekDate(season.year, week, slot),
    homeClubId,
    awayClubId,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: 'playoff',
    leg: null,
  };
}

function buildPlayoffFixtureIndex(season: Season): Map<string, Fixture> {
  const index = new Map<string, Fixture>();
  for (let i = 0; i < season.fixtures.length; i += 1) {
    const fixture = season.fixtures[i];
    if (fixture.stage !== 'playoff') continue;
    const key = `${fixture.competitionId}:${fixture.round}`;
    if (!index.has(key)) index.set(key, fixture);
  }
  return index;
}

function playoffFixture(
  season: Season,
  competitionId: CompetitionId,
  round: number,
  index?: Map<string, Fixture>,
): Fixture | undefined {
  if (index) return index.get(`${competitionId}:${round}`);
  return season.fixtures.find((fixture) => (
    fixture.competitionId === competitionId
    && fixture.stage === 'playoff'
    && fixture.round === round
  ));
}

export function generatePromotionSemifinals(
  state: GameState,
  competitionId: CompetitionId,
  playoffIndex?: Map<string, Fixture>,
): Fixture[] {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);
  const competition = state.competitions[competitionId];
  if (!competition) throw new Error(`Unknown competition ${competitionId}`);
  if (competition.tier !== 2) throw new Error(`${competitionId} is not a tier-2 competition`);

  const table = getEligibleStandings(state, season, competitionId);
  if (table.length < 6) {
    throw new Error(`${competitionId} needs at least 6 eligible clubs for promotion play-offs`);
  }

  const pairings = [
    { round: 1, homeClubId: table[2].clubId, awayClubId: table[5].clubId },
    { round: 2, homeClubId: table[3].clubId, awayClubId: table[4].clubId },
  ];

  return pairings.map(({ round, homeClubId, awayClubId }) => {
    const existing = playoffFixture(season, competitionId, round, playoffIndex);
    if (existing) return existing;
    const fixture = createPlayoffFixture(
      season,
      competitionId,
      round,
      35,
      'midweek',
      homeClubId,
      awayClubId,
    );
    season.fixtures.push(fixture);
    playoffIndex?.set(`${competitionId}:${round}`, fixture);
    return fixture;
  });
}

function tablePosition(table: Standing[], clubId: ClubId): number {
  const index = table.findIndex((row) => row.clubId === clubId);
  return index >= 0 ? index : Number.MAX_SAFE_INTEGER;
}

export function generatePromotionFinal(
  state: GameState,
  competitionId: CompetitionId,
  playoffIndex?: Map<string, Fixture>,
): Fixture | null {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);

  const existing = playoffFixture(season, competitionId, 3, playoffIndex);
  if (existing) return existing;

  const firstSemi = playoffFixture(season, competitionId, 1, playoffIndex);
  const secondSemi = playoffFixture(season, competitionId, 2, playoffIndex);
  if (!firstSemi?.matchId || !secondSemi?.matchId) return null;

  const firstMatch = season.matches[firstSemi.matchId];
  const secondMatch = season.matches[secondSemi.matchId];
  if (!firstMatch || !secondMatch) return null;

  const firstWinner = getMatchWinner(firstMatch);
  const secondWinner = getMatchWinner(secondMatch);
  if (!firstWinner || !secondWinner) return null;

  const table = getFinalStandings(season, competitionId);
  const homeClubId = tablePosition(table, firstWinner) <= tablePosition(table, secondWinner)
    ? firstWinner
    : secondWinner;
  const awayClubId = homeClubId === firstWinner ? secondWinner : firstWinner;

  const fixture = createPlayoffFixture(
    season,
    competitionId,
    3,
    36,
    'weekend',
    homeClubId,
    awayClubId,
  );
  season.fixtures.push(fixture);
  playoffIndex?.set(`${competitionId}:3`, fixture);
  return fixture;
}

export function simulatePromotionPlayoffs(state: GameState, rng: Rng): void {
  const season = currentSeason(state);
  const pairs = getActivePromotionPairs(state, season);
  const randomKey = rng.next();
  const seededPairs = pairs.filter((pair) => pair.kind === 'seeded-playoff');
  if (seededPairs.length === 0) return;

  const playoffIndex = buildPlayoffFixtureIndex(season);
  const buckets = buildClubRosterBuckets(state);
  for (const pair of seededPairs) {
    const secondId = pair.lowerCompetitionId;
    for (const semi of generatePromotionSemifinals(state, secondId, playoffIndex)) {
      if (semi.status !== 'scheduled') continue;
      const result = simulateFixture(
        state,
        semi,
        createRng(`${state.seed}:promotion:${randomKey}:${semi.id}`),
        buckets,
      );
      applyMatchResult(state, semi, result);
    }
  }

  for (const pair of seededPairs) {
    const secondId = pair.lowerCompetitionId;
    const final = generatePromotionFinal(state, secondId, playoffIndex);
    if (final && final.status === 'scheduled') {
      const result = simulateFixture(
        state,
        final,
        createRng(`${state.seed}:promotion:${randomKey}:${final.id}`),
        buckets,
      );
      applyMatchResult(state, final, result);
    }
  }
}

export function getPromotionPlayoffWinner(
  state: GameState,
  competitionId: CompetitionId,
): ClubId | null {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);
  const final = playoffFixture(season, competitionId, 3);
  if (!final?.matchId) return null;
  const match = season.matches[final.matchId];
  return match ? getMatchWinner(match) : null;
}

function resolveSeededPromotedClubs(
  season: Season,
  lowerCompetitionId: CompetitionId,
  lowerEligible: Standing[],
  playoffIndex?: Map<string, Fixture>,
): ClubId[] | null {
  const final = playoffFixture(season, lowerCompetitionId, 3, playoffIndex);
  if (!final || final.status !== 'completed' || !final.matchId || !season.matches[final.matchId]) {
    return null;
  }

  const rawWinner = getMatchWinner(season.matches[final.matchId]);
  if (!rawWinner) return null;

  const autoPromotedIds = lowerEligible
    .slice(0, AUTOMATIC_PROMOTION_COUNT)
    .map((row) => row.clubId);

  const isWinnerEligible =
    lowerEligible.some((row) => row.clubId === rawWinner) && !autoPromotedIds.includes(rawWinner);

  const thirdPromotedId = isWinnerEligible
    ? rawWinner
    : lowerEligible.find((row) => !autoPromotedIds.includes(row.clubId))?.clubId;

  if (!thirdPromotedId) return null;
  return [...autoPromotedIds, thirdPromotedId];
}

export function applyPromotionRelegation(
  state: GameState,
  season: Season = currentSeason(state),
): void {
  const pairs = getActivePromotionPairs(state, season);
  const playoffIndex = buildPlayoffFixtureIndex(season);
  const movements: Movement[] = [];
  const movedClubs = new Set<ClubId>();

  for (const pair of pairs) {
    const topEligible = getEligibleStandings(state, season, pair.topCompetitionId);
    const lowerEligible = getEligibleStandings(state, season, pair.lowerCompetitionId);

    let promotedClubIds: ClubId[];
    let relegatedClubIds: ClubId[];

    if (pair.kind === 'seeded-playoff') {
      const resolved = resolveSeededPromotedClubs(season, pair.lowerCompetitionId, lowerEligible, playoffIndex);
      if (!resolved) continue;
      promotedClubIds = resolved;
      relegatedClubIds = topEligible
        .slice(-PROMOTION_RELEGATION_COUNT)
        .map((row) => row.clubId);
    } else {
      promotedClubIds = lowerEligible.slice(0, pair.slots).map((row) => row.clubId);
      relegatedClubIds = topEligible.slice(-pair.slots).map((row) => row.clubId);
    }

    const pairMovements: Movement[] = [
      ...promotedClubIds.map((clubId): Movement => ({
        clubId,
        fromCompetitionId: pair.lowerCompetitionId,
        toCompetitionId: pair.topCompetitionId,
        targetTier: pair.topTier,
        type: 'promoted',
        reputationDelta: 3,
        budgetFactor: 1.25,
      })),
      ...relegatedClubIds.map((clubId): Movement => ({
        clubId,
        fromCompetitionId: pair.topCompetitionId,
        toCompetitionId: pair.lowerCompetitionId,
        targetTier: pair.lowerTier,
        type: 'relegated',
        reputationDelta: -3,
        budgetFactor: 0.8,
      })),
    ];

    const pairClubs = new Set(pairMovements.map((movement) => movement.clubId));
    if (
      pairClubs.size !== pairMovements.length
      || pairMovements.some((movement) => !state.clubs[movement.clubId] || movedClubs.has(movement.clubId))
    ) {
      continue;
    }

    for (const movement of pairMovements) {
      movedClubs.add(movement.clubId);
    }
    movements.push(...pairMovements);
  }

  for (const movement of movements) {
    const club = state.clubs[movement.clubId];
    club.competitionId = movement.toCompetitionId;
    club.tier = movement.targetTier;
    club.reputation = Math.min(99, Math.max(1, club.reputation + movement.reputationDelta));
    if (movement.type === 'relegated') {
      downgradeStrengthForTier(club, movement.targetTier);
    }
    club.transferBudget = Math.max(100_000, Math.round(club.transferBudget * movement.budgetFactor));
    club.promotionHistory.push({
      seasonId: season.id,
      fromCompetitionId: movement.fromCompetitionId,
      toCompetitionId: movement.toCompetitionId,
      type: movement.type,
    });
  }
}
