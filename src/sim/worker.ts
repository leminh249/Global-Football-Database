/// <reference lib="webworker" />
import type { GameState } from '../domain/types';
import { currentSeason } from '../domain/selectors';
import { createNewGame } from './generation/world';
import { advanceWeek } from './season/advance';
import { advanceOffseasonWeek, startNextSeason } from './season/offseason';
import type { SimulationProgressMessage, SimulationRequest, SimulationResponse } from './workerProtocol';

export function createSimulationHandler(
  postProgress?: (message: SimulationProgressMessage) => void,
): (request: SimulationRequest) => SimulationResponse {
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
        case 'simulate-weeks': {
          const state = request.state ?? heldState;
          if (!state) return { id: request.id, ok: false, error: 'No simulation state loaded' };
          heldState = state;
          const requestedWeeks = Math.max(1, Math.floor(request.weeks));
          const includeOffseason = Boolean(request.includeOffseason);
          const initialSeason = currentSeason(state);

          let maxSteps = requestedWeeks;
          if (initialSeason.phase === 'regular') {
            const remRegular = Math.max(1, 34 - initialSeason.currentWeek + 1);
            maxSteps = includeOffseason ? remRegular + 8 : remRegular;
          } else if (initialSeason.phase === 'offseason') {
            maxSteps = Math.max(1, 8 - initialSeason.offseasonWeek);
          }
          const targetWeeks = Math.min(requestedWeeks, maxSteps);
          let step = 0;

          while (step < targetWeeks) {
            const season = currentSeason(state);
            if (season.phase === 'regular') {
              const weekBefore = season.currentWeek;
              advanceWeek(state);
              step++;
              const seasonNow = currentSeason(state);
              const isNowOffseason = seasonNow.phase === 'offseason';
              postProgress?.({
                id: request.id,
                type: 'progress',
                currentStep: step,
                totalSteps: targetWeeks,
                currentWeek: weekBefore,
                phase: 'regular',
                label: isNowOffseason ? 'Vòng 34 kết thúc' : `Vòng ${seasonNow.currentWeek}/34`,
              });
              if (isNowOffseason && !includeOffseason) {
                break;
              }
            } else if (season.phase === 'offseason') {
              if (season.offseasonWeek >= 8) {
                break;
              }
              advanceOffseasonWeek(state);
              step++;
              postProgress?.({
                id: request.id,
                type: 'progress',
                currentStep: step,
                totalSteps: targetWeeks,
                currentWeek: season.offseasonWeek,
                phase: 'offseason',
                label: `Kỳ nghỉ hè tuần ${season.offseasonWeek}/8`,
              });
              if (season.offseasonWeek >= 8) {
                break;
              }
            } else {
              break;
            }
          }

          return { id: request.id, ok: true, state };
        }
      }
    } catch (error) {
      return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}

const ctx = (typeof self !== 'undefined' ? self : undefined) as unknown as DedicatedWorkerGlobalScope | undefined;

export const handleSimulationRequest = createSimulationHandler((message) => {
  if (ctx && typeof ctx.postMessage === 'function') {
    ctx.postMessage(message);
  }
});

if (ctx && typeof ctx.addEventListener === 'function') {
  ctx.onmessage = (event: MessageEvent<SimulationRequest>) => {
    ctx.postMessage(handleSimulationRequest(event.data));
  };
}
