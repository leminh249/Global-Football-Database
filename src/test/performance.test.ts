import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { applySimulationDelta } from '../sim/delta';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';
import { createWorkerWireHandler } from '../sim/worker';
import { deleteCareerDatabase, loadWorld, saveWorld } from '../lib/storage';

describe('phase-1 performance', () => {
  it('creates a world and simulates one week within the interaction budget', () => {
    const createStart = performance.now();
    const game = createNewGame('perf-career');
    const createMs = performance.now() - createStart;

    const weekStart = performance.now();
    advanceWeek(game);
    const weekMs = performance.now() - weekStart;

    console.info(`createNewGame: ${createMs.toFixed(0)} ms; advanceWeek: ${weekMs.toFixed(0)} ms`);
    expect(weekMs).toBeLessThan(6_000);
  }, 120_000);

  it('transfers and persists a simulated week incrementally within the interaction budget', async () => {
    await deleteCareerDatabase();
    const handleWire = createWorkerWireHandler();
    const created = handleWire({ id: 1, type: 'new-game', seed: 'perf-delta' });
    if (!created.message.ok || !('state' in created.message)) {
      throw new Error('Failed to create new game');
    }
    const clientState = structuredClone(created.message.state);
    await saveWorld('perf-world', 'Perf World', clientState);

    const start = performance.now();
    const weekResult = handleWire({ id: 2, type: 'simulate-weeks', weeks: 1 });
    expect(weekResult.message.ok).toBe(true);
    if (!weekResult.message.ok || !('delta' in weekResult.message) || !weekResult.message.delta) {
      throw new Error('Expected compact delta response');
    }
    const transferred = structuredClone(weekResult.message.delta, { transfer: weekResult.transfer });
    const nextState = applySimulationDelta(clientState, transferred);
    await saveWorld('perf-world', 'Perf World', nextState, transferred);
    const totalMs = performance.now() - start;

    console.info(`end-to-end simulate + delta wire + incremental save: ${totalMs.toFixed(0)} ms`);
    // Includes IndexedDB writes; slower machines can exceed 6s without a regression.
    expect(totalMs).toBeLessThan(8_000);
    const reloaded = await loadWorld('perf-world');
    expect(reloaded).not.toBeNull();
    expect(reloaded!.record.state.currentSeasonId).toBe(nextState.currentSeasonId);
    expect(Object.keys(reloaded!.record.state.players)).toHaveLength(Object.keys(nextState.players).length);
    expect(reloaded!.record.state.seasons[0].currentWeek).toBe(nextState.seasons[0].currentWeek);
  }, 120_000);
});
