import { PROMOTION_RELEGATION_COUNT } from '../../domain/constants';
import type {
  ClubId,
  CompetitionId,
  Fixture,
  GameState,
  Season,
  Standing,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import { createRng, type Rng } from '../rng';
import { getWeekDate } from '../schedule/calendar';
import { simulateFixture } from './advance';
import { applyMatchResult } from './apply';
import { sortStandings } from './standings';

const AUTOMATIC_PROMOTION_COUNT = 2;

export const DOMESTIC_PAIRS: ReadonlyArray<readonly [CompetitionId, CompetitionId]> = [
  ['competition:eng-premier-league', 'competition:eng-championship'],
  ['competition:esp-la-liga', 'competition:esp-laliga-hypermotion'],
  ['competition:ita-serie-a', 'competition:ita-serie-b'],
  ['competition:ger-bundesliga', 'competition:ger-2-bundesliga'],
  ['competition:fra-ligue-1', 'competition:fra-ligue-2'],
];

interface Movement {
  clubId: ClubId;
  fromCompetitionId: CompetitionId;
  toCompetitionId: CompetitionId;
  type: 'promoted' | 'relegated';
  reputationDelta: number;
  budgetFactor: number;
}

export function getFinalStandings(season: Season, competitionId: CompetitionId): Standing[] {
  return sortStandings(season.standings[competitionId] ?? []);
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

function playoffFixture(
  season: Season,
  competitionId: CompetitionId,
  round: number,
): Fixture | undefined {
  return season.fixtures.find((fixture) => (
    fixture.competitionId === competitionId
    && fixture.stage === 'playoff'
    && fixture.round === round
  ));
}

export function generatePromotionSemifinals(
  state: GameState,
  competitionId: CompetitionId,
): Fixture[] {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);
  const competition = state.competitions[competitionId];
  if (!competition) throw new Error(`Unknown competition ${competitionId}`);
  if (competition.tier !== 2) throw new Error(`${competitionId} is not a tier-2 competition`);

  const table = getFinalStandings(season, competitionId);
  if (table.length < 6) {
    throw new Error(`${competitionId} needs at least 6 clubs for promotion play-offs`);
  }

  const pairings = [
    { round: 1, homeClubId: table[2].clubId, awayClubId: table[5].clubId },
    { round: 2, homeClubId: table[3].clubId, awayClubId: table[4].clubId },
  ];

  return pairings.map(({ round, homeClubId, awayClubId }) => {
    const existing = playoffFixture(season, competitionId, round);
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
): Fixture | null {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);

  const existing = playoffFixture(season, competitionId, 3);
  if (existing) return existing;

  const firstSemi = playoffFixture(season, competitionId, 1);
  const secondSemi = playoffFixture(season, competitionId, 2);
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
  return fixture;
}

export function simulatePromotionPlayoffs(
  state: GameState,
  rng: Rng,
  pairs: ReadonlyArray<readonly [CompetitionId, CompetitionId]> = DOMESTIC_PAIRS,
): void {
  const randomKey = rng.next();

  for (const [, secondId] of pairs) {
    if (!state.competitions[secondId]) {
      throw new Error(`Unknown competition ${secondId}`);
    }

    for (const semi of generatePromotionSemifinals(state, secondId)) {
      if (semi.status !== 'scheduled') continue;
      const result = simulateFixture(
        state,
        semi,
        createRng(`${state.seed}:promotion:${randomKey}:${semi.id}`),
      );
      applyMatchResult(state, semi, result);
    }

    const final = generatePromotionFinal(state, secondId);
    if (final && final.status === 'scheduled') {
      const result = simulateFixture(
        state,
        final,
        createRng(`${state.seed}:promotion:${randomKey}:${final.id}`),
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

export function applyPromotionRelegation(
  state: GameState,
  pairs: ReadonlyArray<readonly [CompetitionId, CompetitionId]> = DOMESTIC_PAIRS,
): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);

  const movements: Movement[] = [];
  const movedClubs = new Set<ClubId>();

  for (const [topId, secondId] of pairs) {
    const topCompetition = state.competitions[topId];
    const secondCompetition = state.competitions[secondId];
    if (!topCompetition) throw new Error(`Unknown competition ${topId}`);
    if (!secondCompetition) throw new Error(`Unknown competition ${secondId}`);
    if (topCompetition.tier !== 1) throw new Error(`${topId} is not a tier-1 competition`);
    if (secondCompetition.tier !== 2) throw new Error(`${secondId} is not a tier-2 competition`);

    const topTable = getFinalStandings(season, topId);
    const secondTable = getFinalStandings(season, secondId);
    if (topTable.length !== topCompetition.teamCount) {
      throw new Error(
        `${topId} final table has ${topTable.length} rows, expected ${topCompetition.teamCount}`,
      );
    }
    if (secondTable.length !== secondCompetition.teamCount) {
      throw new Error(
        `${secondId} final table has ${secondTable.length} rows, expected ${secondCompetition.teamCount}`,
      );
    }

    const relegated = topTable.slice(-PROMOTION_RELEGATION_COUNT);
    const automaticallyPromoted = secondTable.slice(0, AUTOMATIC_PROMOTION_COUNT);
    const playoffWinner = getPromotionPlayoffWinner(state, secondId);
    if (!playoffWinner) {
      throw new Error(`Promotion play-off winner missing for ${secondId}`);
    }
    if (!secondTable.some((row) => row.clubId === playoffWinner)) {
      throw new Error(`Promotion play-off winner ${playoffWinner} is not in ${secondId}`);
    }

    const promotedClubIds = [...automaticallyPromoted.map((row) => row.clubId), playoffWinner];
    if (new Set(promotedClubIds).size !== PROMOTION_RELEGATION_COUNT) {
      throw new Error(`${secondId} does not have three unique promoted clubs`);
    }

    const pairMovements: Movement[] = [
      ...promotedClubIds.map((clubId): Movement => ({
        clubId,
        fromCompetitionId: secondId,
        toCompetitionId: topId,
        type: 'promoted',
        reputationDelta: 3,
        budgetFactor: 1.25,
      })),
      ...relegated.map((row): Movement => ({
        clubId: row.clubId,
        fromCompetitionId: topId,
        toCompetitionId: secondId,
        type: 'relegated',
        reputationDelta: -3,
        budgetFactor: 0.8,
      })),
    ];

    const pairClubs = new Set(pairMovements.map((movement) => movement.clubId));
    if (pairClubs.size !== PROMOTION_RELEGATION_COUNT * 2) {
      throw new Error(`Promotion pair ${topId}/${secondId} does not move six distinct clubs`);
    }

    for (const movement of pairMovements) {
      if (!state.clubs[movement.clubId]) {
        throw new Error(`Unknown club ${movement.clubId}`);
      }
      if (movedClubs.has(movement.clubId)) {
        throw new Error(`Club ${movement.clubId} appears in more than one promotion pair`);
      }
      movedClubs.add(movement.clubId);
    }

    movements.push(...pairMovements);
  }

  for (const movement of movements) {
    const club = state.clubs[movement.clubId];
    club.competitionId = movement.toCompetitionId;
    club.tier = movement.type === 'promoted' ? 1 : 2;
    club.reputation = Math.min(99, Math.max(1, club.reputation + movement.reputationDelta));
    club.transferBudget = Math.max(100_000, Math.round(club.transferBudget * movement.budgetFactor));
    club.promotionHistory.push({
      seasonId: season.id,
      fromCompetitionId: movement.fromCompetitionId,
      toCompetitionId: movement.toCompetitionId,
      type: movement.type,
    });
  }
}
