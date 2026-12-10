import { applyModuleRequests, type EngineResult } from './applyModuleRequests';
import { enterRoom } from './enterRoom';
import type { EngineRequest } from './engineRequests';
import type { GameModule } from './gameModule';
import type { GameState } from './gameState';

type SessionRequest = Extract<EngineRequest, { type: 'sessionStarted' | 'actionSelected' }>;

/**
 * Handles startup and action instructions, including room transitions in request order.
 * @param gameModule - The active module.
 * @param request - The lifecycle request and current state.
 * @returns The resulting session and events.
 */
function runSessionRequest(gameModule: GameModule, request: SessionRequest): EngineResult {
  let result: EngineResult = { state: request.state, events: [] };
  const instructions = gameModule.handleRequest?.(request) ?? [];
  for (const instruction of instructions) {
    if (instruction.type === 'enterRoom') {
      const entry = enterRoom(result.state, instruction, gameModule);
      result = { state: entry.state, events: [...result.events, ...entry.events] };
    } else {
      result = applyModuleRequests(result, [instruction]);
    }
  }
  return result;
}

/**
 * Asks a newly opened module to initialize the session.
 * @param gameModule - The module being opened.
 * @returns Initial state and module-selected startup events.
 */
export function startSession(gameModule: GameModule): EngineResult {
  return runSessionRequest(gameModule, {
    type: 'sessionStarted',
    state: { currentRoomId: null, pendingRoll: null },
  });
}

/**
 * Sends an offered action back to the module.
 * @param state - The current session state.
 * @param actionId - The ID of the selected action.
 * @param gameModule - The module handling the action.
 * @returns The resulting state and events.
 */
export function selectAction(state: GameState, actionId: string, gameModule: GameModule): EngineResult {
  if (typeof actionId !== 'string' || !actionId.trim()) {
    throw new TypeError('actionId must be a non-blank string.');
  }
  if (state.pendingRoll !== null) {
    throw new Error('Finish the pending roll before selecting another action.');
  }
  return runSessionRequest(gameModule, { type: 'actionSelected', actionId, state });
}
