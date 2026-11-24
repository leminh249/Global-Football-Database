import { create } from 'zustand';
import { assertReferentialIntegrity } from '../domain/schema';
import type { GameState } from '../domain/types';
import { currentSeason } from '../domain/selectors';
import { createSimulationClient, type SimulationClient } from '../lib/simulationClient';
import { normalizeCareerDisplayNames } from '../lib/personNames';
import {
  clearCareer as clearStoredCareer,
  deleteWorld,
  getActiveWorldId,
  listSavedWorlds,
  loadCareer,
  loadWorld,
  saveCareer,
  saveWorld,
  setWorldCreatedBy,
  type SavedWorldSummary,
} from '../lib/storage';
import type { SimulationCommand } from '../sim/workerProtocol';
import { useAuthStore } from './authStore';
import { useCloudStore } from './cloudStore';

export type CareerStatus = 'loading' | 'ready' | 'simulating' | 'error';

export interface SimulationProgress {
  current: number;
  total: number;
  label: string;
}

export interface CareerStore {
  career: GameState | null;
  status: CareerStatus;
  simulationProgress: SimulationProgress | null;
  error: string | null;
  restoredFromBackup: boolean;
  currentWorldId: string | null;
  currentWorldName: string;
  savedWorlds: SavedWorldSummary[];
  init(): Promise<void>;
  createCareer(seed: string): Promise<void>;
  createNamedCareer(name: string, seed: string): Promise<void>;
  loadNamedCareer(worldId: string): Promise<void>;
  deleteSavedCareer(worldId: string): Promise<void>;
  refreshSavedWorlds(): Promise<void>;
  exitToCareerHub(): void;
  advanceWeek(): Promise<void>;
  advanceOffseasonWeek(): Promise<void>;
  startNextSeason(): Promise<void>;
  simulateWeeks(weeks: number, includeOffseason?: boolean): Promise<void>;
  replaceCareer(career: GameState): Promise<void>;
  applyWorldEdit(edit: (draft: GameState) => void): Promise<boolean>;
  clearCareer(): Promise<void>;
  dismissError(): void;
}

const SAVE_WARNING = 'Career updated in memory but could not be saved. Export it now.';

export function toWorkerState(career: GameState): GameState {
  return { ...career, seasons: [currentSeason(career)] };
}

export function mergeWorkerState(career: GameState, workerState: GameState): GameState {
  const workerIds = new Set(workerState.seasons.map((season) => season.id));
  const history = career.seasons.filter((season) => !workerIds.has(season.id));
  return { ...workerState, seasons: [...history, ...workerState.seasons] };
}

let simulationClient: SimulationClient | null = null;

