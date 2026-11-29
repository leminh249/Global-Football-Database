import { getAge, seasonIdFor } from './format';
import type {
  Club,
  ClubId,
  Competition,
  CompetitionId,
  GameState,
  NationalTeamId,
  Player,
  PlayerId,
  Referee,
  RefereeId,
  Season,
  SeasonId,
  SquadType,
  Staff,
  StaffId,
} from './types';

export function getClubPlayers(
  players: Record<PlayerId, Player>,
  clubId: ClubId,
  squad?: SquadType,
  onDate?: string,
): Player[] {
  return Object.values(players).filter((player) => {
    if (player.clubId !== clubId || player.retired) return false;
    if (squad === 'u19') {
      if (player.squad !== 'u19') return false;
      return onDate ? getAge(player.birthDate, onDate) <= 19 : true;
    }
    return (player.squad ?? 'senior') === 'senior';
  });
}

export function getClubYouthPlayers(
  players: Record<PlayerId, Player>,
  clubId: ClubId,
  onDate?: string,
): Player[] {
  return getClubPlayers(players, clubId, 'u19', onDate);
}

export function getClubStaff(staff: Record<StaffId, Staff>, clubId: ClubId): Staff[] {
  return Object.values(staff).filter((member) => member.clubId === clubId && !member.retired);
}

export function getHeadCoach(staff: Record<StaffId, Staff>, clubId: ClubId): Staff | null {
  return getClubStaff(staff, clubId).find((member) => member.role === 'head_coach') ?? null;
}

export function getAssistantCoach(staff: Record<StaffId, Staff>, clubId: ClubId): Staff | null {
  return getClubStaff(staff, clubId).find((member) => member.role === 'assistant') ?? null;
}

export function getFreeAgentPlayers(state: GameState): Player[] {
  return Object.values(state.players).filter(
    (player) => player.clubId === null && !player.retired,
  );
}

export function getClubPayroll(players: Record<PlayerId, Player>, clubId: ClubId): number {
  return getClubPlayers(players, clubId).reduce((total, player) => total + player.salary, 0);
}

export function currentSeason(state: GameState): Season {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);
  return season;
}

export function getSeason(state: GameState, seasonId: SeasonId): Season | null {
  return state.seasons.find((season) => season.id === seasonId) ?? null;
}

export function getCompetition(
  state: GameState,
  competitionId: CompetitionId,
): Competition | null {
  return state.competitions[competitionId] ?? null;
}

export function getClub(state: GameState, clubId: ClubId): Club | null {
  return state.clubs[clubId] ?? null;
}

export function getPlayer(state: GameState, playerId: PlayerId): Player | null {
  return state.players[playerId] ?? null;
}

export function getStaffMember(state: GameState, staffId: StaffId): Staff | null {
  return state.staff[staffId] ?? null;
}

export function getReferee(state: GameState, refereeId: RefereeId): Referee | null {
  return state.referees[refereeId] ?? null;
}

// Summer employment belongs to the coming season once offseason processing starts.
export function getEmploymentSeasonYear(season: Season): number {
  return season.phase === 'offseason' && season.offseasonWeek > 0
    ? season.year + 1
    : season.year;
}

export function getClubHistorySeasonId(season: Season): SeasonId {
  const year = getEmploymentSeasonYear(season);
  return year === season.year ? season.id : seasonIdFor(year);
}

export function getActiveNationalTeamId(state: GameState, member: Staff): NationalTeamId | null {
  if (member.retired || !member.nationalTeamId) return null;
  const team = state.nationalTeams?.[member.nationalTeamId];
  if (!team) return state.nationalTeams ? null : member.nationalTeamId;
  return team.headCoachId === member.id || team.assistantCoachId === member.id
    ? team.id
    : null;
}
