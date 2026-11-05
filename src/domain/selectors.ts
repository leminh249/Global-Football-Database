import type { ClubId, GameState, Player, PlayerId, Season, Staff, StaffId } from './types';

export function getClubPlayers(players: Record<PlayerId, Player>, clubId: ClubId): Player[] {
  return Object.values(players).filter((player) => player.clubId === clubId && !player.retired);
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
