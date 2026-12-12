/// <reference lib="webworker" />
import type { GameState } from '../domain/types';
import { currentSeason } from '../domain/selectors';
import { buildSimulationDelta, captureStateCheckpoint } from './delta';
import { createNewGame } from './generation/world';
import { advanceWeek } from './season/advance';
import { advanceMidseasonWeek } from './season/midseason';
import { advanceOffseasonWeek, startNextSeason } from './season/offseason';
import type {
  SimulationProgressMessage,
  SimulationRequest,
  SimulationResponse,
  SimulationWireResponse,
} from './workerProtocol';

const WORKER_SEASON_HISTORY_YEARS = 6;

/**
 * The worker only simulates the current season. Past seasons stay just long
 * enough for the coefficient window (5y), Club World Cup seeding (3y), and
 * supercup/transfer lookbacks; older ones live on the client and on disk.
 */
export function trimWorkerSeasons(state: GameState): void {
  const keepFromYear = currentSeason(state).year - WORKER_SEASON_HISTORY_YEARS;
  state.seasons = state.seasons.filter((season) => season.year >= keepFromYear);
  // Past seasons here only feed coefficient/CWC/supercup seeding, which reads
  // continental+final fixtures and standings — domestic fixtures and transfer
  // lists are UI data and stay on the client.
  for (const season of state.seasons) {
    if (season.id === state.currentSeasonId) continue;
    season.transfers = [];
    season.fixtures = season.fixtures.filter((fixture) => {
      if (fixture.isInternational || fixture.stage === 'final') return true;
      const type = state.competitions[fixture.competitionId]?.type;
      return type === 'continental'
        || type === 'continental_super_cup'
        || type === 'club_world_cup';
    });
  }
}

