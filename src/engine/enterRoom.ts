import { applyModuleRequests, type EngineResult } from './applyModuleRequests';
import type { EnterRoomCommand } from './commands';
import type { GameModule } from './gameModule';
import type { GameState } from './gameState';
import { itemActionLabels } from './actionableItems';

/**
 * Changes rooms and applies the active module's entry instructions in order.
 * @param state - The session before entering the destination.
 * @param command - The module-defined destination.
 * @param gameModule - The active module.
 * @returns The new state and the events for the UI.
 */
export function enterRoom(
  state: GameState,
  command: EnterRoomCommand,
  gameModule: GameModule,
  restoring = false,
): EngineResult {
  const { roomId } = command;
  if (typeof roomId !== 'string' || !roomId.trim()) {
    throw new TypeError('roomId must be a non-blank string.');
  }
  if (!gameModule.roomIds.includes(roomId)) {
    throw new RangeError(`Unknown room ID: ${roomId}`);
  }

  const before = applyModuleRequests(
    { state, events: [] },
    gameModule.handleRequest?.({ type: 'enteringRoom', roomId, state }) ?? [], gameModule.achievements, restoring,
  );
  const nextState = { ...before.state, currentRoomId: roomId };
  return applyModuleRequests(
    { state: nextState, events: [...before.events, { type: 'roomEntered', roomId }] },
    gameModule.handleRequest?.({ type: 'roomEntered', roomId, state: nextState,
      actionTypes: itemActionLabels }) ?? [], gameModule.achievements, restoring,
  );
}
