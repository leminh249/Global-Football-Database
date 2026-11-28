import type { GameState } from '../domain/types';

export interface WorldChunk {
  path: Array<string | number>;
  value: Record<string, unknown> | unknown[];
}

const CHUNK_ENTRIES = 500;

// Keep each IndexedDB value small: Chromium rejects a single value above ~128 MiB.
export function splitWorldState(state: GameState): { state: GameState; chunks: WorldChunk[] } {
  const chunks: WorldChunk[] = [];
  const split = <T extends Record<string, unknown> | unknown[]>(value: T, path: WorldChunk['path']): T => {
    const array = Array.isArray(value);
    const entries = array ? value : Object.entries(value);
    if (entries.length <= CHUNK_ENTRIES) return value;
    for (let i = 0; i < entries.length; i += CHUNK_ENTRIES) {
      const slice = entries.slice(i, i + CHUNK_ENTRIES);
      chunks.push({ path, value: array ? slice : Object.fromEntries(slice as Array<[string, unknown]>) });
    }
    return (array ? [] : {}) as T;
  };
  const next = { ...state };
  for (const key of ['countries', 'competitions', 'clubs', 'players', 'staff', 'referees', 'nationalTeams'] as const) {
    const value = state[key];
    if (value) Object.assign(next, { [key]: split(value, [key]) });
  }
  next.seasons = state.seasons.map((season, i) => ({
    ...season,
    fixtures: split(season.fixtures, ['seasons', i, 'fixtures']),
    matches: split(season.matches, ['seasons', i, 'matches']),
    transfers: split(season.transfers, ['seasons', i, 'transfers']),
  }));
  return { state: next, chunks };
}

export function restoreWorldChunk(state: GameState, chunk: WorldChunk): void {
  let target: unknown = state;
  for (const key of chunk.path) target = (target as Record<string | number, unknown>)[key];
  if (Array.isArray(target) && Array.isArray(chunk.value)) target.push(...chunk.value);
  else Object.assign(target as object, chunk.value);
}
