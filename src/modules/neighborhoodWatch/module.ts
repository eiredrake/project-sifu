import type { GameModule } from '../../engine/gameModule';
import { locationIds } from './map';
import { discoverLocation } from './discoverLocation';
import { createInitialState, type NeighborhoodWatchState } from './state';

/** Neighborhood Watch's entry point for the Sifu engine. */
export const neighborhoodWatchModule: GameModule = {
  roomIds: locationIds,

  handleRequest(request) {
    if (request.type === 'sessionStarted') {
      const moduleState = createInitialState();
      return [
        { type: 'replaceModuleState', moduleState },
        { type: 'enterRoom', roomId: moduleState.currentLocationId },
      ];
    }

    if (request.type === 'rollCompleted' && request.actionId === 'discover-location') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = locationIds.find((id) => id === request.state.currentRoomId);
      const [face] = request.faces;
    
      if (!session || locationId === undefined || face === undefined) {
        throw new Error('Location discovery needs a session, a valid square, and a die result.');
      }
    
      const nextSession = discoverLocation({ ...session, currentLocationId: locationId }, face);
      const locationType = nextSession.discoveredLocations[locationId];
    
      return [
        { type: 'replaceModuleState', moduleState: nextSession },
        {
          type: 'showText',
          target: 'narration',
          text: `Location ${locationId}: ${locationType}.`,
          format: 'plain',
          display: 'append',
        },
      ];
    }
        
    if (request.type !== 'roomEntered') {
      return [];
    }

    const session = request.state.moduleState;
    if (typeof session !== 'object' || session === null || !('discoveredLocations' in session)) {
      throw new Error('Neighborhood Watch session is missing its location data.');
    }

    const { discoveredLocations } = session;
    if (typeof discoveredLocations !== 'object' || discoveredLocations === null) {
      throw new Error('Neighborhood Watch location data is invalid.');
    }

    if (Object.hasOwn(discoveredLocations, request.roomId)) {
      return [];
    }

    return [{
      type: 'requestRoll',
      mode: 'required',
      actionId: 'discover-location',
      label: 'Roll 1d10 to discover this location',
      diceExpression: '1d10',
    }];
  },
};
export default neighborhoodWatchModule;