export function createSimulationHandler(
  postProgress?: (message: SimulationProgressMessage) => void,
): (request: SimulationRequest) => SimulationResponse {
  let heldState: GameState | null = null;

  return function handleSimulationRequest(request: SimulationRequest): SimulationResponse {
    try {
      switch (request.type) {
        case 'new-game':
          heldState = createNewGame(request.seed, request.template, (currentStep, totalSteps, label) => {
            postProgress?.({
              id: request.id,
              type: 'progress',
              currentStep,
              totalSteps,
              currentWeek: 1,
              phase: 'regular',
              label,
            });
          });
          return { id: request.id, ok: true, state: heldState };
        case 'advance-week': {
          const state = request.state ?? heldState;
          if (!state) return { id: request.id, ok: false, error: 'No simulation state loaded' };
          heldState = state;
          if (currentSeason(state).phase === 'midseason') {
            advanceMidseasonWeek(state);
          } else {
            advanceWeek(state);
          }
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
          const checkpoint = captureStateCheckpoint(state);
          const newSeason = startNextSeason(state);
          // Build the delta against the outgoing season so it can be applied to
          // the client's copy; the new season travels as part of the rollover.
          const rolledSeasonId = state.currentSeasonId;
          state.currentSeasonId = checkpoint.seasonId;
          const rollover = {
            newSeason,
            countries: state.countries,
            competitions: state.competitions,
            clubs: state.clubs,
            staff: state.staff,
            referees: state.referees,
            nationalTeams: state.nationalTeams,
            internationalCycle: state.internationalCycle,
            awards: state.awards,
            teamOfTournament: state.teamOfTournament,
          };
          const delta = buildSimulationDelta(state, checkpoint, rollover);
          state.currentSeasonId = rolledSeasonId;
          trimWorkerSeasons(state);
          return delta ? { id: request.id, ok: true, state, delta } : { id: request.id, ok: true, state };
        }
        case 'simulate-weeks': {
          const state = request.state ?? heldState;
          if (!state) return { id: request.id, ok: false, error: 'No simulation state loaded' };
          heldState = state;
          const requestedWeeks = Math.max(1, Math.floor(request.weeks));
          const includeOffseason = Boolean(request.includeOffseason);
          const crossMidseason = Boolean(request.crossMidseason);
          const initialSeason = currentSeason(state);

          let maxSteps = requestedWeeks;
          if (initialSeason.phase === 'regular') {
            const remRegular = Math.max(1, 34 - initialSeason.currentWeek + 1);
            maxSteps = includeOffseason ? remRegular + 8 : remRegular;
          } else if (initialSeason.phase === 'midseason') {
            // Crossing batches treat the window as free and continue into the
            // regular weeks that follow it (weeks 18-34 from week 18).
            maxSteps = crossMidseason
              ? 17 + (includeOffseason ? 8 : 0)
              : Math.max(1, 4 - initialSeason.midseasonWeek);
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
              const isNowMidseason = seasonNow.phase === 'midseason';
              postProgress?.({
                id: request.id,
                type: 'progress',
                currentStep: step,
                totalSteps: targetWeeks,
                currentWeek: weekBefore,
                phase: 'regular',
                label: isNowOffseason
                  ? 'Week 34 complete'
                  : isNowMidseason
                    ? 'Mid-season window open'
                    : `Week ${seasonNow.currentWeek}/34`,
              });
              if (isNowOffseason && !includeOffseason) {
                break;
              }
              // Normal batches stop at the mid-season boundary: week 18 is
              // reachable only after the player finishes the window explicitly.
              // Full-season batches (crossMidseason) run the window without
              // spending regular-season weeks and continue to week 18.
              if (isNowMidseason) {
                if (!crossMidseason) {
                  break;
                }
                while (currentSeason(state).phase === 'midseason') {
                  const windowWeek = currentSeason(state).midseasonWeek + 1;
                  advanceMidseasonWeek(state);
                  postProgress?.({
                    id: request.id,
                    type: 'progress',
                    currentStep: step,
                    totalSteps: targetWeeks,
                    currentWeek: 17 + windowWeek,
                    phase: 'midseason',
                    label: `Mid-season week ${windowWeek}/4`,
                  });
                }
              }
            } else if (season.phase === 'midseason') {
              if (crossMidseason) {
                while (currentSeason(state).phase === 'midseason') {
                  const windowWeek = currentSeason(state).midseasonWeek + 1;
                  advanceMidseasonWeek(state);
                  postProgress?.({
                    id: request.id,
                    type: 'progress',
                    currentStep: step,
                    totalSteps: targetWeeks,
                    currentWeek: 17 + windowWeek,
                    phase: 'midseason',
                    label: `Mid-season week ${windowWeek}/4`,
                  });
                }
                continue;
              }
              if (season.midseasonWeek >= 4) {
                break;
              }
              const windowWeek = season.midseasonWeek + 1;
              advanceMidseasonWeek(state);
              step++;
              postProgress?.({
                id: request.id,
                type: 'progress',
                currentStep: step,
                totalSteps: targetWeeks,
                currentWeek: windowWeek,
                phase: 'midseason',
                label: `Mid-season week ${windowWeek}/4`,
              });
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
                label: `Off-season week ${season.offseasonWeek}/8`,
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

export interface WorkerWireResult {
  message: SimulationWireResponse;
  transfer: Transferable[];
}

export function createWorkerWireHandler(
  postProgress?: (message: SimulationProgressMessage) => void,
): (request: SimulationRequest) => WorkerWireResult {
  const handle = createSimulationHandler(postProgress);
  let heldState: GameState | null = null;

  return function handleWireRequest(request: SimulationRequest): WorkerWireResult {
    const canDelta =
      request.type === 'advance-week'
      || request.type === 'advance-offseason'
      || request.type === 'simulate-weeks';
    const baseState = canDelta ? (request.state ?? heldState) : null;
    let checkpoint = null;
    if (baseState) {
      try {
        checkpoint = captureStateCheckpoint(baseState);
      } catch {
        checkpoint = null;
      }
    }

    const response = handle(request);
    if (!response.ok) {
      return { message: response, transfer: [] };
    }

    heldState = response.state;
    if (response.delta) {
      const transfer: Transferable[] = [
        response.delta.playerFloats.buffer,
        response.delta.playerInts.buffer,
      ];
      if (response.delta.rollover?.playerAttributes) {
        transfer.push(response.delta.rollover.playerAttributes.buffer);
      }
      if (response.delta.rollover?.playerValues) {
        transfer.push(response.delta.rollover.playerValues.buffer);
      }
      if (response.delta.rollover?.playerSquads) {
        transfer.push(response.delta.rollover.playerSquads.buffer);
      }
      return {
        message: {
          id: response.id,
          ok: true,
          delta: response.delta,
          ...(response.transfers ? { transfers: response.transfers } : {}),
        },
        transfer,
      };
    }
    if (checkpoint) {
      const delta = buildSimulationDelta(response.state, checkpoint);
      if (delta) {
        return {
          message: {
            id: response.id,
            ok: true,
            delta,
            ...(response.transfers ? { transfers: response.transfers } : {}),
          },
          transfer: [delta.playerFloats.buffer, delta.playerInts.buffer],
        };
      }
    }

    return { message: response, transfer: [] };
  };
}

const ctx = (
  typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope ? self : undefined
) as DedicatedWorkerGlobalScope | undefined;

const postWorkerProgress = (message: SimulationProgressMessage) => {
  if (ctx && typeof ctx.postMessage === 'function') {
    ctx.postMessage(message);
  }
};

export const handleSimulationRequest = createSimulationHandler(postWorkerProgress);
const handleWorkerWireRequest = createWorkerWireHandler(postWorkerProgress);

if (ctx && typeof ctx.addEventListener === 'function') {
  ctx.onmessage = (event: MessageEvent<SimulationRequest>) => {
    const { message, transfer } = handleWorkerWireRequest(event.data);
    ctx.postMessage(message, transfer);
  };
}
