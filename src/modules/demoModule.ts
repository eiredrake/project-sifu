import type { GameModule } from '../engine/gameModule';
import type { EngineRequest } from '../engine/engineRequests';
import type { ModuleRequest } from '../engine/moduleRequests';

/**
 * Supplies narration when the player enters the demo storeroom.
 *
 * @param request - The engine's room request.
 * @returns A narration request, or an empty list when there's nothing to show.
 */
function handleRequest(request: EngineRequest): readonly ModuleRequest[] {
  if (request.type === 'roomEntered' && request.roomId === 'storeroom') {
    return [{
      type: 'requestRoll',
      actionId: 'search-storeroom',
      label: 'Roll 1d6 to search',
      diceExpression: '1d6',
      mode: 'optional',
    }];
  }

  if (request.type !== 'enteringRoom' || request.roomId !== 'storeroom') {
    return [];
  }

  return [{
    type: 'showText',
    target: 'narration',
    text: 'The storeroom smells of BO and mustard. Broken glass glitters beneath the shelves.',
    format: 'plain',
    display: 'append',
  }];
}

/** The first playable module containing a single storeroom */
export const demoModule : GameModule = {
  roomIds: ['storeroom'],
  handleRequest: handleRequest,
  searchDiceExpression: '1d6',
};