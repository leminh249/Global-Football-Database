import { create } from 'zustand';
import type { GameState } from '../domain/types';
import { currentSeason } from '../domain/selectors';
import { createSimulationClient, type SimulationClient } from '../lib/simulationClient';
import { clearCareer as clearStoredCareer, loadCareer, saveCareer } from '../lib/storage';
import type { SimulationCommand } from '../sim/workerProtocol';

export type CareerStatus = 'loading' | 'ready' | 'simulating' | 'error';

export interface CareerStore {
  career: GameState | null;
  status: CareerStatus;
  error: string | null;
  restoredFromBackup: boolean;
  init(): Promise<void>;
  createCareer(seed: string): Promise<void>;
  advanceWeek(): Promise<void>;
  advanceOffseasonWeek(): Promise<void>;
  startNextSeason(): Promise<void>;
  replaceCareer(career: GameState): Promise<void>;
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

export const useCareerStore = create<CareerStore>((set, get) => {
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
        await saveCareer(next);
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
    error: null,
    restoredFromBackup: false,

    async init() {
      set({ status: 'loading', error: null });
      try {
        const loaded = await loadCareer();
        if (!loaded) {
          set({ career: null, status: 'ready', restoredFromBackup: false });
          return;
        }
        set({
          career: loaded.career,
          status: 'ready',
          restoredFromBackup: loaded.restoredFromBackup,
        });
      } catch (error) {
        set({
          career: null,
          status: 'error',
          error: errorMessage(error),
          restoredFromBackup: false,
        });
      }
    },

    async createCareer(seed) {
      const trimmed = seed.trim();
      if (!trimmed) {
        set({ error: 'Enter a seed to create a career' });
        return;
      }

      set({ status: 'simulating', error: null });

      try {
        const response = await getSimulationClient().request({ type: 'new-game', seed: trimmed });
        if (!response.ok) {
          set({ status: 'ready', error: response.error });
          return;
        }

        set({ career: response.state, restoredFromBackup: false });

        try {
          await saveCareer(response.state);
          set({ status: 'ready', error: null });
        } catch {
          set({ status: 'ready', error: SAVE_WARNING });
        }
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async advanceWeek() {
      await runCommand((career) => ({ type: 'advance-week', state: toWorkerState(career) }));
    },

    async advanceOffseasonWeek() {
      await runCommand((career) => ({ type: 'advance-offseason', state: toWorkerState(career) }));
    },

    async startNextSeason() {
      await runCommand((career) => ({ type: 'start-season', state: toWorkerState(career) }));
    },

    async replaceCareer(career) {
      set({ status: 'simulating', error: null });
      try {
        await saveCareer(career);
        set({ career, status: 'ready', error: null, restoredFromBackup: false });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    async clearCareer() {
      try {
        await clearStoredCareer();
        set({ career: null, status: 'ready', error: null, restoredFromBackup: false });
      } catch (error) {
        set({ status: 'ready', error: errorMessage(error) });
      }
    },

    dismissError() {
      set({ error: null });
    },
  };
});
