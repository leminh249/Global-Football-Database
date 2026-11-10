import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGameState, makeSeason } from '../test/fixtures';
import { mergeWorkerState, toWorkerState, useCareerStore } from './careerStore';

const request = vi.fn();
const syncState = vi.fn();
vi.mock('../lib/simulationClient', () => ({
  createSimulationClient: () => ({ request, syncState, dispose: vi.fn() }),
}));
const saveCareer = vi.fn();
const loadCareer = vi.fn();
const clearCareer = vi.fn();
const saveWorld = vi.fn();
const listSavedWorlds = vi.fn();
const loadWorld = vi.fn();
const deleteWorld = vi.fn();
const getActiveWorldId = vi.fn();
const setActiveWorldId = vi.fn();

vi.mock('../lib/storage', () => ({
  saveCareer: (...args: unknown[]) => saveCareer(...args),
  loadCareer: (...args: unknown[]) => loadCareer(...args),
  clearCareer: (...args: unknown[]) => clearCareer(...args),
  saveWorld: (...args: unknown[]) => saveWorld(...args),
  listSavedWorlds: (...args: unknown[]) => listSavedWorlds(...args),
  loadWorld: (...args: unknown[]) => loadWorld(...args),
  deleteWorld: (...args: unknown[]) => deleteWorld(...args),
  getActiveWorldId: (...args: unknown[]) => getActiveWorldId(...args),
  setActiveWorldId: (...args: unknown[]) => setActiveWorldId(...args),
}));

