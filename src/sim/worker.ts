/// <reference lib="webworker" />
import type { GameState } from '../domain/types';
import { createNewGame } from './generation/world';
import { advanceWeek } from './season/advance';
import { advanceOffseasonWeek, startNextSeason } from './season/offseason';
import type { SimulationRequest, SimulationResponse } from './workerProtocol';

export function createSimulationHandler(): (request: SimulationRequest) => SimulationResponse {
  let heldState: GameState | null = null;

  return function handleSimulationRequest(request: SimulationRequest): SimulationResponse {
    try {
      switch (request.type) {
        case 'new-game':
          heldState = createNewGame(request.seed);
          return { id: request.id, ok: true, state: heldState };
        case 'advance-week': {
          const state = request.state ?? heldState;
          if (!state) return { id: request.id, ok: false, error: 'No simulation state loaded' };
          heldState = state;
          advanceWeek(state);
          return { id: request.id, ok: true, state };
        }
        case 'advance-offseason': {
          const state = request.state ?? heldState;
          if (!state) return { id: request.id, ok: false, error: 'No simulation state loaded' };
          heldState = state;
          const transfers = advanceOffseasonWeek(state);
          return { id: request.id, ok: true, state, transfers };
        }
        case 'start-season': {
          const state = request.state ?? heldState;
          if (!state) return { id: request.id, ok: false, error: 'No simulation state loaded' };
          heldState = state;
          startNextSeason(state);
          return { id: request.id, ok: true, state };
        }
      }
    } catch (error) {
      return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}

export const handleSimulationRequest = createSimulationHandler();

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (event: MessageEvent<SimulationRequest>) => {
  ctx.postMessage(handleSimulationRequest(event.data));
};
