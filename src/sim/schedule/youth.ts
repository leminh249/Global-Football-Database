import type {
  ClubId,
  CompetitionId,
  Fixture,
  FixtureStage,
  GameState,
  Season,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import type { Rng } from '../rng';
import { getWeekDate } from './calendar';
import { CONFEDERATION_PYRAMIDS, type ConfederationPyramidConfig } from './continental';

export const YOUTH_LEAGUE_ID: CompetitionId = 'competition:uefa-youth-league';
export const ALL_YOUTH_LEAGUES: readonly CompetitionId[] = CONFEDERATION_PYRAMIDS.map(
  (p) => p.youthLeague,
);

export const YOUTH_STAGE_WEEKS = {
  round_of_32: 4,
  round_of_16: 8,
  quarter_final: 14,
  semi_final: 20,
  final: 26,
} as const;

export function selectConfederationYouthClubs(
  config: ConfederationPyramidConfig,
  state: GameState,
  season: Season,
): ClubId[] {
  const c1ClubIds = season.competitionClubs[config.c1] ?? [];
  const count = config.youthClubCount;
  if (c1ClubIds.length >= count) {
    return [...c1ClubIds]
      .sort((a, b) => (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0) || a.localeCompare(b))
      .slice(0, count);
  }

  const countrySet = new Set(config.countries);
  return Object.values(state.clubs)
    .filter((c) => countrySet.has(c.countryId) && c.tier === 1)
    .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id))
    .slice(0, count)
    .map((c) => c.id);
}

export function selectYouthLeagueClubs(state: GameState, season: Season): ClubId[] {
  return selectConfederationYouthClubs(CONFEDERATION_PYRAMIDS[0], state, season);
}

function makeYouthFixture(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
  week: number,
  homeClubId: ClubId,
  awayClubId: ClubId,
): Fixture {
  return {
    id: `fixture:${season.id}:${competitionId}:${stage}:${round}:${homeClubId}:${awayClubId}`,
    seasonId: season.id,
    competitionId,
    week,
    round,
    date: getWeekDate(season.year, week, 'midweek'),
    homeClubId,
    awayClubId,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage,
    leg: null,
  };
}

function addYouthSingleLegRound(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  week: number,
  clubIds: ClubId[],
  rng: Rng,
): Fixture[] {
  const shuffled = rng.shuffle(clubIds);
  const fixtures: Fixture[] = [];
  for (let index = 0; index < shuffled.length; index += 2) {
    const round = index / 2 + 1;
    fixtures.push(
      makeYouthFixture(
        season,
        competitionId,
        stage,
        round,
        week,
        shuffled[index],
        shuffled[index + 1],
      ),
    );
  }
  season.fixtures.push(...fixtures);
  season.continentalStages[competitionId] = stage;
  return fixtures;
}

function stageWinners(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
): ClubId[] {
  const fixtures = season.fixtures
    .filter((fixture) => fixture.competitionId === competitionId && fixture.stage === stage)
    .sort((a, b) => a.round - b.round || a.id.localeCompare(b.id));

  return fixtures.map((fixture) => {
    const match = fixture.matchId ? season.matches[fixture.matchId] ?? null : null;
    const winner = match ? getMatchWinner(match) : null;
    if (!winner) {
      throw new Error(`Missing ${stage} winner for round ${fixture.round} in ${competitionId}`);
    }
    return winner;
  });
}

export function initializeYouthLeague(state: GameState, rng: Rng): GameState {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');

  for (const config of CONFEDERATION_PYRAMIDS) {
    const competitionId = config.youthLeague;
    if (!state.competitions[competitionId]) continue;

    const youthClubs = selectConfederationYouthClubs(config, state, season);
    if (youthClubs.length < config.youthClubCount) continue;

    season.competitionClubs[competitionId] = youthClubs;
    const initialStage: 'round_of_32' | 'round_of_16' | 'quarter_final' =
      config.youthClubCount === 32
        ? 'round_of_32'
        : config.youthClubCount === 16
          ? 'round_of_16'
          : 'quarter_final';

    addYouthSingleLegRound(
      season,
      competitionId,
      initialStage,
      YOUTH_STAGE_WEEKS[initialStage],
      youthClubs,
      rng,
    );
  }

  return state;
}

export function advanceYouthLeague(state: GameState, rng: Rng): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) return;

  for (const competitionId of ALL_YOUTH_LEAGUES) {
    const stage = season.continentalStages[competitionId];
    if (!stage || stage === 'complete') continue;

    if (season.currentWeek === YOUTH_STAGE_WEEKS.round_of_32 && stage === 'round_of_32') {
      const winners = stageWinners(season, competitionId, 'round_of_32');
      addYouthSingleLegRound(season, competitionId, 'round_of_16', YOUTH_STAGE_WEEKS.round_of_16, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.round_of_16 && stage === 'round_of_16') {
      const winners = stageWinners(season, competitionId, 'round_of_16');
      addYouthSingleLegRound(season, competitionId, 'quarter_final', YOUTH_STAGE_WEEKS.quarter_final, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.quarter_final && stage === 'quarter_final') {
      const winners = stageWinners(season, competitionId, 'quarter_final');
      addYouthSingleLegRound(season, competitionId, 'semi_final', YOUTH_STAGE_WEEKS.semi_final, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.semi_final && stage === 'semi_final') {
      const winners = stageWinners(season, competitionId, 'semi_final');
      addYouthSingleLegRound(season, competitionId, 'final', YOUTH_STAGE_WEEKS.final, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.final && stage === 'final') {
      season.continentalStages[competitionId] = 'complete';
    }
  }
}
