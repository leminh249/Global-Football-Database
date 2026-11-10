import type { GameState } from '../domain/types';
import type { SimulationCommand, SimulationProgressMessage, SimulationResponse } from '../sim/workerProtocol';

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(
    type: 'message' | 'error',
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void;
  removeEventListener?(
    type: 'message' | 'error',
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void;
}

export interface SimulationClient {
  request(
    command: SimulationCommand,
    onProgress?: (progress: SimulationProgressMessage) => void,
  ): Promise<SimulationResponse>;
  // The worker keeps the authoritative simulation state. Syncing is only
  // needed after loading/importing a career or after a failed command.
  syncState(state: GameState): void;
  dispose(): void;
}

interface PendingRequest {
  id: number;
  resolve: (response: SimulationResponse) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
  onProgress?: (progress: SimulationProgressMessage) => void;
}

const REQUEST_TIMEOUT_MS = 60_000;

function defaultWorkerFactory(): WorkerLike {
  return new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
}

export function createSimulationClient(
  factory: () => WorkerLike = defaultWorkerFactory,
): SimulationClient {
  const worker = factory();
  const pending = new Map<number, PendingRequest>();
  let nextId = 1;
  let disposed = false;
  let lastGoodState: GameState | null = null;
  let sendState = false;

  const commandPayload = (command: SimulationCommand): SimulationCommand => {
    if (command.type === 'new-game' || !sendState || !lastGoodState) return command;
    return { ...command, state: lastGoodState };
  };

  const rejectAll = (message: string): void => {
    for (const [id, entry] of pending) {
      clearTimeout(entry.timeout);
      pending.delete(id);
      entry.reject(new Error(message));
    }
  };

  const onMessage = (event: MessageEvent | ErrorEvent): void => {
    const message = (event as MessageEvent).data as (SimulationResponse | SimulationProgressMessage) | undefined;
    if (!message || typeof message.id !== 'number') return;

    const entry = pending.get(message.id);
    if (!entry) return;

    if ('type' in message && message.type === 'progress') {
      clearTimeout(entry.timeout);
      entry.timeout = setTimeout(() => {
        pending.delete(entry.id);
        entry.reject(new Error(`Simulation request ${entry.id} timed out after 60 seconds of inactivity`));
      }, REQUEST_TIMEOUT_MS);
      entry.onProgress?.(message);
      return;
    }

    const response = message as SimulationResponse;
    clearTimeout(entry.timeout);
    pending.delete(response.id);
    if (response.ok) {
      lastGoodState = response.state;
      sendState = false;
    } else {
      // The worker may have mutated its copy before throwing. Re-send the last
      // known-good state with the next command.
      sendState = true;
    }
    entry.resolve(response);
  };

  const onError = (event: MessageEvent | ErrorEvent): void => {
    const detail = 'message' in event ? event.message : String(event);
    rejectAll(`Simulation worker failed: ${detail || 'unknown error'}`);
  };

  worker.addEventListener('message', onMessage);
  worker.addEventListener('error', onError);

  return {
    request(command, onProgress) {
      if (disposed) return Promise.reject(new Error('Simulation client disposed'));

      const id = nextId;
      nextId += 1;

      const initialTimeoutMs = Math.max(
        REQUEST_TIMEOUT_MS,
        (command.type === 'simulate-weeks' ? command.weeks : 1) * 15_000,
      );

      return new Promise<SimulationResponse>((resolve, reject) => {
        const timeout = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Simulation request ${id} timed out after 60 seconds`));
        }, initialTimeoutMs);

        pending.set(id, { id, resolve, reject, timeout, onProgress });
        worker.postMessage({ ...commandPayload(command), id });
      });
    },

    syncState(state) {
      lastGoodState = state;
      sendState = true;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      rejectAll('Simulation client disposed');
      worker.removeEventListener?.('message', onMessage);
      worker.removeEventListener?.('error', onError);
      worker.terminate();
    },
  };
}
