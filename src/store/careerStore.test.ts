import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldTemplate } from '../domain/types';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../test/fixtures';
import { mergeWorkerState, toWorkerState, useCareerStore } from './careerStore';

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
const saveWorldTemplate = vi.fn();
const loadWorldTemplate = vi.fn();
const hasCustomWorldTemplate = vi.fn();
const deleteWorldTemplate = vi.fn();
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
  saveWorldTemplate: (...args: unknown[]) => saveWorldTemplate(...args),
  loadWorldTemplate: (...args: unknown[]) => loadWorldTemplate(...args),
  hasCustomWorldTemplate: (...args: unknown[]) => hasCustomWorldTemplate(...args),
  deleteWorldTemplate: (...args: unknown[]) => deleteWorldTemplate(...args),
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
  loadWorld.mockReset();
  deleteWorld.mockReset();
  getActiveWorldId.mockReset();
  setActiveWorldId.mockReset();
  saveWorldTemplate.mockReset();
  loadWorldTemplate.mockReset();
  hasCustomWorldTemplate.mockReset();
  deleteWorldTemplate.mockReset();
  loadWorldTemplate.mockResolvedValue(null);
  hasCustomWorldTemplate.mockResolvedValue(false);
  setWorldCreatedBy.mockReset();
  enqueueWorldSync.mockReset();
  syncWorld.mockReset();
  authUser = null;
  useCareerStore.setState({
    career: null,
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    currentWorldId: null,
    currentWorldName: '',
    savedWorlds: [],
    worldTemplate: null,
    hasCustomTemplate: false,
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

    await useCareerStore.getState().exitToCareerHub();
    expect(useCareerStore.getState().currentWorldId).toBeNull();
    expect(useCareerStore.getState().career).toBeNull();
  });

  it('imports a career as a new saved world without overwriting the current one', async () => {
    const existing = makeGameState({ seed: 'phone-seed' });
    const imported = makeGameState({ seed: 'pc-seed' });
    useCareerStore.setState({
      career: existing,
      currentWorldId: 'world-phone',
      currentWorldName: 'Phone World',
    });
    saveWorld.mockResolvedValue({
      id: 'world-imported',
      name: 'PC World',
      seed: 'pc-seed',
      updatedAt: '2026-11-24T12:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 20,
    });
    listSavedWorlds.mockResolvedValue([{
      id: 'world-imported',
      name: 'PC World',
      seed: 'pc-seed',
      updatedAt: '2026-11-24T12:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 20,
    }]);

    const ok = await useCareerStore.getState().importWorld('PC World', imported);

    expect(ok).toBe(true);
    const [worldId, worldName] = saveWorld.mock.calls[0];
    expect(worldId).not.toBe('world-phone');
    expect(worldName).toBe('PC World');
    expect(saveWorld.mock.calls[0][2]).toMatchObject({ seed: 'pc-seed' });
    expect(syncState).toHaveBeenCalled();
    expect(useCareerStore.getState().currentWorldId).toBe(worldId);
    expect(useCareerStore.getState().currentWorldName).toBe('PC World');
    expect(useCareerStore.getState().career?.seed).toBe('pc-seed');
    expect(useCareerStore.getState().savedWorlds).toHaveLength(1);
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('keeps the current world when the imported world cannot be saved', async () => {
    const existing = makeGameState({ seed: 'phone-seed' });
    useCareerStore.setState({
      career: existing,
      currentWorldId: 'world-phone',
      currentWorldName: 'Phone World',
    });
    saveWorld.mockRejectedValue(new Error('quota exceeded'));

    const ok = await useCareerStore.getState().importWorld('PC World', makeGameState({ seed: 'pc-seed' }));

    expect(ok).toBe(false);
    expect(useCareerStore.getState().currentWorldId).toBe('world-phone');
    expect(useCareerStore.getState().currentWorldName).toBe('Phone World');
    expect(useCareerStore.getState().career).toBe(existing);
    expect(useCareerStore.getState().error).toMatch(/quota exceeded/i);
    expect(useCareerStore.getState().status).toBe('ready');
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

    await useCareerStore.getState().exitToCareerHub();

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
    let calls = 0;
    request.mockImplementation((command, onProgress) => {
      calls += 1;
      const weeks = (command as { weeks: number }).weeks;
      onProgress?.({
        id: 1,
        type: 'progress',
        currentStep: weeks,
        totalSteps: weeks,
        currentWeek: 1,
        phase: 'regular',
        label: `Week ${weeks}/34`,
      });
      if (calls === 2) {
        expect(useCareerStore.getState().simulationProgress).toEqual({
          current: 5,
          total: 5,
          label: 'Week 1/34',
        });
      }
      return Promise.resolve({ id: 1, ok: true, state: finalState });
    });

    await useCareerStore.getState().simulateWeeks(5, false);

    // Large batches are split into 4-week chunks so no single delta carries
    // a whole season of matches across the worker boundary.
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(
      1,
      { type: 'simulate-weeks', weeks: 4, includeOffseason: false },
      expect.any(Function),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      { type: 'simulate-weeks', weeks: 1, includeOffseason: false },
      expect.any(Function),
    );
    expect(saveWorld).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => {
      expect(enqueueWorldSync).toHaveBeenCalledWith('world-batch');
    });
    expect(useCareerStore.getState().career?.seasons[0].currentWeek).toBe(6);
    expect(useCareerStore.getState().simulationProgress).toBeNull();
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('continues chunked batches across the mid-season window when crossMidseason is set', async () => {
    const initialState = makeGameState({
      seasons: [makeSeason({ currentWeek: 10 })],
    });
    const midseasonState = makeGameState({
      seasons: [makeSeason({ currentWeek: 17, phase: 'midseason', midseasonWeek: 0 })],
    });
    const afterState = makeGameState({
      seasons: [makeSeason({ currentWeek: 19, phase: 'regular' })],
    });

    useCareerStore.setState({
      career: initialState,
      currentWorldId: 'world-cross',
      currentWorldName: 'Cross World',
    });

    saveWorld.mockResolvedValue(undefined);
    let calls = 0;
    request.mockImplementation((command, onProgress) => {
      calls += 1;
      const weeks = (command as { weeks: number }).weeks;
      onProgress?.({
        id: 1,
        type: 'progress',
        currentStep: weeks,
        totalSteps: weeks,
        currentWeek: 17,
        phase: calls === 1 ? 'midseason' : 'regular',
        label: calls === 1 ? 'Mid-season window open' : 'Week 19/34',
      });
      return Promise.resolve({ id: 1, ok: true, state: calls === 1 ? midseasonState : afterState });
    });

    await useCareerStore.getState().simulateWeeks(5, false, true);

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(
      1,
      { type: 'simulate-weeks', weeks: 4, includeOffseason: false, crossMidseason: true },
      expect.any(Function),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      { type: 'simulate-weeks', weeks: 1, includeOffseason: false, crossMidseason: true },
      expect.any(Function),
    );
    expect(useCareerStore.getState().career?.seasons[0].currentWeek).toBe(19);
  });

  it('forwards compact simulation delta to saveWorld when returned by simulation client', async () => {
    const initialState = makeGameState({ seasons: [makeSeason({ currentWeek: 1 })] });
    const nextState = makeGameState({ seasons: [makeSeason({ currentWeek: 2 })] });
    const fakeDelta = { seasonId: 'season:2025-26', currentWeek: 2 };

    useCareerStore.setState({
      career: initialState,
      currentWorldId: 'world-delta',
      currentWorldName: 'Delta World',
    });

    saveWorld.mockResolvedValue(undefined);
    request.mockResolvedValue({ id: 1, ok: true, state: nextState, delta: fakeDelta });

    await useCareerStore.getState().simulateWeeks(1, false);

    expect(saveWorld).toHaveBeenCalledWith('world-delta', 'Delta World', nextState, fakeDelta);
  });
});

describe('initWelcome and global world template', () => {
  function makeValidTemplate(updatedAt = '2026-01-01T00:00:00.000Z'): WorldTemplate {
    const country = makeCountry({ id: 'country:eng' });
    const competition = makeCompetition({ id: 'competition:eng-premier-league', teamCount: 1, tier: 1, type: 'league' });
    const club = makeClub({ id: 'club:eng-arsenal', competitionId: competition.id, countryId: country.id });
    return {
      schemaVersion: 1,
      updatedAt,
      countries: { [country.id]: country },
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
    };
  }

  it('initWelcome loads only world summaries and active pointer without loading full GameState', async () => {
    listSavedWorlds.mockResolvedValue([
      {
        id: 'world-1',
        name: 'Premier League',
        seed: 'pl-seed',
        updatedAt: '2026-11-12T12:00:00.000Z',
        seasonYear: 2025,
        currentWeek: 5,
        clubCount: 20,
      },
      {
        id: 'world-2',
        name: 'La Liga',
        seed: 'll-seed',
        updatedAt: '2026-11-11T12:00:00.000Z',
        seasonYear: 2025,
        currentWeek: 2,
        clubCount: 20,
      },
    ]);
    getActiveWorldId.mockResolvedValue('world-2');
    hasCustomWorldTemplate.mockResolvedValue(true);

    await useCareerStore.getState().initWelcome();

    expect(loadWorld).not.toHaveBeenCalled();
    expect(loadCareer).not.toHaveBeenCalled();
    expect(syncState).not.toHaveBeenCalled();
    expect(useCareerStore.getState().career).toBeNull();
    expect(useCareerStore.getState().savedWorlds).toHaveLength(2);
    expect(useCareerStore.getState().currentWorldId).toBe('world-2');
    expect(useCareerStore.getState().currentWorldName).toBe('La Liga');
    expect(useCareerStore.getState().hasCustomTemplate).toBe(true);
    expect(useCareerStore.getState().status).toBe('ready');
  });

  it('applyTemplateEdit updates and persists the global template without touching existing career', async () => {
    const existingCareer = makeGameState({ seed: 'existing-save' });
    const initialTemplate = makeValidTemplate();
    useCareerStore.setState({
      career: existingCareer,
      currentWorldId: 'world-existing',
      currentWorldName: 'Old Save',
      worldTemplate: initialTemplate,
      hasCustomTemplate: false,
    });
    saveWorldTemplate.mockImplementation(async (t: WorldTemplate) => ({
      ...t,
      updatedAt: '2026-11-20T12:00:00.000Z',
    }));

    const ok = await useCareerStore.getState().applyTemplateEdit((draft) => {
      draft.clubs['club:eng-arsenal'].name = 'Global Edited Arsenal';
    });

    expect(ok).toBe(true);
    expect(initialTemplate.clubs['club:eng-arsenal'].name).toBe('Arsenal');
    expect(useCareerStore.getState().worldTemplate?.clubs['club:eng-arsenal'].name).toBe('Global Edited Arsenal');
    expect(useCareerStore.getState().hasCustomTemplate).toBe(true);
    // Existing saved career stays completely untouched
    expect(useCareerStore.getState().career).toBe(existingCareer);
  });

  it('clones career, applies edit, validates, saves, syncs worker, and commits', async () => {
    const initial = makeValidState('2026-01-01T00:00:00.000Z');
    useCareerStore.setState({
      career: initial,
      status: 'ready',
      currentWorldId: 'world-edit',
      currentWorldName: 'Editable World',
      error: null,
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
    expect(syncState).not.toHaveBeenCalled();
  });

  it('refuses to run while status is simulating or loading', async () => {
    const initial = makeValidState();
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

  it('resetGlobalTemplate deletes stored custom template and restores default data', async () => {
    const customTemplate = makeValidTemplate();
    customTemplate.clubs['club:eng-arsenal'].name = 'Edited';
    useCareerStore.setState({
      worldTemplate: customTemplate,
      hasCustomTemplate: true,
    });
    deleteWorldTemplate.mockResolvedValue(undefined);

    const ok = await useCareerStore.getState().resetGlobalTemplate();

    expect(ok).toBe(true);
    expect(deleteWorldTemplate).toHaveBeenCalledTimes(1);
    expect(useCareerStore.getState().hasCustomTemplate).toBe(false);
    expect(Object.keys(useCareerStore.getState().worldTemplate?.clubs ?? {})).toHaveLength(3271);
  });

  it('createNamedCareer passes the saved global world template to new-game when customized', async () => {
    const customTemplate = makeValidTemplate();
    customTemplate.clubs['club:eng-arsenal'].name = 'Template Arsenal';
    loadWorldTemplate.mockResolvedValue(customTemplate);

    const createdState = makeGameState({ seed: 'fresh-seed' });
    request.mockResolvedValue({ id: 1, ok: true, state: createdState });
    saveWorld.mockResolvedValue({
      id: 'world-new',
      name: 'Fresh World',
      seed: 'fresh-seed',
      updatedAt: '2026-11-20T12:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 1,
    });
    listSavedWorlds.mockResolvedValue([]);

    await useCareerStore.getState().createNamedCareer('Fresh World', 'fresh-seed');

    expect(request).toHaveBeenCalledWith({
      type: 'new-game',
      seed: 'fresh-seed',
      template: customTemplate,
    });
  });

  it('keeps previous template and sets error when edit or saveWorldTemplate fails', async () => {
    const initial = makeValidTemplate();
    useCareerStore.setState({ worldTemplate: initial, hasCustomTemplate: false, error: null });

    const okThrow = await useCareerStore.getState().applyTemplateEdit(() => {
      throw new Error('Template edit failed');
    });
    expect(okThrow).toBe(false);
    expect(useCareerStore.getState().worldTemplate).toBe(initial);
    expect(useCareerStore.getState().error).toBe('Template edit failed');
    expect(saveWorldTemplate).not.toHaveBeenCalled();

    saveWorldTemplate.mockRejectedValueOnce(new Error('IndexedDB write failed'));
    const okSaveFail = await useCareerStore.getState().applyTemplateEdit((draft) => {
      draft.clubs['club:eng-arsenal'].name = 'Unsaved';
    });
    expect(okSaveFail).toBe(false);
    expect(useCareerStore.getState().worldTemplate).toBe(initial);
    expect(useCareerStore.getState().error).toBe('IndexedDB write failed');
  });
});
