import { loadClubs, loadCompetitions, loadCountries, loadNamePools } from '../../data/seedData';
import { seasonIdFor } from '../../domain/format';
import type {
  ClubId,
  Competition,
  CompetitionId,
  GameState,
  Player,
  PlayerId,
  Referee,
  Season,
  Staff,
  StaffId,
  Standing,
} from '../../domain/types';
import { createRng } from '../rng';
import { initializeContinentalCompetitions } from '../schedule/continental';
import { generateDomesticFixtures } from '../schedule/domestic';
import { seedPreCareerHistory } from './history';
import { generateSquad } from './players';
import { generateReferees } from './referees';
import { generateClubStaff } from './staff';

const INITIAL_SEASON_YEAR = 2025;
const INITIAL_SEASON_ID = seasonIdFor(INITIAL_SEASON_YEAR);
const REFEREE_COUNT = 60;
const CONTINENTAL_COMPETITION_IDS: readonly CompetitionId[] = [
  'competition:uefa-champions-league',
  'competition:uefa-europa-league',
];

export function createNewGame(seed: string): GameState {
  const countryList = loadCountries();
  const competitionList = loadCompetitions();
  const clubList = loadClubs();
  const namePools = loadNamePools();

  const countries = Object.fromEntries(countryList.map((country) => [country.id, country])) as GameState['countries'];
  const competitions = Object.fromEntries(
    competitionList.map((competition) => [competition.id, competition]),
  ) as GameState['competitions'];
  const clubs = Object.fromEntries(clubList.map((club) => [club.id, club])) as GameState['clubs'];

  const players: Record<PlayerId, Player> = {};
  const staff: Record<StaffId, Staff> = {};

  for (const club of clubList) {
    const squad = generateSquad({
      club,
      countries,
      namePools,
      rng: createRng(`${seed}:squad:${club.id}`),
      seasonYear: INITIAL_SEASON_YEAR,
    });
    for (const player of squad) {
      const withHistory = seedPreCareerHistory(
        player,
        clubList,
        createRng(`${seed}:history:${player.id}`),
        INITIAL_SEASON_YEAR,
      );
      players[withHistory.id] = withHistory;
    }

    for (const member of generateClubStaff({
      club,
      countries,
      namePools,
      rng: createRng(`${seed}:staff:${club.id}`),
      seasonYear: INITIAL_SEASON_YEAR,
    })) {
      staff[member.id] = member;
    }
  }

  const referees = Object.fromEntries(
    generateReferees(REFEREE_COUNT, {
      countries,
      namePools,
      rng: createRng(`${seed}:referees`),
    }).map((referee) => [referee.id, referee]),
  ) as Record<Referee['id'], Referee>;

  const competitionClubs: Season['competitionClubs'] = {};
  for (const competition of competitionList) {
    competitionClubs[competition.id] = [];
  }
  for (const club of clubList) {
    competitionClubs[club.competitionId].push(club.id);
  }

  const standings: Season['standings'] = {};
  for (const competition of competitionList) {
    if (!isDomesticLeague(competition)) {
      continue;
    }
    standings[competition.id] = (competitionClubs[competition.id] ?? []).map((clubId) =>
      zeroStanding(competition.id, clubId),
    );
  }

  const continentalStages: Season['continentalStages'] = {};
  for (const competitionId of CONTINENTAL_COMPETITION_IDS) {
    if (competitions[competitionId]) {
      continentalStages[competitionId] = 'league_phase';
    }
  }

  const now = new Date().toISOString();
  const season: Season = {
    id: INITIAL_SEASON_ID,
    year: INITIAL_SEASON_YEAR,
    currentWeek: 1,
    phase: 'regular',
    offseasonWeek: 0,
    competitionClubs,
    continentalStages,
    fixtures: [],
    standings,
    matches: {},
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
  };

  const game: GameState = {
    schemaVersion: 1,
    seed,
    createdAt: now,
    updatedAt: now,
    countries,
    competitions,
    clubs,
    players,
    staff,
    referees,
    seasons: [season],
    currentSeasonId: season.id,
  };
  for (const competition of competitionList) {
    if (!isDomesticLeague(competition)) continue;
    season.fixtures.push(...generateDomesticFixtures({
      competition,
      clubIds: competitionClubs[competition.id],
      seasonId: season.id,
      seasonYear: season.year,
      rng: createRng(`${seed}:domestic:${competition.id}`),
    }));
  }
  initializeContinentalCompetitions(game, createRng(`${seed}:continental`));
  return game;
}

function isDomesticLeague(competition: Competition): boolean {
  return competition.type === 'league';
}

function zeroStanding(competitionId: CompetitionId, clubId: ClubId): Standing {
  return {
    competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  };
}
