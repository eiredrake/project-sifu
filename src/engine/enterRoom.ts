import type { EnterRoomCommand } from "./commands";
import type { EngineEvent } from './engineEvents';
import type  {GameModule } from './gameModule';
import type { GameState } from './gameState';

export function enterRoom(
  state: GameState,
  command: EnterRoomCommand,
  gameModule: GameModule,
):{readonly state: GameState, readonly events: readonly EngineEvent[]} {

  const { roomId } = command;

  if( typeof roomId !== 'string' || roomId.trim() === '') {
    throw new TypeError('roomId must be a non-blank string');
  }

  if(!gameModule.roomIds.includes(roomId)) {
    throw new RangeError('Unknown room ID: ${roomId}');
  }

  const moduleRequests =
  gameModule.handleRequest?.({ type: 'enteringRoom', roomId, state }) ?? [];
  const events: EngineEvent[] = [];

  for (const request of moduleRequests) {
    if (request.type === 'showText') {
      events.push({ ...request, type: 'textOutput' });
    }
  }

  const nextState = { ...state, currentRoomId: roomId };
  events.push({ type: 'roomEntered', roomId });
  
  const roomEnteredRequests =
    gameModule.handleRequest?.({ type: 'roomEntered', roomId, state: nextState }) ?? [];
  
  for (const request of roomEnteredRequests) {
    if (request.type === 'requestRoll' && request.mode === 'optional') {
      events.push({
        type: 'rollOffered',
        actionId: request.actionId,
        label: request.label,
        diceExpression: request.diceExpression,
      });
    }
  }
  
  return { state: nextState, events };
}