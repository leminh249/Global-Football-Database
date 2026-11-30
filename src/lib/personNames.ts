import namePoolsJson from '../data/seed/name-pools.json';
import { buildDisplayName } from '../domain/personName';
import type { GameState, NameOrder, NamePool } from '../domain/types';

const NAME_ORDER_BY_COUNTRY = new Map<string, NameOrder>(
  (namePoolsJson as NamePool[]).map((pool) => [pool.countryId, pool.nameOrder ?? 'given-first']),
);

function nameOrderFor(countryId: string): NameOrder {
  return NAME_ORDER_BY_COUNTRY.get(countryId) ?? 'given-first';
}

export function normalizeCareerDisplayNames(state: GameState): GameState {
  for (const id in state.players) {
    const player = state.players[id];
    player.displayName = buildDisplayName(player, nameOrderFor(player.birthCountryId));
  }
  for (const id in state.staff) {
    const member = state.staff[id];
    member.displayName = buildDisplayName(member, nameOrderFor(member.nationalityId));
  }
  for (const id in state.referees) {
    const referee = state.referees[id];
    referee.displayName = buildDisplayName(referee, nameOrderFor(referee.nationalityId));
  }
  return state;
}
