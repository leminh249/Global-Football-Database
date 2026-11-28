import { describe, expect, it } from 'vitest';
import { makeFixture, makeGameState, makeMatch, makePlayer } from '../test/fixtures';
import { restoreWorldChunk, splitWorldState } from './worldChunks';

describe('large world snapshots', () => {
  it('splits players and match history into small values, preserving data and insertion order', () => {
    const world = makeGameState();
    world.players = Object.fromEntries(Array.from({ length: 1201 }, (_, i) => {
      const p = makePlayer({ id: `player:${i}` });
      return [p.id, p];
    }));
    world.seasons[0].fixtures = Array.from({ length: 501 }, (_, i) => makeFixture({ id: `fixture:${i}` }));
    world.seasons[0].matches = Object.fromEntries(Array.from({ length: 501 }, (_, i) => {
      const match = makeMatch({ id: `match:${i}` });
      return [match.id, match];
    }));
    const { state, chunks } = splitWorldState(world);
    expect(Object.keys(state.players)).toHaveLength(0);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(c => Object.keys(c.value).length <= 500)).toBe(true);
    const reloaded = structuredClone(state);
    for (const chunk of structuredClone(chunks)) restoreWorldChunk(reloaded, chunk);
    expect(reloaded).toEqual(world);
    expect(Object.keys(reloaded.players)).toEqual(Object.keys(world.players));
    expect(Object.keys(world.players)).toHaveLength(1201);
  });
});
