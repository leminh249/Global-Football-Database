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
import {
  CONFEDERATION_PYRAMIDS,
  generateContinentalLeaguePhase,
  THIRD_TIER_CONTINENTAL_COMPETITIONS,
} from '../schedule/continental';
import { sortStandings } from './standings';

const TWO_LEGGED_WEEKS = {
  playoff: [19, 20],
  round_of_16: [22, 23],
  quarter_final: [25, 26],
  semi_final: [29, 30],
} as const;

type TwoLeggedStage = keyof typeof TWO_LEGGED_WEEKS;
type EuropeanDay = 'mon' | 'tue' | 'wed';

function europeanDay(competitionId: CompetitionId, fallback: 'tue' | 'wed'): EuropeanDay {
  return THIRD_TIER_CONTINENTAL_COMPETITIONS.has(competitionId) ? 'mon' : fallback;
}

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
  day: EuropeanDay,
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
  const day = europeanDay(competitionId, round % 2 === 1 ? 'tue' : 'wed');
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
  if (ranking.length === 16) {
    // 16-club league phase (CONCACAF / CAF): ranks 5..12 enter 4 playoff ties (5v12, 6v11, 7v10, 8v9)
    const pairings = Array.from({ length: 4 }, (_, index) => ({
      betterClubId: ranking[4 + index].clubId,
      worseClubId: ranking[11 - index].clubId,
    }));
    return addTwoLeggedRound(season, competitionId, 'playoff', pairings);
  }
  if (ranking.length !== 36 && ranking.length !== 24) {
    throw new Error(`Continental playoff round requires 36, 24, or 16 ranked clubs, got ${ranking.length}`);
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
  if (ranking.length !== 36 && ranking.length !== 24) {
    throw new Error(`Continental round of 16 requires 36 or 24 ranked clubs, got ${ranking.length}`);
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
  const ranking = getLeaguePhaseRanking(season, competitionId);
  const ranks = rankMap(season, competitionId);

  if (ranking.length === 16) {
    // 16-club tournament: top 4 from league phase vs 4 playoff winners
    const topFour = ranking.slice(0, 4).map((row) => row.clubId);
    const winners = roundWinners(season, competitionId, 'playoff', 4)
      .sort((a, b) => rankOf(ranks, b) - rankOf(ranks, a) || a.localeCompare(b));
    const pairings = topFour.map((betterClubId, index) => ({
      betterClubId,
      worseClubId: winners[index],
    }));
    return addTwoLeggedRound(season, competitionId, 'quarter_final', pairings);
  }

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
  const ranking = getLeaguePhaseRanking(season, competitionId);
  const ranks = rankMap(season, competitionId);

  if (ranking.length === 8) {
    // 8-club tournament (OFC): top 4 from league phase advance directly to semi-finals (1v4, 2v3)
    const topFour = ranking.slice(0, 4).map((row) => row.clubId);
    const pairings = Array.from({ length: 2 }, (_, index) => ({
      betterClubId: topFour[index],
      worseClubId: topFour[topFour.length - 1 - index],
    }));
    return addTwoLeggedRound(season, competitionId, 'semi_final', pairings);
  }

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
    europeanDay(competitionId, 'wed'),
    winners[0],
    winners[1],
  );
  season.fixtures.push(fixture);
  season.continentalStages[competitionId] = 'final';
  return [fixture];
}

export function getTieLoser(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
): ClubId | null {
  const winner = getTieWinner(season, competitionId, stage, round);
  if (!winner) return null;
  const fixture = season.fixtures.find((f) => (
    f.competitionId === competitionId
    && f.stage === stage
    && f.round === round
  ));
  if (!fixture) return null;
  return fixture.homeClubId === winner ? fixture.awayClubId : fixture.homeClubId;
}

function resolvePreliminaryTies(
  season: Season,
  competitionId: CompetitionId,
  tieCount: number,
): { winners: ClubId[]; losers: ClubId[] } | null {
  const winners: ClubId[] = [];
  const losers: ClubId[] = [];
  for (let round = 1; round <= tieCount; round += 1) {
    const winner = getTieWinner(season, competitionId, 'preliminary', round);
    const loser = getTieLoser(season, competitionId, 'preliminary', round);
    if (!winner || !loser) return null;
    winners.push(winner);
    losers.push(loser);
  }
  return { winners, losers };
}

