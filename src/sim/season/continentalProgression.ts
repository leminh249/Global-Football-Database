import { currentSeason } from '../../domain/selectors';
import type {
  ClubId,
  CompetitionId,
  Fixture,
  FixtureStage,
  GameState,
  Season,
  Standing,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import { createRng, type Rng } from '../rng';
import { getEuropeanDate } from '../schedule/calendar';
import { UEFA_COMPETITIONS } from '../schedule/continental';
import { sortStandings } from './standings';

const PLAYOFF_CLUBS = 36;
const TWO_LEGGED_WEEKS = {
  playoff: [19, 20],
  round_of_16: [22, 23],
  quarter_final: [25, 26],
  semi_final: [29, 30],
} as const;

type TwoLeggedStage = keyof typeof TWO_LEGGED_WEEKS;

export function getLeaguePhaseRanking(
  season: Season,
  competitionId: CompetitionId,
): Standing[] {
  return sortStandings(season.standings[competitionId] ?? []);
}

function makeTieFixture(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
  leg: 1 | 2 | null,
  week: number,
  day: 'tue' | 'wed',
  homeClubId: ClubId,
  awayClubId: ClubId,
): Fixture {
  return {
    id: `fixture:${season.id}:${competitionId}:${stage}:${round}:${leg}:${homeClubId}:${awayClubId}`,
    seasonId: season.id,
    competitionId,
    week,
    round,
    date: getEuropeanDate(season.year, week, day),
    homeClubId,
    awayClubId,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage,
    leg,
  };
}

function generateTwoLeggedTie(
  season: Season,
  competitionId: CompetitionId,
  stage: TwoLeggedStage,
  round: number,
  betterClubId: ClubId,
  worseClubId: ClubId,
): Fixture[] {
  const [firstWeek, secondWeek] = TWO_LEGGED_WEEKS[stage];
  const day = round % 2 === 1 ? 'tue' : 'wed';
  return [
    makeTieFixture(season, competitionId, stage, round, 1, firstWeek, day, worseClubId, betterClubId),
    makeTieFixture(season, competitionId, stage, round, 2, secondWeek, day, betterClubId, worseClubId),
  ];
}

function addTwoLeggedRound(
  season: Season,
  competitionId: CompetitionId,
  stage: TwoLeggedStage,
  pairings: Array<{ betterClubId: ClubId; worseClubId: ClubId }>,
): Fixture[] {
  const fixtures = pairings.flatMap((pairing, index) => generateTwoLeggedTie(
    season,
    competitionId,
    stage,
    index + 1,
    pairing.betterClubId,
    pairing.worseClubId,
  ));
  season.fixtures.push(...fixtures);
  season.continentalStages[competitionId] = stage;
  return fixtures;
}

function matchFor(season: Season, fixture: Fixture) {
  return fixture.matchId ? season.matches[fixture.matchId] ?? null : null;
}

// The aggregate is always expressed for the two clubs in the order they
// finish the tie: first leg is played before the second leg, so the first-leg
// home club is the second-leg away club.
export function getTieWinner(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
): ClubId | null {
  const fixtures = season.fixtures.filter((fixture) => (
    fixture.competitionId === competitionId
    && fixture.stage === stage
    && fixture.round === round
  ));
  const single = fixtures.find((fixture) => fixture.leg === null);
  if (single) {
    const match = matchFor(season, single);
    return match ? getMatchWinner(match) : null;
  }
  const first = fixtures.find((fixture) => fixture.leg === 1);
  const second = fixtures.find((fixture) => fixture.leg === 2);
  if (!first || !second) return null;
  const firstMatch = matchFor(season, first);
  const secondMatch = matchFor(season, second);
  if (!firstMatch || !secondMatch) return null;

  const firstLegHomeAggregate = firstMatch.homeScore + secondMatch.awayScore;
  const firstLegAwayAggregate = firstMatch.awayScore + secondMatch.homeScore;
  if (firstLegHomeAggregate === firstLegAwayAggregate) return getMatchWinner(secondMatch);
  return firstLegHomeAggregate > firstLegAwayAggregate ? firstMatch.homeClubId : firstMatch.awayClubId;
}

function roundWinners(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  count: number,
): ClubId[] {
  return Array.from({ length: count }, (_, index) => {
    const round = index + 1;
    const winner = getTieWinner(season, competitionId, stage, round);
    if (!winner) throw new Error(`Missing ${stage} winner for round ${round} in ${competitionId}`);
    return winner;
  });
}

function rankMap(season: Season, competitionId: CompetitionId): Map<ClubId, number> {
  return new Map(getLeaguePhaseRanking(season, competitionId).map((row, index) => [row.clubId, index]));
}

function rankOf(ranks: Map<ClubId, number>, clubId: ClubId): number {
  return ranks.get(clubId) ?? Number.MAX_SAFE_INTEGER;
}

export function generatePlayoffRound(
  state: GameState,
  competitionId: CompetitionId,
  _rng: Rng,
): Fixture[] {
  const season = currentSeason(state);
  const ranking = getLeaguePhaseRanking(season, competitionId);
  if (ranking.length !== PLAYOFF_CLUBS) {
    throw new Error(`UEFA league phase requires ${PLAYOFF_CLUBS} ranked clubs, got ${ranking.length}`);
  }

  const pairings = Array.from({ length: 8 }, (_, index) => ({
    betterClubId: ranking[8 + index].clubId,
    worseClubId: ranking[23 - index].clubId,
  }));
  return addTwoLeggedRound(season, competitionId, 'playoff', pairings);
}

export function generateRoundOf16(
  state: GameState,
  competitionId: CompetitionId,
  _rng: Rng,
): Fixture[] {
  const season = currentSeason(state);
  const ranking = getLeaguePhaseRanking(season, competitionId);
  if (ranking.length !== PLAYOFF_CLUBS) {
    throw new Error(`UEFA league phase requires ${PLAYOFF_CLUBS} ranked clubs, got ${ranking.length}`);
  }
  const ranks = rankMap(season, competitionId);
  const topEight = ranking.slice(0, 8).map((row) => row.clubId);
  const winners = roundWinners(season, competitionId, 'playoff', 8)
    .sort((a, b) => rankOf(ranks, b) - rankOf(ranks, a) || a.localeCompare(b));

  const pairings = topEight.map((betterClubId, index) => ({
    betterClubId,
    worseClubId: winners[index],
  }));
  return addTwoLeggedRound(season, competitionId, 'round_of_16', pairings);
}

export function generateQuarterFinals(
  state: GameState,
  competitionId: CompetitionId,
  _rng: Rng,
): Fixture[] {
  const season = currentSeason(state);
  const ranks = rankMap(season, competitionId);
  const winners = roundWinners(season, competitionId, 'round_of_16', 8)
    .sort((a, b) => rankOf(ranks, a) - rankOf(ranks, b) || a.localeCompare(b));

  const pairings = Array.from({ length: 4 }, (_, index) => ({
    betterClubId: winners[index],
    worseClubId: winners[winners.length - 1 - index],
  }));
  return addTwoLeggedRound(season, competitionId, 'quarter_final', pairings);
}

export function generateSemiFinals(
  state: GameState,
  competitionId: CompetitionId,
  _rng: Rng,
): Fixture[] {
  const season = currentSeason(state);
  const ranks = rankMap(season, competitionId);
  const winners = roundWinners(season, competitionId, 'quarter_final', 4)
    .sort((a, b) => rankOf(ranks, a) - rankOf(ranks, b) || a.localeCompare(b));

  const pairings = Array.from({ length: 2 }, (_, index) => ({
    betterClubId: winners[index],
    worseClubId: winners[winners.length - 1 - index],
  }));
  return addTwoLeggedRound(season, competitionId, 'semi_final', pairings);
}

export function generateFinal(
  state: GameState,
  competitionId: CompetitionId,
  _rng: Rng,
): Fixture[] {
  const season = currentSeason(state);
  const ranks = rankMap(season, competitionId);
  const winners = roundWinners(season, competitionId, 'semi_final', 2)
    .sort((a, b) => rankOf(ranks, a) - rankOf(ranks, b) || a.localeCompare(b));

  const fixture = makeTieFixture(
    season,
    competitionId,
    'final',
    1,
    null,
    33,
    'wed',
    winners[0],
    winners[1],
  );
  season.fixtures.push(fixture);
  season.continentalStages[competitionId] = 'final';
  return [fixture];
}

export function advanceContinentalStages(
  state: GameState,
  rng: Rng = createRng(`${state.seed}:continental`),
): void {
  const season = currentSeason(state);
  for (const competitionId of [UEFA_COMPETITIONS.ucl, UEFA_COMPETITIONS.uel] as const) {
    const stage = season.continentalStages[competitionId];
    if (!stage) continue;
    if (season.currentWeek === 17 && stage === 'league_phase') {
      generatePlayoffRound(state, competitionId, rng);
    } else if (season.currentWeek === 20 && stage === 'playoff') {
      generateRoundOf16(state, competitionId, rng);
    } else if (season.currentWeek === 23 && stage === 'round_of_16') {
      generateQuarterFinals(state, competitionId, rng);
    } else if (season.currentWeek === 26 && stage === 'quarter_final') {
      generateSemiFinals(state, competitionId, rng);
    } else if (season.currentWeek === 30 && stage === 'semi_final') {
      generateFinal(state, competitionId, rng);
    } else if (season.currentWeek === 33 && stage === 'final') {
      season.continentalStages[competitionId] = 'complete';
    }
  }
}
