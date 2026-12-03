import { buildDisplayName } from '../domain/personName';
import type { GameState, NameOrder } from '../domain/types';

/**
 * Countries whose seed name pool sets `nameOrder: 'family-first'`.
 * Kept as a tiny static set so startup and world-load bundles do not import the
 * full 400+ KB `name-pools.json`; `personNames.test.ts` verifies exact parity.
 */
export const FAMILY_FIRST_COUNTRIES: ReadonlySet<string> = new Set([
  'country:vie',
  'country:mya',
  'country:hkg',
  'country:mac',
  'country:tpe',
]);

function nameOrderFor(countryId: string): NameOrder {
  return FAMILY_FIRST_COUNTRIES.has(countryId) ? 'family-first' : 'given-first';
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
