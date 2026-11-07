import type { Club, ClubId, GameState } from '../domain/types';

export type ClubDisplay = Pick<Club, 'name' | 'shortName' | 'logo' | 'colors'>;

const UNKNOWN_CLUB: ClubDisplay = {
  name: 'Unknown club',
  shortName: 'Unknown',
  logo: null,
  colors: { primary: '#334155', secondary: '#f8fafc' },
};

export function getClubDisplay(state: GameState, clubId: ClubId): ClubDisplay {
  return state.clubs[clubId] ?? UNKNOWN_CLUB;
}
