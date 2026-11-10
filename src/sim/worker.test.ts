import { describe, expect, it } from 'vitest';
import { createSimulationHandler, handleSimulationRequest } from './worker';

describe('simulation worker protocol', () => {
  it('creates a complete new game', () => {
    const response = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-world' });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(Object.keys(response.state.players)).toHaveLength(45178);
    expect(Object.keys(response.state.staff)).toHaveLength(1844);
    expect(response.state.seasons[0].fixtures).toHaveLength(14917);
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

  it('reuses the state it already holds instead of receiving it again', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-held-state' });
    if (!created.ok) throw new Error(created.error);

    const response = handle({ id: 2, type: 'advance-week' });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(2);
    expect(response.state).toBe(created.state);
  }, 60_000);

  it('accepts an explicit state to recover after a failed command', () => {
    const handle = createSimulationHandler();
    expect(handle({ id: 1, type: 'advance-week' }).ok).toBe(false);

    const created = handle({ id: 2, type: 'new-game', seed: 'worker-recover' });
    if (!created.ok) throw new Error(created.error);
    const response = handle({ id: 3, type: 'advance-week', state: created.state });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(2);
  }, 60_000);

  it('returns a readable error instead of throwing', () => {
    const handle = createSimulationHandler();
    const response = handle({
      id: 3,
      type: 'advance-week',
      state: {} as never,
    });
    expect(response).toMatchObject({ id: 3, ok: false });
    if (!response.ok) expect(response.error).toMatch(/season|not found|undefined/i);
  });

  it('advances multiple weeks in a batch and emits progress messages', () => {
    const progressList: unknown[] = [];
    const handle = createSimulationHandler((msg) => progressList.push(msg));
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-batch' });
    if (!created.ok) throw new Error(created.error);

    const response = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 3,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(4);
    expect(progressList.length).toBe(3);
    expect(progressList[0]).toMatchObject({
      id: 2,
      type: 'progress',
      currentStep: 1,
      totalSteps: 3,
    });
  }, 120_000);

  it('stops at week 34 when includeOffseason is false', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-stop-34' });
    if (!created.ok) throw new Error(created.error);

    // Fast-forward season to week 33
    created.state.seasons[0].currentWeek = 33;

    const response = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 5,
      includeOffseason: false,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.phase).toBe('offseason');
    expect(season.offseasonWeek).toBe(0);
  }, 120_000);

  it('simulates into off-season and stops at off-season week 8 when includeOffseason is true', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-stop-offseason-8' });
    if (!created.ok) throw new Error(created.error);

    // Fast-forward season to week 34
    created.state.seasons[0].currentWeek = 34;

    const response = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 15,
      includeOffseason: true,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.phase).toBe('offseason');
    expect(season.offseasonWeek).toBe(8);
  }, 120_000);
});
