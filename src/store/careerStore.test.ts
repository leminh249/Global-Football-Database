import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGameState, makeSeason } from '../test/fixtures';
import { mergeWorkerState, toWorkerState, useCareerStore } from './careerStore';

const request = vi.fn();
vi.mock('../lib/simulationClient', () => ({
  createSimulationClient: () => ({ request, dispose: vi.fn() }),
}));
const saveCareer = vi.fn();
const loadCareer = vi.fn();
const clearCareer = vi.fn();
vi.mock('../lib/storage', () => ({
  saveCareer: (...args: unknown[]) => saveCareer(...args),
  loadCareer: (...args: unknown[]) => loadCareer(...args),
  clearCareer: (...args: unknown[]) => clearCareer(...args),
}));

beforeEach(() => {
  request.mockReset();
  saveCareer.mockReset();
  loadCareer.mockReset();
  clearCareer.mockReset();
  useCareerStore.setState({
    career: null, status: 'ready', error: null, restoredFromBackup: false,
  });
});

describe('career store helpers', () => {
  it('sends only the current season across the worker boundary', () => {
    const oldSeason = makeSeason({ id: 'season:2024-25' });
    const season = makeSeason({ id: 'season:2025-26' });
    const game = makeGameState({ seasons: [oldSeason, season], currentSeasonId: season.id });
    const snapshot = toWorkerState(game);
    expect(snapshot.seasons).toEqual([season]);
    expect(mergeWorkerState(game, { ...snapshot, seasons: [season] }).seasons).toEqual([oldSeason, season]);
  });

  it('merges a worker result without dropping historical seasons', () => {
    const oldSeason = makeSeason({ id: 'season:2024-25', currentWeek: 34 });
    const current = makeSeason({ id: 'season:2025-26', currentWeek: 1 });
    const next = makeSeason({ id: 'season:2026-27', currentWeek: 1 });
    const game = makeGameState({ seasons: [oldSeason, current], currentSeasonId: current.id });
    const workerState = makeGameState({
      seasons: [current, next],
      currentSeasonId: next.id,
    });
    const merged = mergeWorkerState(game, workerState);
    expect(merged.seasons.map((season) => season.id)).toEqual(['season:2024-25', 'season:2025-26', 'season:2026-27']);
    expect(merged.currentSeasonId).toBe(next.id);
  });
});

describe('career store actions', () => {
  it('creates a career, saves it, and exposes it', async () => {
    const state = makeGameState();
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveCareer.mockResolvedValue(undefined);
    await useCareerStore.getState().createCareer('seed-1');
    expect(request).toHaveBeenCalledWith({ type: 'new-game', seed: 'seed-1' });
    expect(saveCareer).toHaveBeenCalledWith(state);
    expect(useCareerStore.getState().career).toEqual(state);
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('keeps the previous career when the worker fails', async () => {
    const state = makeGameState();
    useCareerStore.setState({ career: state });
    request.mockResolvedValue({ id: 1, ok: false, error: 'simulation failed' });
    await useCareerStore.getState().advanceWeek();
    expect(useCareerStore.getState().career).toEqual(state);
    expect(useCareerStore.getState().error).toMatch(/simulation failed/i);
    expect(useCareerStore.getState().status).toBe('ready');
  });
});
