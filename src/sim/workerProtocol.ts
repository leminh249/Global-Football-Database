import type { GameState, Transfer, WorldTemplate } from '../domain/types';
import type { SimulationDelta } from './delta';

export type SimulationCommand =
  | { type: 'new-game'; seed: string; template?: WorldTemplate }
  // The worker keeps the last state in memory; `state` is only sent to sync a
  // loaded/imported career or to recover after a failed command.
  | { type: 'advance-week'; state?: GameState }
  | { type: 'advance-offseason'; state?: GameState }
  | { type: 'start-season'; state?: GameState }
  | {
      type: 'simulate-weeks';
      weeks: number;
      includeOffseason?: boolean;
      /** Run through the mid-season window instead of stopping at week 17 (Full season preset). */
      crossMidseason?: boolean;
      state?: GameState;
    };

export type SimulationProgressMessage = {
  id: number;
  type: 'progress';
  currentStep: number;
  totalSteps: number;
  currentWeek: number;
  phase: 'regular' | 'midseason' | 'offseason';
  label: string;
};

export type SimulationRequest = SimulationCommand & { id: number };

export type SimulationResponse =
  | { id: number; ok: true; state: GameState; delta?: SimulationDelta; transfers?: Transfer[] }
  | { id: number; ok: false; error: string };

export type SimulationWireResponse =
  | SimulationResponse
  | { id: number; ok: true; delta: SimulationDelta; transfers?: Transfer[] };
