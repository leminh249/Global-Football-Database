import type { GameState, Transfer } from '../domain/types';

export type SimulationCommand =
  | { type: 'new-game'; seed: string }
  // The worker keeps the last state in memory; `state` is only sent to sync a
  // loaded/imported career or to recover after a failed command.
  | { type: 'advance-week'; state?: GameState }
  | { type: 'advance-offseason'; state?: GameState }
  | { type: 'start-season'; state?: GameState }
  | {
      type: 'simulate-weeks';
      weeks: number;
      includeOffseason?: boolean;
      state?: GameState;
    };

export type SimulationProgressMessage = {
  id: number;
  type: 'progress';
  currentStep: number;
  totalSteps: number;
  currentWeek: number;
  phase: 'regular' | 'offseason';
  label: string;
};

export type SimulationRequest = SimulationCommand & { id: number };

export type SimulationResponse =
  | { id: number; ok: true; state: GameState; transfers?: Transfer[] }
  | { id: number; ok: false; error: string };
