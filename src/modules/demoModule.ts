import type { GameModule } from '../engine/gameModule';
import type { EngineRequest } from '../engine/engineRequests';
import type { ModuleRequest } from '../engine/moduleRequests';

/**
 * Supplies the storeroom theme, narration, and roll offer.
 *
 * @param request - The engine request to handle.
 * @returns The demo instructions for the request.
 */
function handleRequest(request: EngineRequest): readonly ModuleRequest[] {
  if (request.type === 'sessionStarted') {
    return [{ type: 'offerAction', actionId: 'enter-storeroom', label: 'Enter Storeroom' }];
  }

  if (request.type === 'actionSelected' && request.actionId === 'enter-storeroom') {
    return [{ type: 'enterRoom', roomId: 'storeroom' }];
  }

  if (request.type === 'appearanceChanged') {
    return [{
      type: 'setContentColors',
      colors: request.appearance === 'light'
        ? { surface: '#f0e5fa', text: '#301c46', accent: '#764c94' }
        : { surface: '#282039', text: '#f1dcff', accent: '#ba91d8' },
    }];
  }

  if (request.type === 'rollCompleted' && request.actionId === 'search-storeroom') {
    const [face] = request.faces;
    if (face === undefined) {
      throw new Error('The storeroom search needs one die result.');
    }
  
    return [{
      type: 'showText',
      target: 'narration',
      text: face >= 4 ? 'You find a ration behind a jar of mustard.' : 'You find nothing useful.',
      format: 'plain',
      display: 'append',
    }, { type: 'offerAction', actionId: 'enter-storeroom', label: 'Enter Storeroom' }];
  }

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
};
export default demoModule;