function advanceQualificationToLeaguePhase(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  for (const config of CONFEDERATION_PYRAMIDS) {
    if (
      season.continentalStages[config.c1] !== 'preliminary'
      || season.continentalStages[config.c2] !== 'preliminary'
      || season.continentalStages[config.c3] !== 'preliminary'
    ) {
      continue;
    }

    const c1Result = resolvePreliminaryTies(season, config.c1, config.qualifyingTies.c1);
    if (!c1Result) continue;

    const c2Result = resolvePreliminaryTies(season, config.c2, config.qualifyingTies.c2);
    if (!c2Result) continue;

    const hasC3Prelim = season.fixtures.some(
      (f) => f.competitionId === config.c3 && f.stage === 'preliminary',
    );
    const c3Result = hasC3Prelim
      ? resolvePreliminaryTies(season, config.c3, config.qualifyingTies.c3)
      : { winners: [], losers: [] };
    if (!c3Result) continue;

    const c1QualSet = new Set<ClubId>([...c1Result.winners, ...c1Result.losers]);
    const c2QualSet = new Set<ClubId>([...c2Result.winners, ...c2Result.losers]);
    const c3QualSet = new Set<ClubId>([...c3Result.winners, ...c3Result.losers]);

    const c1Direct = (season.competitionClubs[config.c1] ?? []).filter((id) => !c1QualSet.has(id));
    const c2Direct = (season.competitionClubs[config.c2] ?? []).filter((id) => !c2QualSet.has(id));
    const c3Direct = (season.competitionClubs[config.c3] ?? []).filter((id) => !c3QualSet.has(id));

    // C1 losers drop to C2, C2 losers drop to C3, and C3 losers are eliminated.
    const finalC1 = [...c1Direct, ...c1Result.winners];
    const finalC2 = [...c2Direct, ...c1Result.losers, ...c2Result.winners];
    const finalC3 = [...c3Direct, ...c2Result.losers, ...c3Result.winners];

    if (
      finalC1.length !== config.clubCount
      || finalC2.length !== config.clubCount
      || finalC3.length !== config.clubCount
      || new Set([...finalC1, ...finalC2, ...finalC3]).size !== config.clubCount * 3
    ) {
      continue;
    }

    for (const [competitionId, clubIds] of [
      [config.c1, finalC1],
      [config.c2, finalC2],
      [config.c3, finalC3],
    ] as const) {
      if (!state.competitions[competitionId]) continue;
      season.competitionClubs[competitionId] = [...clubIds];
      const { fixtures, standings } = generateContinentalLeaguePhase({
        competitionId,
        clubIds: [...clubIds],
        clubs: state.clubs,
        seasonId: season.id,
        seasonYear: season.year,
        rng,
      });
      season.fixtures.push(...fixtures);
      season.standings[competitionId] = standings;
      season.continentalStages[competitionId] = 'league_phase';
    }
  }
}

export function advanceContinentalStages(
  state: GameState,
  rng: Rng = createRng(`${state.seed}:continental`),
): void {
  const season = currentSeason(state);
  if (season.currentWeek === 2) {
    advanceQualificationToLeaguePhase(state, season, rng);
    return;
  }

  for (const [competitionId, stage] of Object.entries(season.continentalStages)) {
    const comp = state.competitions[competitionId];
    if (comp && comp.type !== 'continental') continue;
    if (!stage || stage === 'complete' || stage === 'preliminary') continue;
    const ranking = season.standings[competitionId];
    if (!ranking || ranking.length === 0) continue;

    const clubCount = ranking.length;
    if (season.currentWeek === 17 && stage === 'league_phase') {
      if (clubCount === 8) {
        generateSemiFinals(state, competitionId, rng);
      } else {
        generatePlayoffRound(state, competitionId, rng);
      }
    } else if (season.currentWeek === 20 && stage === 'playoff') {
      if (clubCount === 16) {
        generateQuarterFinals(state, competitionId, rng);
      } else {
        generateRoundOf16(state, competitionId, rng);
      }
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
