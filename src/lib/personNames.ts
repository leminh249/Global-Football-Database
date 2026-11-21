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
  for (const player of Object.values(state.players)) {
    player.displayName = buildDisplayName(player, nameOrderFor(player.birthCountryId));
  }
  for (const member of Object.values(state.staff)) {
    member.displayName = buildDisplayName(member, nameOrderFor(member.nationalityId));
  }
  for (const referee of Object.values(state.referees)) {
    referee.displayName = buildDisplayName(referee, nameOrderFor(referee.nationalityId));
  }
  return state;
}