beforeEach(() => {
  request.mockReset();
  syncState.mockReset();
  saveCareer.mockReset();
  loadCareer.mockReset();
  clearCareer.mockReset();
  useCareerStore.setState({
    career: null, status: 'ready', error: null, restoredFromBackup: false,
    currentWorldId: null, currentWorldName: '',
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
    expect(request).toHaveBeenCalledWith({ type: 'advance-week' });
    expect(useCareerStore.getState().career).toEqual(state);
    expect(useCareerStore.getState().error).toMatch(/simulation failed/i);
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('creates a named career with custom world name, loads and deletes named careers', async () => {
    const state = makeGameState({ seed: 'custom-seed' });
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveWorld.mockResolvedValue({
      id: 'world-custom',
      name: 'V-League Glory',
      seed: 'custom-seed',
      updatedAt: '2026-11-08T12:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 20,
    });
    listSavedWorlds.mockResolvedValue([{
      id: 'world-custom',
      name: 'V-League Glory',
      seed: 'custom-seed',
      updatedAt: '2026-11-08T12:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 20,
    }]);

    await useCareerStore.getState().createNamedCareer('V-League Glory', 'custom-seed');
    expect(request).toHaveBeenCalledWith({ type: 'new-game', seed: 'custom-seed' });
    expect(saveWorld).toHaveBeenCalledWith(expect.any(String), 'V-League Glory', state);
    expect(useCareerStore.getState().currentWorldName).toBe('V-League Glory');
    expect(useCareerStore.getState().currentWorldId).toBeTruthy();

    loadWorld.mockResolvedValue({
      record: {
        id: 'world-2',
        name: 'Europe Legends',
        seed: 'euro-seed',
        updatedAt: '2026-11-08T12:00:00.000Z',
        seasonYear: 2025,
        currentWeek: 1,
        clubCount: 20,
        state: makeGameState({ seed: 'euro-seed' }),
      },
      restoredFromBackup: false,
    });
    await useCareerStore.getState().loadNamedCareer('world-2');
    expect(syncState).toHaveBeenCalled();
    expect(useCareerStore.getState().currentWorldName).toBe('Europe Legends');
    expect(useCareerStore.getState().career?.seed).toBe('euro-seed');

    deleteWorld.mockResolvedValue(undefined);
    listSavedWorlds.mockResolvedValue([]);
    await useCareerStore.getState().deleteSavedCareer('world-2');
    expect(deleteWorld).toHaveBeenCalledWith('world-2');
    expect(useCareerStore.getState().career).toBeNull();
    expect(useCareerStore.getState().currentWorldId).toBeNull();

    useCareerStore.getState().exitToCareerHub();
    expect(useCareerStore.getState().currentWorldId).toBeNull();
    expect(useCareerStore.getState().career).toBeNull();
  });

  it('normalizes imported career names before saving and exposing them', async () => {
    const state = makeGameState();
    state.players['player:eng-001'].displayName = 'S. Green';
    saveWorld.mockResolvedValue(undefined);

    useCareerStore.setState({ currentWorldId: 'world-import', currentWorldName: 'Imported' });
    await useCareerStore.getState().replaceCareer(state);

    expect(useCareerStore.getState().career?.players['player:eng-001'].displayName).toBe('Sam Green');
    expect(saveWorld).toHaveBeenCalledWith('world-import', 'Imported', state);
  });

  it('runs multi-week batch simulation, updates progress, and saves once upon completion', async () => {
    const initialState = makeGameState({
      seasons: [makeSeason({ currentWeek: 1 })],
    });
    const finalSeason = makeSeason({ currentWeek: 6 });
    const finalState = makeGameState({
      seasons: [finalSeason],
    });

    useCareerStore.setState({
      career: initialState,
      currentWorldId: 'world-batch',
      currentWorldName: 'Batch World',
    });

    saveWorld.mockResolvedValue(undefined);
    request.mockImplementation((_command, onProgress) => {
      onProgress?.({
        id: 1,
        type: 'progress',
        currentStep: 1,
        totalSteps: 5,
        currentWeek: 1,
        phase: 'regular',
        label: 'Vòng 2/34',
      });
      expect(useCareerStore.getState().simulationProgress).toEqual({
        current: 1,
        total: 5,
        label: 'Vòng 2/34',
      });
      return Promise.resolve({ id: 1, ok: true, state: finalState });
    });

    await useCareerStore.getState().simulateWeeks(5, false);

    expect(request).toHaveBeenCalledWith(
      { type: 'simulate-weeks', weeks: 5, includeOffseason: false },
      expect.any(Function),
    );
    expect(saveWorld).toHaveBeenCalledTimes(1);
    expect(useCareerStore.getState().career?.seasons[0].currentWeek).toBe(6);
    expect(useCareerStore.getState().simulationProgress).toBeNull();
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('transferPlayer updates career state, syncs with worker, and saves world', async () => {
    const { makeClub, makePlayer } = await import('../test/fixtures');
    const clubA = makeClub({ id: 'club:a', transferBudget: 20_000_000 });
    const clubB = makeClub({ id: 'club:b', transferBudget: 30_000_000 });
    const player = makePlayer({ id: 'player:test', clubId: clubA.id, value: 5_000_000, salary: 50_000 });
    const season = makeSeason({ id: 'season:2025-26', year: 2025 });
    const game = makeGameState({
      clubs: { [clubA.id]: clubA, [clubB.id]: clubB },
      players: { [player.id]: player },
      seasons: [season],
      currentSeasonId: season.id,
    });

    useCareerStore.setState({
      career: game,
      currentWorldId: 'world-transfer',
      currentWorldName: 'Transfer World',
    });
    saveWorld.mockResolvedValue(undefined);

    await useCareerStore.getState().transferPlayer({
      playerId: player.id,
      toClubId: clubB.id,
      fee: 5_000_000,
      salary: 80_000,
      contractYears: 3,
    });

    const current = useCareerStore.getState().career;
    expect(current?.players[player.id].clubId).toBe(clubB.id);
    expect(current?.clubs[clubB.id].transferBudget).toBe(25_000_000);
    expect(syncState).toHaveBeenCalled();
    expect(saveWorld).toHaveBeenCalledTimes(1);
  });
});
