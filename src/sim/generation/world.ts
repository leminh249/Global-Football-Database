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
  WorldTemplate,
} from '../../domain/types';
import { createRng } from '../rng';
import { initializeContinentalCompetitions } from '../schedule/continental';
import { initializeDomesticCups } from '../schedule/cup';
import { initializeSuperCups } from '../schedule/supercup';
import { initializeYouthLeague } from '../schedule/youth';
import { generateDomesticFixtures } from '../schedule/domestic';
import { ensureInternationalState } from '../international';
import { assertTemplateReadyForNewGame } from '../worldTemplate';
import { getLeagueCountryIds } from './foreignOrigins';
import { seedPreCareerHistory } from './history';
import { generateSquad, generateYouthSquad } from './players';
import { generateReferees } from './referees';
import { generateClubStaff, seedPreCareerStaffHistory } from './staff';

const INITIAL_SEASON_YEAR = 2025;
const INITIAL_SEASON_ID = seasonIdFor(INITIAL_SEASON_YEAR);
const REFEREE_COUNT = 240;

export function createNewGame(
  seed: string,
  template?: WorldTemplate,
  onProgress?: (currentStep: number, totalSteps: number, label: string) => void,
): GameState {
  onProgress?.(0, 1, 'Loading world data');
  if (template) {
    assertTemplateReadyForNewGame(template);
  }

  const countryList = template
    ? Object.values(template.countries).map((country) => structuredClone(country))
    : loadCountries();
  const competitionList = template
    ? Object.values(template.competitions).map((competition) => {
        const copy = structuredClone(competition);
        delete copy.nextTeamCount;
        if (copy.type === 'league' && copy.id.startsWith('competition:custom:')) {
          copy.createdSeasonId = INITIAL_SEASON_ID;
        }
        return copy;
      })
    : loadCompetitions();
  const clubList = template
    ? Object.values(template.clubs).map((club) => {
        const copy = structuredClone(club);
        delete copy.nextCompetitionId;
        return copy;
      })
    : loadClubs();
  const namePools = loadNamePools();

  const countries = Object.fromEntries(countryList.map((country) => [country.id, country])) as GameState['countries'];
  const competitions = Object.fromEntries(
    competitionList.map((competition) => [competition.id, competition]),
  ) as GameState['competitions'];
  const clubs = Object.fromEntries(clubList.map((club) => [club.id, club])) as GameState['clubs'];

  const leagueCountryIds = getLeagueCountryIds(competitionList);

  const players: Record<PlayerId, Player> = {};
  const staff: Record<StaffId, Staff> = {};
  const totalSteps = clubList.length + 7;
  let completedClubs = 0;

  for (const club of clubList) {
    const squad = generateSquad({
      club,
      countries,
      namePools,
      leagueCountryIds,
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

    const youthSquad = generateYouthSquad({
      club,
      countries,
      namePools,
      leagueCountryIds,
      rng: createRng(`${seed}:youth-squad:${club.id}`),
      seasonYear: INITIAL_SEASON_YEAR,
    });
    for (const player of youthSquad) {
      players[player.id] = player;
    }

    for (const member of generateClubStaff({
      club,
      countries,
      namePools,
      leagueCountryIds,
      rng: createRng(`${seed}:staff:${club.id}`),
      seasonYear: INITIAL_SEASON_YEAR,
    })) {
      const withHistory = seedPreCareerStaffHistory(
        member,
        clubList,
        createRng(`${seed}:staff-history:${member.id}`),
        INITIAL_SEASON_YEAR,
        countries,
      );
      staff[withHistory.id] = withHistory;
    }
    completedClubs += 1;
    // Keep the client's inactivity timer alive on slower devices.
    if (completedClubs % 25 === 0 || completedClubs === clubList.length) {
      onProgress?.(completedClubs, totalSteps, `Generating clubs ${completedClubs}/${clubList.length}`);
    }
  }

  const referees = Object.fromEntries(
    generateReferees(REFEREE_COUNT, {
      countries,
      namePools,
      rng: createRng(`${seed}:referees`),
    }).map((referee) => [referee.id, referee]),
  ) as Record<Referee['id'], Referee>;
  onProgress?.(completedClubs + 1, totalSteps, 'Generating domestic fixtures');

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
    const members = competitionClubs[competition.id] ?? [];
    if (members.length === 0) {
      continue;
    }
    standings[competition.id] = members.map((clubId) =>
      zeroStanding(competition.id, clubId),
    );
  }

  const continentalStages: Season['continentalStages'] = {};

  const now = new Date().toISOString();
  const season: Season = {
    id: INITIAL_SEASON_ID,
    year: INITIAL_SEASON_YEAR,
    currentWeek: 1,
    phase: 'regular',
    midseasonWeek: 0,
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
    if ((competitionClubs[competition.id] ?? []).length === 0) continue;
    season.fixtures.push(...generateDomesticFixtures({
      competition,
      clubIds: competitionClubs[competition.id],
      seasonId: season.id,
      seasonYear: season.year,
      rng: createRng(`${seed}:domestic:${competition.id}`),
    }));
  }
  onProgress?.(completedClubs + 2, totalSteps, 'Generating continental competitions');
  initializeContinentalCompetitions(game, createRng(`${seed}:continental`));
  onProgress?.(completedClubs + 3, totalSteps, 'Generating domestic cups');
  initializeDomesticCups(game, createRng(`${seed}:cups`));
  onProgress?.(completedClubs + 4, totalSteps, 'Generating super cups');
  initializeSuperCups(game, createRng(`${seed}:supercups`));
  onProgress?.(completedClubs + 5, totalSteps, 'Generating youth leagues');
  initializeYouthLeague(game, createRng(`${seed}:youth-league`));
  onProgress?.(completedClubs + 6, totalSteps, 'Generating national teams');
  ensureInternationalState(game);
  onProgress?.(totalSteps, totalSteps, 'World created');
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
