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

export const FEATURED_TRANSFER_MIN_FEE = 20_000_000;
export const FEATURED_TRANSFER_MIN_REPUTATION = 80;
const FEATURED_TRANSFERS_LIMIT = 10;

/** Notable moves are picked by criteria, never at random: permanent player
 * transfers worth at least the fee threshold joining a prominent club,
 * biggest fee first. */
export function getFeaturedTransfers(game: GameState, transfers: readonly Transfer[]): Transfer[] {
  return transfers
    .filter((transfer) => (
      transfer.type === 'player'
      && transfer.fee >= FEATURED_TRANSFER_MIN_FEE
      && transfer.toClubId != null
      && (game.clubs[transfer.toClubId]?.reputation ?? 0) >= FEATURED_TRANSFER_MIN_REPUTATION
    ))
    .sort((a, b) => b.fee - a.fee || b.salary - a.salary || a.id.localeCompare(b.id))
    .slice(0, FEATURED_TRANSFERS_LIMIT);
}
