import { describe, expect, it } from 'vitest';
import { handleSimulationRequest } from './worker';

describe('simulation worker protocol', () => {
  it('creates a complete new game', () => {
    const response = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-world' });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(Object.keys(response.state.players)).toHaveLength(27244);
    expect(Object.keys(response.state.staff)).toHaveLength(1112);
    expect(response.state.seasons[0].fixtures).toHaveLength(10671);
  }, 60_000);

  it('advances one week and returns the updated career snapshot', () => {
    const created = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-week' });
    if (!created.ok) throw new Error(created.error);
    const response = handleSimulationRequest({ id: 2, type: 'advance-week', state: created.state });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.currentWeek).toBe(2);
    expect(Object.keys(season.matches).length).toBeGreaterThan(0);
  }, 60_000);

  it('returns a readable error instead of throwing', () => {
    const response = handleSimulationRequest({
      id: 3,
      type: 'advance-week',
      state: {} as never,
    });
    expect(response).toMatchObject({ id: 3, ok: false });
    if (!response.ok) expect(response.error).toMatch(/season|not found|undefined/i);
  });
});
