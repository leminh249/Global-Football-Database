import type { ClubId, CountryId, GameState, Transfer } from '../../domain/types';
import { getClubDisplay } from '../display';

export interface TransferPerson {
  name: string;
  profile: string | null;
  nationalityId: CountryId | null;
}

export function getTransferPerson(state: GameState, transfer: Transfer): TransferPerson {
  if (transfer.playerId) {
    const player = state.players[transfer.playerId];
    return {
      name: player?.displayName ?? 'Unknown player',
      profile: player ? `/players/${player.id}` : null,
      nationalityId: player?.nationalityId ?? null,
    };
  }
  if (transfer.staffId) {
    const staff = state.staff[transfer.staffId];
    return {
      name: staff?.displayName ?? 'Unknown staff member',
      profile: staff ? `/staff/${staff.id}` : null,
      nationalityId: staff?.nationalityId ?? null,
    };
  }
  return { name: 'Unknown', profile: null, nationalityId: null };
}

export function getTransferClubName(state: GameState, clubId: ClubId | null): string {
  return clubId ? getClubDisplay(state, clubId).name : 'Free agent';
}