function getSimulationClient(): SimulationClient {
  if (!simulationClient) simulationClient = createSimulationClient();
  return simulationClient;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function newWorldId(): string {
  return `world:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
}

export const useCareerStore = create<CareerStore>((set, get) => {
  const persistWorld = async (
    state: GameState,
    options: { worldId?: string; worldName?: string; creatorUserId?: string } = {},
  ): Promise<void> => {
    const worldId = options.worldId ?? get().currentWorldId ?? newWorldId();
    if (!worldId) {
      await saveCareer(state);
      return;
    }
    const isNewWorld = get().currentWorldId !== worldId;
    const worldName = options.worldName ?? (isNewWorld ? 'New World' : get().currentWorldName || 'New World');
    if (isNewWorld) set({ currentWorldId: worldId, currentWorldName: worldName });
    await saveWorld(worldId, worldName, state);
    if (options.creatorUserId) await setWorldCreatedBy(worldId, options.creatorUserId);
    if (isNewWorld) set({ savedWorlds: await listSavedWorlds() });
    void useCloudStore.getState().enqueueWorldSync(worldId);
  };

  const createWorldCareer = async (name: string, seed: string): Promise<void> => {
    const trimmedSeed = seed.trim();
    if (!trimmedSeed) {
      set({ error: 'Enter a seed to create a career' });
      return;
    }
    const worldName = name.trim() || 'New World';
    const worldId = newWorldId();

    set({ status: 'simulating', error: null });

    try {
      const response = await getSimulationClient().request({ type: 'new-game', seed: trimmedSeed });
      if (!response.ok) {
        set({ status: 'ready', error: response.error });
        return;
      }

      set({
        career: response.state,
        currentWorldId: worldId,
        currentWorldName: worldName,
        restoredFromBackup: false,
      });

      try {
        const user = useAuthStore.getState().user;
        await persistWorld(response.state, {
          worldId,
          worldName,
          creatorUserId: user?.id,
        });
        set({ savedWorlds: await listSavedWorlds(), status: 'ready', error: null });
        if (user) void useCloudStore.getState().syncWorld(worldId, { allowUnlinked: true });
      } catch {
        set({ status: 'ready', error: SAVE_WARNING });
      }
    } catch (error) {
      set({ status: 'ready', error: errorMessage(error) });
    }
  };

  const runCommand = async (command: (career: GameState) => SimulationCommand): Promise<void> => {
    const career = get().career;
    if (!career) {
      set({ error: 'Create or import a career first' });
      return;
    }

    set({ status: 'simulating', error: null });

    try {
      const response = await getSimulationClient().request(command(career));
      if (!response.ok) {
        set({ status: 'ready', error: response.error });
        return;
      }

      const next = mergeWorkerState(career, response.state);
      set({ career: next });

      try {
        await persistWorld(next);
        set({ status: 'ready', error: null });
      } catch {
        set({ status: 'ready', error: SAVE_WARNING });
      }
    } catch (error) {
      set({ status: 'ready', error: errorMessage(error) });
    }
  };

  return {
    career: null,
    status: 'ready',
    simulationProgress: null,
    error: null,
    restoredFromBackup: false,
    currentWorldId: null,
    currentWorldName: '',
    savedWorlds: [],

    async init() {
      // If a career is already active in memory, keep it and refresh saved worlds list
      if (get().career) {
        try {
          const worlds = await listSavedWorlds();
          set({ savedWorlds: worlds });
        } catch {
          // ignore background listing error
        }
        return;
      }

      set({ status: 'loading', error: null });
      try {
        const worlds = await listSavedWorlds();
        const activeId = await getActiveWorldId();
        const targetWorldId = activeId || (worlds.length > 0 ? worlds[0].id : null);
        if (targetWorldId) {
          const activeRecord = await loadWorld(targetWorldId);
          if (activeRecord) {
            getSimulationClient().syncState(toWorkerState(activeRecord.record.state));
            set({
              career: activeRecord.record.state,
              currentWorldId: activeRecord.record.id,
              currentWorldName: activeRecord.record.name,
              savedWorlds: worlds,
              status: 'ready',
              restoredFromBackup: activeRecord.restoredFromBackup,
            });
            return;
          }
        }

        const loaded = await loadCareer();
        if (!loaded) {
          const firstWorld = worlds[0];
          set({
            career: null,
            currentWorldId: firstWorld ? firstWorld.id : null,
            currentWorldName: firstWorld ? firstWorld.name : '',
            savedWorlds: worlds,
            status: 'ready',
            restoredFromBackup: false,
          });
          return;
        }

        const worldSummary = worlds[0];
        getSimulationClient().syncState(toWorkerState(loaded.career));
        set({
          career: loaded.career,
          currentWorldId: worldSummary?.id ?? 'legacy-world',
          currentWorldName: worldSummary?.name ?? 'My World',
          savedWorlds: worlds,
          status: 'ready',
          restoredFromBackup: loaded.restoredFromBackup,
        });
      } catch (error) {
        set({
          career: get().career ?? null,
          currentWorldId: get().currentWorldId ?? null,
          currentWorldName: get().currentWorldName ?? '',
          savedWorlds: [],
          status: get().career ? 'ready' : 'error',
          error: errorMessage(error),
          restoredFromBackup: false,
        });
      }
    },

    async createCareer(seed) {
      await createWorldCareer('New World', seed);
    },

    async createNamedCareer(name, seed) {
      await createWorldCareer(name, seed);
    },

    async loadNamedCareer(worldId) {
      set({ status: 'loading', error: null });
      try {
        const result = await loadWorld(worldId);
        if (!result) {
          set({ status: 'error', error: 'Could not load world' });
          return;
        }
        const worlds = await listSavedWorlds();
        getSimulationClient().syncState(toWorkerState(result.record.state));
        set({
          career: result.record.state,
          currentWorldId: result.record.id,
          currentWorldName: result.record.name,
          savedWorlds: worlds,
          status: 'ready',
          restoredFromBackup: result.restoredFromBackup,
        });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async deleteSavedCareer(worldId) {
      try {
        await deleteWorld(worldId);
        const worlds = await listSavedWorlds();
        const isCurrent = get().currentWorldId === worldId;
        set({
          savedWorlds: worlds,
          ...(isCurrent ? { career: null, currentWorldId: null, currentWorldName: '' } : {}),
          status: 'ready',
          error: null,
        });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async refreshSavedWorlds() {
      try {
        const worlds = await listSavedWorlds();
        set({ savedWorlds: worlds });
      } catch {
        // Ignored
      }
    },

    exitToCareerHub() {
      const career = get().career;
      if (career) void persistWorld(career).catch(() => undefined);
      set({ career: null });
    },

    async advanceWeek() {
      await runCommand(() => ({ type: 'advance-week' }));
    },

    async advanceOffseasonWeek() {
      await runCommand(() => ({ type: 'advance-offseason' }));
    },

    async startNextSeason() {
      await runCommand(() => ({ type: 'start-season' }));
    },

    async simulateWeeks(weeks, includeOffseason) {
      const career = get().career;
      if (!career) {
        set({ error: 'Create or import a career first' });
        return;
      }

      const targetWeeks = Math.max(1, Math.floor(weeks));
      set({
        status: 'simulating',
        error: null,
        simulationProgress: {
          current: 0,
          total: targetWeeks,
          label: 'Starting simulation...',
        },
      });

      try {
        const response = await getSimulationClient().request(
          {
            type: 'simulate-weeks',
            weeks: targetWeeks,
            includeOffseason: Boolean(includeOffseason),
          },
          (progress) => {
            set({
              simulationProgress: {
                current: progress.currentStep,
                total: progress.totalSteps,
                label: progress.label,
              },
            });
          },
        );

        if (!response.ok) {
          set({ status: 'ready', simulationProgress: null, error: response.error });
          return;
        }

        const next = mergeWorkerState(career, response.state);
        set({ career: next, simulationProgress: null });

        try {
          await persistWorld(next);
          set({ status: 'ready', error: null });
        } catch {
          set({ status: 'ready', error: SAVE_WARNING });
        }
      } catch (error) {
        set({ status: 'ready', simulationProgress: null, error: errorMessage(error) });
      }
    },

    async replaceCareer(career) {
      set({ status: 'simulating', error: null });
      try {
        const normalized = normalizeCareerDisplayNames(career);
        const worldId = get().currentWorldId ?? newWorldId();
        const user = useAuthStore.getState().user;
        await persistWorld(normalized, { worldId, creatorUserId: user?.id });
        getSimulationClient().syncState(toWorkerState(normalized));
        if (user) void useCloudStore.getState().syncWorld(worldId, { allowUnlinked: true });
        set({ career: normalized, status: 'ready', error: null, restoredFromBackup: false });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async applyWorldEdit(edit) {
      const { career, currentWorldId, status } = get();
      if (!career || !currentWorldId) {
        set({ error: 'Load a world before editing' });
        return false;
      }
      if (status === 'simulating' || status === 'loading') {
        set({ error: 'Cannot edit world while simulation or loading is in progress' });
        return false;
      }

      try {
        const next = structuredClone(career);
        edit(next);
        next.updatedAt = new Date().toISOString();
        assertReferentialIntegrity(next);
        await persistWorld(next);
        getSimulationClient().syncState(toWorkerState(next));
        set({ career: next, status: 'ready', error: null });
        return true;
      } catch (error) {
        set({ error: errorMessage(error) });
        return false;
      }
    },

    async clearCareer() {
      try {
        await clearStoredCareer();
        set({
          career: null,
          currentWorldId: null,
          currentWorldName: '',
          savedWorlds: [],
          status: 'ready',
          error: null,
          restoredFromBackup: false,
        });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    dismissError() {
      set({ error: null });
    },
  };
});
