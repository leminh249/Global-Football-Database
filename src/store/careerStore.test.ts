import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../test/fixtures';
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
const setWorldCreatedBy = vi.fn();
const enqueueWorldSync = vi.fn();
const syncWorld = vi.fn();
let authUser: { id: string } | null = null;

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
  setWorldCreatedBy: (...args: unknown[]) => setWorldCreatedBy(...args),
}));

vi.mock('./cloudStore', () => ({
  useCloudStore: { getState: () => ({ enqueueWorldSync, syncWorld }) },
}));

vi.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ user: authUser }) },
}));

beforeEach(() => {
  request.mockReset();
  syncState.mockReset();
  saveCareer.mockReset();
  loadCareer.mockReset();
  clearCareer.mockReset();
  saveWorld.mockReset();
  listSavedWorlds.mockReset();
  setWorldCreatedBy.mockReset();
  enqueueWorldSync.mockReset();
  syncWorld.mockReset();
  authUser = null;
  useCareerStore.setState({
    career: null, status: 'ready', error: null, restoredFromBackup: false,
    currentWorldId: null, currentWorldName: '', savedWorlds: [],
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
  it('creates a world-backed career with an active pointer and exposes it', async () => {
    const state = makeGameState();
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveWorld.mockResolvedValue(undefined);
    listSavedWorlds.mockResolvedValue([]);

    await useCareerStore.getState().createCareer('seed-1');

    const worldId = useCareerStore.getState().currentWorldId!;
    expect(worldId).toMatch(/^world:\d+:[a-z0-9]+$/);
    expect(request).toHaveBeenCalledWith({ type: 'new-game', seed: 'seed-1' });
    expect(saveWorld).toHaveBeenCalledWith(worldId, 'New World', state);
    expect(saveCareer).not.toHaveBeenCalled();
    expect(useCareerStore.getState().career).toEqual(state);
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('records the creator and explicitly syncs a new world when signed in', async () => {
    const state = makeGameState();
    authUser = { id: 'user-1' };
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveWorld.mockResolvedValue(undefined);
    listSavedWorlds.mockResolvedValue([]);

    await useCareerStore.getState().createCareer('seed-1');

    const worldId = useCareerStore.getState().currentWorldId!;
    expect(setWorldCreatedBy).toHaveBeenCalledWith(worldId, 'user-1');
    expect(enqueueWorldSync).toHaveBeenCalledWith(worldId);
    expect(syncWorld).toHaveBeenCalledWith(worldId, { allowUnlinked: true });
    expect(setWorldCreatedBy.mock.invocationCallOrder[0]).toBeLessThan(
      enqueueWorldSync.mock.invocationCallOrder[0],
    );
    expect(enqueueWorldSync.mock.invocationCallOrder[0]).toBeLessThan(
      syncWorld.mock.invocationCallOrder[0],
    );
  });

  it('does not record a creator or sync when signed out', async () => {
    const state = makeGameState();
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveWorld.mockResolvedValue(undefined);
    listSavedWorlds.mockResolvedValue([]);

    await useCareerStore.getState().createCareer('seed-1');

    expect(setWorldCreatedBy).not.toHaveBeenCalled();
    expect(syncWorld).not.toHaveBeenCalled();
  });

  it('records the creator and explicitly syncs a named world when signed in', async () => {
    const state = makeGameState();
    authUser = { id: 'user-2' };
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveWorld.mockResolvedValue(undefined);
    listSavedWorlds.mockResolvedValue([]);

    await useCareerStore.getState().createNamedCareer('Named World', 'seed-2');

    const worldId = useCareerStore.getState().currentWorldId!;
    expect(setWorldCreatedBy).toHaveBeenCalledWith(worldId, 'user-2');
    expect(syncWorld).toHaveBeenCalledWith(worldId, { allowUnlinked: true });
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

  it('queues a sync after advancing a week', async () => {
    const state = makeGameState();
    useCareerStore.setState({ career: state, currentWorldId: 'world-week', currentWorldName: 'Week World' });
    request.mockResolvedValue({ id: 1, ok: true, state });
    saveWorld.mockResolvedValue(undefined);

    await useCareerStore.getState().advanceWeek();

    await vi.waitFor(() => {
      expect(enqueueWorldSync).toHaveBeenCalledWith('world-week');
    });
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
    expect(saveCareer).not.toHaveBeenCalled();
    expect(useCareerStore.getState().currentWorldName).toBe('V-League Glory');
    expect(useCareerStore.getState().currentWorldId).toMatch(/^world:\d+:[a-z0-9]+$/);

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

  it('saves the current world and retains ongoing world id when exiting to career hub', async () => {
    const state = makeGameState({ seed: 'ongoing-seed' });
    saveWorld.mockResolvedValue({
      id: 'world-ongoing',
      name: 'Ongoing World',
      seed: 'ongoing-seed',
      updatedAt: '2026-11-12T12:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 5,
      clubCount: 20,
    });
    useCareerStore.setState({
      career: state,
      currentWorldId: 'world-ongoing',
      currentWorldName: 'Ongoing World',
    });

    useCareerStore.getState().exitToCareerHub();

    expect(saveWorld).toHaveBeenCalledWith('world-ongoing', 'Ongoing World', state);
    await vi.waitFor(() => {
      expect(enqueueWorldSync).toHaveBeenCalledWith('world-ongoing');
    });
    expect(useCareerStore.getState().career).toBeNull();
    expect(useCareerStore.getState().currentWorldId).toBe('world-ongoing');
    expect(useCareerStore.getState().currentWorldName).toBe('Ongoing World');
  });

  it('initializes and falls back to most recent saved world if activeId is not set', async () => {
    listSavedWorlds.mockResolvedValue([
      {
        id: 'world-recent',
        name: 'Recent World',
        seed: 'recent-seed',
        updatedAt: '2026-11-12T12:00:00.000Z',
        seasonYear: 2025,
        currentWeek: 3,
        clubCount: 20,
      },
    ]);
    getActiveWorldId.mockResolvedValue(null);
    loadWorld.mockResolvedValue({
      record: {
        id: 'world-recent',
        name: 'Recent World',
        seed: 'recent-seed',
        updatedAt: '2026-11-12T12:00:00.000Z',
        seasonYear: 2025,
        currentWeek: 3,
        clubCount: 20,
        state: makeGameState({ seed: 'recent-seed' }),
      },
      restoredFromBackup: false,
    });

    await useCareerStore.getState().init();

    expect(useCareerStore.getState().currentWorldId).toBe('world-recent');
    expect(useCareerStore.getState().currentWorldName).toBe('Recent World');
    expect(useCareerStore.getState().career?.seed).toBe('recent-seed');
  });

  it('normalizes imported career names before saving and exposing them', async () => {
    const state = makeGameState();
    state.players['player:eng-001'].displayName = 'S. Green';
    saveWorld.mockResolvedValue(undefined);

    useCareerStore.setState({ currentWorldId: 'world-import', currentWorldName: 'Imported' });
    await useCareerStore.getState().replaceCareer(state);

    expect(useCareerStore.getState().career?.players['player:eng-001'].displayName).toBe('Sam Green');
    expect(saveWorld).toHaveBeenCalledWith('world-import', 'Imported', state);
    await vi.waitFor(() => {
      expect(enqueueWorldSync).toHaveBeenCalledWith('world-import');
    });
  });

  it('creates a new world when importing without a current world', async () => {
    const state = makeGameState();
    saveWorld.mockResolvedValue(undefined);

    await useCareerStore.getState().replaceCareer(state);

    const worldId = useCareerStore.getState().currentWorldId!;
    expect(worldId).toMatch(/^world:\d+:[a-z0-9]+$/);
    expect(worldId).not.toBe('legacy-world');
    expect(saveWorld).toHaveBeenCalledWith(worldId, expect.any(String), expect.any(Object));
    expect(saveCareer).not.toHaveBeenCalled();
  });

  it('does not carry a stale name into a new world created by import', async () => {
    const state = makeGameState();
    saveWorld.mockResolvedValue(undefined);
    useCareerStore.setState({ currentWorldId: null, currentWorldName: 'Stale World' });

    await useCareerStore.getState().replaceCareer(state);

    const worldId = useCareerStore.getState().currentWorldId!;
    expect(useCareerStore.getState().currentWorldName).toBe('New World');
    expect(saveWorld).toHaveBeenCalledWith(worldId, 'New World', state);
  });

  it('records the creator and explicitly syncs an imported world when signed in', async () => {
    const state = makeGameState();
    authUser = { id: 'user-3' };
    saveWorld.mockResolvedValue(undefined);

    await useCareerStore.getState().replaceCareer(state);

    const worldId = useCareerStore.getState().currentWorldId!;
    expect(setWorldCreatedBy).toHaveBeenCalledWith(worldId, 'user-3');
    expect(enqueueWorldSync).toHaveBeenCalledWith(worldId);
    expect(syncWorld).toHaveBeenCalledWith(worldId, { allowUnlinked: true });
    expect(setWorldCreatedBy.mock.invocationCallOrder[0]).toBeLessThan(
      enqueueWorldSync.mock.invocationCallOrder[0],
    );
    expect(enqueueWorldSync.mock.invocationCallOrder[0]).toBeLessThan(
      syncWorld.mock.invocationCallOrder[0],
    );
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
        label: 'Week 2/34',
      });
      expect(useCareerStore.getState().simulationProgress).toEqual({
        current: 1,
        total: 5,
        label: 'Week 2/34',
      });
      return Promise.resolve({ id: 1, ok: true, state: finalState });
    });

    await useCareerStore.getState().simulateWeeks(5, false);

    expect(request).toHaveBeenCalledWith(
      { type: 'simulate-weeks', weeks: 5, includeOffseason: false },
      expect.any(Function),
    );
    expect(saveWorld).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(enqueueWorldSync).toHaveBeenCalledWith('world-batch');
    });
    expect(useCareerStore.getState().career?.seasons[0].currentWeek).toBe(6);
    expect(useCareerStore.getState().simulationProgress).toBeNull();
    expect(useCareerStore.getState().status).toBe('ready');
  });
});

describe('applyWorldEdit', () => {
  function makeValidState(updatedAt = '2026-01-01T00:00:00.000Z') {
    const country = makeCountry({ id: 'country:eng' });
    const competition = makeCompetition({ id: 'competition:eng-premier-league', teamCount: 1, tier: 1, type: 'league' });
    const club = makeClub({ id: 'club:eng-arsenal', competitionId: competition.id, countryId: country.id });
    const player = makePlayer({ id: 'player:eng-001', clubId: club.id, nationalityId: country.id, birthCountryId: country.id });
    const season = makeSeason({
      id: 'season:2025-26',
      competitionClubs: { [competition.id]: [club.id] },
      fixtures: [],
      standings: { [competition.id]: [] },
    });
    return makeGameState({
      updatedAt,
      countries: { [country.id]: country },
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      players: { [player.id]: player },
      staff: {},
      referees: {},
      seasons: [season],
      currentSeasonId: season.id,
    });
  }

  it('clones career, applies edit, validates, saves, syncs worker, and commits', async () => {
    const initial = makeValidState('2026-01-01T00:00:00.000Z');
    useCareerStore.setState({
      career: initial,
      status: 'ready',
      currentWorldId: 'world-edit',
      currentWorldName: 'Editable World',
    });
    saveWorld.mockResolvedValue({
      id: 'world-edit',
      name: 'Editable World',
      seed: initial.seed,
      updatedAt: '2026-11-13T00:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 2,
    });

    const ok = await useCareerStore.getState().applyWorldEdit((draft) => {
      draft.clubs['club:eng-arsenal'].name = 'Edited Arsenal';
      draft.clubs['club:eng-arsenal'].logo = 'data:image/png;base64,edited';
    });

    expect(ok).toBe(true);
    expect(initial.clubs['club:eng-arsenal'].name).toBe('Arsenal');
    expect(useCareerStore.getState().career?.clubs['club:eng-arsenal'].name).toBe('Edited Arsenal');
    expect(useCareerStore.getState().career?.clubs['club:eng-arsenal'].logo).toBe('data:image/png;base64,edited');
    expect(useCareerStore.getState().career?.updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
    expect(useCareerStore.getState().error).toBeNull();
    expect(saveWorld).toHaveBeenCalledWith(
      'world-edit',
      'Editable World',
      expect.objectContaining({
        clubs: expect.objectContaining({
          'club:eng-arsenal': expect.objectContaining({ name: 'Edited Arsenal' }),
        }),
      }),
    );
    expect(syncState).toHaveBeenCalledWith(toWorkerState(useCareerStore.getState().career!));
    await vi.waitFor(() => {
      expect(enqueueWorldSync).toHaveBeenCalledWith('world-edit');
    });
  });

  it('requires a loaded career and currentWorldId', async () => {
    useCareerStore.setState({ career: null, currentWorldId: null, status: 'ready' });
    const okNoCareer = await useCareerStore.getState().applyWorldEdit(() => {});
    expect(okNoCareer).toBe(false);
    expect(useCareerStore.getState().error).toBeTruthy();
    expect(saveWorld).not.toHaveBeenCalled();

    useCareerStore.setState({ career: makeGameState(), currentWorldId: null, status: 'ready', error: null });
    const okNoWorld = await useCareerStore.getState().applyWorldEdit(() => {});
    expect(okNoWorld).toBe(false);
    expect(useCareerStore.getState().error).toBeTruthy();
    expect(saveWorld).not.toHaveBeenCalled();
  });

  it('refuses to run while status is simulating or loading', async () => {
    const initial = makeGameState();
    for (const busyStatus of ['simulating', 'loading'] as const) {
      useCareerStore.setState({
        career: initial,
        status: busyStatus,
        currentWorldId: 'world-busy',
        currentWorldName: 'Busy World',
        error: null,
      });

      const ok = await useCareerStore.getState().applyWorldEdit((draft) => {
        draft.clubs['club:eng-arsenal'].name = 'Should Not Apply';
      });

      expect(ok).toBe(false);
      expect(useCareerStore.getState().career).toBe(initial);
      expect(useCareerStore.getState().career?.clubs['club:eng-arsenal'].name).toBe('Arsenal');
      expect(useCareerStore.getState().error).toBeTruthy();
      expect(saveWorld).not.toHaveBeenCalled();
      expect(syncState).not.toHaveBeenCalled();
    }
  });

  it('keeps previous career and sets error when edit, integrity check, or save fails', async () => {
    const initial = makeValidState();
    useCareerStore.setState({
      career: initial,
      status: 'ready',
      currentWorldId: 'world-fail',
      currentWorldName: 'Fail World',
      error: null,
    });

    const okThrow = await useCareerStore.getState().applyWorldEdit(() => {
      throw new Error('Edit failed');
    });
    expect(okThrow).toBe(false);
    expect(useCareerStore.getState().career).toBe(initial);
    expect(useCareerStore.getState().error).toBe('Edit failed');
    expect(saveWorld).not.toHaveBeenCalled();

    const okIntegrity = await useCareerStore.getState().applyWorldEdit((draft) => {
      draft.clubs['club:eng-arsenal'].competitionId = 'competition:does-not-exist';
    });
    expect(okIntegrity).toBe(false);
    expect(useCareerStore.getState().career).toBe(initial);
    expect(useCareerStore.getState().error).toBeTruthy();
    expect(saveWorld).not.toHaveBeenCalled();

    saveWorld.mockRejectedValueOnce(new Error('IndexedDB write failed'));
    const okSaveFail = await useCareerStore.getState().applyWorldEdit((draft) => {
      draft.clubs['club:eng-arsenal'].name = 'Unsaved Edit';
    });
    expect(okSaveFail).toBe(false);
    expect(useCareerStore.getState().career).toBe(initial);
    expect(useCareerStore.getState().career?.clubs['club:eng-arsenal'].name).toBe('Arsenal');
    expect(useCareerStore.getState().error).toBe('IndexedDB write failed');
    expect(syncState).not.toHaveBeenCalled();
  });
});
