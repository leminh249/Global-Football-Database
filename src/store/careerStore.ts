import { create } from 'zustand';
import type { GameState, WorldTemplate } from '../domain/types';
import { archivePastSeasons, currentSeason } from '../domain/selectors';
import type { SimulationClient } from '../lib/simulationClient';
import { normalizeCareerDisplayNames } from '../lib/personNames';
import type { SavedWorldSummary } from '../lib/storage';
import type { SimulationDelta } from '../sim/delta';
import type { SimulationCommand } from '../sim/workerProtocol';
import { loadWorldForBrowser as loadWorld } from '../lib/worldLoader';

// Heavy modules (storage/schema/sim engine) are imported lazily inside the
// async actions below so the welcome screen does not pay their module-graph
// cost on first load.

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
  worldTemplate: WorldTemplate | null;
  hasCustomTemplate: boolean;
  init(): Promise<void>;
  initWelcome(): Promise<void>;
  createCareer(seed: string): Promise<boolean>;
  createNamedCareer(name: string, seed: string): Promise<boolean>;
  importWorld(name: string, career: GameState): Promise<boolean>;
  applyWorldEdit(edit: (draft: GameState) => void): Promise<boolean>;
  loadNamedCareer(worldId: string): Promise<boolean>;
  deleteSavedCareer(worldId: string): Promise<void>;
  refreshSavedWorlds(): Promise<void>;
  exitToCareerHub(): Promise<void>;
  advanceWeek(): Promise<void>;
  advanceOffseasonWeek(): Promise<void>;
  startNextSeason(): Promise<void>;
  simulateWeeks(weeks: number, includeOffseason?: boolean, crossMidseason?: boolean): Promise<void>;
  replaceCareer(career: GameState): Promise<void>;
  loadGlobalTemplate(): Promise<WorldTemplate>;
  applyTemplateEdit(edit: (draft: WorldTemplate) => void): Promise<boolean>;
  resetGlobalTemplate(): Promise<boolean>;
  clearCareer(): Promise<void>;
  dismissError(): void;
}

const SAVE_WARNING = 'Career updated in memory but could not be saved. Export it now.';

// One worker round-trip per chunk keeps a single delta from carrying a whole
// season of new matches across the worker boundary at once.
const SIMULATE_CHUNK_WEEKS = 4;

export function toWorkerState(career: GameState): GameState {
  return { ...career, seasons: [currentSeason(career)] };
}

export function mergeWorkerState(career: GameState, workerState: GameState): GameState {
  const workerIds = new Set(workerState.seasons.map((season) => season.id));
  const history = career.seasons.filter((season) => !workerIds.has(season.id));
  return { ...workerState, seasons: [...history, ...workerState.seasons] };
}

let simulationClient: Promise<SimulationClient> | null = null;

