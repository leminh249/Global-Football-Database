/// <reference lib="webworker" />
import { createNewGame } from './generation/world';
import { advanceWeek } from './season/advance';
import { advanceOffseasonWeek, startNextSeason } from './season/offseason';
import type { SimulationRequest, SimulationResponse } from './workerProtocol';

export function handleSimulationRequest(request: SimulationRequest): SimulationResponse {
  try {
    switch (request.type) {
      case 'new-game':
        return { id: request.id, ok: true, state: createNewGame(request.seed) };
      case 'advance-week': {
        advanceWeek(request.state);
        return { id: request.id, ok: true, state: request.state };
      }
      case 'advance-offseason': {
        const transfers = advanceOffseasonWeek(request.state);
        return { id: request.id, ok: true, state: request.state, transfers };
      }
      case 'start-season': {
        startNextSeason(request.state);
        return { id: request.id, ok: true, state: request.state };
      }
    }
  } catch (error) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (event: MessageEvent<SimulationRequest>) => {
  ctx.postMessage(handleSimulationRequest(event.data));
};