async function getSimulationClient(): Promise<SimulationClient> {
  simulationClient ??= import('../lib/simulationClient').then((m) => m.createSimulationClient());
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
    options: {
      worldId?: string;
      worldName?: string;
      creatorUserId?: string;
      delta?: SimulationDelta;
    } = {},
  ): Promise<void> => {
    const { saveCareer, saveWorld, setWorldCreatedBy, listSavedWorlds } = await import('../lib/storage');
    const { useCloudStore } = await import('./cloudStore');
    const worldId = options.worldId ?? get().currentWorldId ?? newWorldId();
    if (!worldId) {
      await saveCareer(state);
      return;
    }
    const isNewWorld = get().currentWorldId !== worldId;
    const worldName = options.worldName ?? (isNewWorld ? 'New World' : get().currentWorldName || 'New World');
    if (isNewWorld) set({ currentWorldId: worldId, currentWorldName: worldName });
    await (options.delta
      ? saveWorld(worldId, worldName, state, options.delta)
      : saveWorld(worldId, worldName, state));
    if (options.creatorUserId) await setWorldCreatedBy(worldId, options.creatorUserId);
    if (isNewWorld) set({ savedWorlds: await listSavedWorlds() });
    void useCloudStore.getState().enqueueWorldSync(worldId);
  };

  const createWorldCareer = async (name: string, seed: string): Promise<boolean> => {
    const trimmedSeed = seed.trim();
    if (!trimmedSeed) {
      set({ error: 'Enter a seed to create a career' });
      return false;
    }
    const worldName = name.trim() || 'New World';
    const worldId = newWorldId();

    set({ status: 'simulating', error: null });

    try {
      const { loadWorldTemplate, listSavedWorlds } = await import('../lib/storage');
      const { useAuthStore } = await import('./authStore');
      const { useCloudStore } = await import('./cloudStore');
      const template = await loadWorldTemplate();
      const response = await (await getSimulationClient()).request(
        template
          ? { type: 'new-game', seed: trimmedSeed, template }
          : { type: 'new-game', seed: trimmedSeed },
      );
      if (!response.ok) {
        set({ status: 'ready', error: response.error });
        return false;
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
      return true;
    } catch (error) {
      set({ status: 'ready', error: errorMessage(error) });
      return false;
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
      const response = await (await getSimulationClient()).request(command(career));
      if (!response.ok) {
        set({ status: 'ready', error: response.error });
        return;
      }

      const next = mergeWorkerState(career, response.state);
      set({ career: next });

      try {
        await persistWorld(next, { delta: response.delta });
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
    worldTemplate: null,
    hasCustomTemplate: false,

    async initWelcome() {
      try {
        const { listSavedWorlds, getActiveWorldId, hasCustomWorldTemplate } = await import('../lib/storage');
        const [worlds, activeId, customTemplate] = await Promise.all([
          listSavedWorlds(),
          getActiveWorldId(),
          hasCustomWorldTemplate(),
        ]);
        const current = get();
        const targetId = activeId || (worlds.length > 0 ? worlds[0].id : null);
        const targetWorld = targetId ? worlds.find((w) => w.id === targetId) : undefined;
        set({
          savedWorlds: worlds,
          hasCustomTemplate: customTemplate,
          ...(current.career
            ? {}
            : {
                currentWorldId: targetWorld?.id ?? null,
                currentWorldName: targetWorld?.name ?? '',
              }),
          status: current.status === 'loading' ? 'ready' : current.status,
        });
      } catch (error) {
        set({
          savedWorlds: [],
          status: 'ready',
          error: errorMessage(error),
        });
      }
    },

    async init() {
      // If a career is already active in memory, keep it and refresh saved worlds list
      if (get().career) {
        try {
          const { listSavedWorlds } = await import('../lib/storage');
          const worlds = await listSavedWorlds();
          set({ savedWorlds: worlds });
        } catch {
          // ignore background listing error
        }
        return;
      }

      set({ status: 'loading', error: null });
      try {
        const { listSavedWorlds, getActiveWorldId, loadCareer } = await import('../lib/storage');
        const { ensureInternationalState } = await import('../sim/international');
        const worlds = await listSavedWorlds();
        const activeId = await getActiveWorldId();
        const targetWorldId = activeId || (worlds.length > 0 ? worlds[0].id : null);
        if (targetWorldId) {
          const activeRecord = await loadWorld(targetWorldId);
          if (activeRecord) {
            (await getSimulationClient()).syncState(toWorkerState(activeRecord.record.state));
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
        ensureInternationalState(loaded.career);
        (await getSimulationClient()).syncState(toWorkerState(loaded.career));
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
      return createWorldCareer('New World', seed);
    },

    async createNamedCareer(name, seed) {
      return createWorldCareer(name, seed);
    },

    async importWorld(name, career) {
      const worldName = name.trim() || 'Imported world';
      const worldId = newWorldId();
      set({ status: 'simulating', error: null });
      try {
        const { saveWorld, setWorldCreatedBy, listSavedWorlds } = await import('../lib/storage');
        const { registerInternationalCompetitions } = await import('../sim/international');
        const { useAuthStore } = await import('./authStore');
        const { useCloudStore } = await import('./cloudStore');
        const normalized = normalizeCareerDisplayNames(career);
        archivePastSeasons(normalized);
        if (normalized.nationalTeams && Object.keys(normalized.nationalTeams).length > 0) {
          registerInternationalCompetitions(normalized);
        }
        const user = useAuthStore.getState().user;
        await saveWorld(worldId, worldName, normalized);
        if (user) await setWorldCreatedBy(worldId, user.id);
        (await getSimulationClient()).syncState(toWorkerState(normalized));
        const worlds = await listSavedWorlds();
        set({
          career: normalized,
          currentWorldId: worldId,
          currentWorldName: worldName,
          savedWorlds: worlds,
          status: 'ready',
          error: null,
          restoredFromBackup: false,
        });
        void useCloudStore.getState().enqueueWorldSync(worldId);
        if (user) void useCloudStore.getState().syncWorld(worldId, { allowUnlinked: true });
        return true;
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
        return false;
      }
    },

    async loadNamedCareer(worldId) {
      set({ status: 'loading', error: null });
      try {
        const { listSavedWorlds } = await import('../lib/storage');
        const result = await loadWorld(worldId);
        if (!result) {
          set({ status: 'error', error: 'Could not load world' });
          return false;
        }
        const worlds = await listSavedWorlds();
        (await getSimulationClient()).syncState(toWorkerState(result.record.state));
        set({
          career: result.record.state,
          currentWorldId: result.record.id,
          currentWorldName: result.record.name,
          savedWorlds: worlds,
          status: 'ready',
          restoredFromBackup: result.restoredFromBackup,
        });
        return true;
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
        return false;
      }
    },

    async deleteSavedCareer(worldId) {
      try {
        const { deleteWorld, listSavedWorlds } = await import('../lib/storage');
        await deleteWorld(worldId);
        const worlds = await listSavedWorlds();
        const isCurrent = get().currentWorldId === worldId;
        const clearActive = isCurrent || worlds.length === 0;
        const nextWorld = worlds[0];
        set({
          savedWorlds: worlds,
          ...(clearActive
            ? {
                career: null,
                currentWorldId: nextWorld?.id ?? null,
                currentWorldName: nextWorld?.name ?? '',
              }
            : {}),
          status: 'ready',
          error: null,
        });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async refreshSavedWorlds() {
      try {
        const { listSavedWorlds } = await import('../lib/storage');
        const worlds = await listSavedWorlds();
        set({ savedWorlds: worlds });
      } catch {
        // Ignored
      }
    },

    async exitToCareerHub() {
      const career = get().career;
      if (career) await persistWorld(career).catch(() => undefined);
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

    async simulateWeeks(weeks, includeOffseason, crossMidseason) {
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

      let latest = career;
      let consumed = 0;
      try {
        const client = await getSimulationClient();
        while (consumed < targetWeeks) {
          const phaseBeforeChunk = currentSeason(latest).phase;
          const chunkWeeks = Math.min(SIMULATE_CHUNK_WEEKS, targetWeeks - consumed);
          let chunkConsumed = 0;
          const response = await client.request(
            {
              type: 'simulate-weeks',
              weeks: chunkWeeks,
              includeOffseason: Boolean(includeOffseason),
              ...(crossMidseason ? { crossMidseason: true } : {}),
            },
            (progress) => {
              chunkConsumed = Math.max(chunkConsumed, progress.currentStep);
              set({
                simulationProgress: {
                  current: consumed + progress.currentStep,
                  total: targetWeeks,
                  label: progress.label,
                },
              });
            },
          );

          if (!response.ok) {
            set({ status: 'ready', simulationProgress: null, error: response.error });
            return;
          }

          const next = mergeWorkerState(latest, response.state);
          latest = next;
          set({ career: next });

          try {
            await persistWorld(next, { delta: response.delta });
          } catch {
            set({ status: 'ready', simulationProgress: null, error: SAVE_WARNING });
            return;
          }

          consumed += chunkConsumed;
          // The worker stops short only at a phase boundary the caller did
          // not ask to cross; a single-shot request would stop there too.
          if (chunkConsumed < chunkWeeks) break;
          // Never continue a chunked batch across the mid-season window:
          // entering it (or finishing it) ends this simulate request, so
          // week 18 waits for an explicit advance after the window. Full-season
          // batches (crossMidseason) are the exception and run straight through.
          if (!crossMidseason && (phaseBeforeChunk === 'midseason' || currentSeason(next).phase === 'midseason')) break;
        }
        set({ status: 'ready', simulationProgress: null, error: null });
      } catch (error) {
        set({ status: 'ready', simulationProgress: null, error: errorMessage(error) });
      }
    },

    async replaceCareer(career) {
      set({ status: 'simulating', error: null });
      try {
        const { registerInternationalCompetitions } = await import('../sim/international');
        const { useAuthStore } = await import('./authStore');
        const { useCloudStore } = await import('./cloudStore');
        const normalized = normalizeCareerDisplayNames(career);
        archivePastSeasons(normalized);
        if (normalized.nationalTeams && Object.keys(normalized.nationalTeams).length > 0) {
          registerInternationalCompetitions(normalized);
        }
        const worldId = get().currentWorldId ?? newWorldId();
        const user = useAuthStore.getState().user;
        await persistWorld(normalized, { worldId, creatorUserId: user?.id });
        (await getSimulationClient()).syncState(toWorkerState(normalized));
        if (user) void useCloudStore.getState().syncWorld(worldId, { allowUnlinked: true });
        set({ career: normalized, status: 'ready', error: null, restoredFromBackup: false });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async loadGlobalTemplate() {
      const { loadWorldTemplate } = await import('../lib/storage');
      const stored = await loadWorldTemplate();
      if (stored) {
        set({ worldTemplate: stored, hasCustomTemplate: true, error: null });
        return stored;
      }
      const { createDefaultWorldTemplate } = await import('../sim/worldTemplate');
      const fresh = createDefaultWorldTemplate();
      set({ worldTemplate: fresh, hasCustomTemplate: false, error: null });
      return fresh;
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
        const { assertReferentialIntegrity } = await import('../domain/schema');
        assertReferentialIntegrity(next);
        await persistWorld(next);
        (await getSimulationClient()).syncState(toWorkerState(next));
        set({ career: next, status: 'ready', error: null });
        return true;
      } catch (error) {
        set({ error: errorMessage(error) });
        return false;
      }
    },

    async applyTemplateEdit(edit) {
      try {
        const { saveWorldTemplate } = await import('../lib/storage');
        const base = get().worldTemplate ?? (await get().loadGlobalTemplate());
        const next = structuredClone(base);
        edit(next);
        const saved = await saveWorldTemplate(next);
        set({ worldTemplate: saved, hasCustomTemplate: true, error: null });
        return true;
      } catch (error) {
        set({ error: errorMessage(error) });
        return false;
      }
    },

    async resetGlobalTemplate() {
      try {
        const { deleteWorldTemplate } = await import('../lib/storage');
        await deleteWorldTemplate();
        const { createDefaultWorldTemplate } = await import('../sim/worldTemplate');
        const fresh = createDefaultWorldTemplate();
        set({ worldTemplate: fresh, hasCustomTemplate: false, error: null });
        return true;
      } catch (error) {
        set({ error: errorMessage(error) });
        return false;
      }
    },

    async clearCareer() {
      try {
        const { clearCareer: clearStoredCareer } = await import('../lib/storage');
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
