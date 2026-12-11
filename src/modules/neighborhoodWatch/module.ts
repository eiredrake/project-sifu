import type { ModuleRequest } from '../../engine/moduleRequests';
import type { GameModule } from '../../engine/gameModule';
import { gameViews, validateName } from './gameViews';
import { locationIds } from './map';
import { discoverLocation } from './discoverLocation';
import { createInitialState, type NeighborhoodWatchState } from './state';

const renameAction = { type: 'offerAction', actionId: 'rename-character', label: 'Rename Character' } as const;

/**
 * Describes the character form for the current phase.
 * @param session - The current Neighborhood Watch session.
 * @param isRename - Whether the player is editing a finished character.
 * @returns The module form request.
 */
function characterForm(session: NeighborhoodWatchState, isRename: boolean): ModuleRequest {
  const { health, power, sanity, unspentPoints } = session.character.fields;
  return {
    type: 'requestForm',
    form: {
      id: isRename ? 'rename-character' : 'create-character',
      title: isRename ? 'Rename Character' : 'Create Character',
      submitLabel: isRename ? 'Save name' : 'Create Character',
      fields: [
        { id: 'name', label: 'Name', kind: 'text', value: session.character.name ?? '' },
        ...(isRename ? [] : [
          { id: 'health', label: 'Health', kind: 'display' as const, value: health },
          { id: 'power', label: 'Power', kind: 'display' as const, value: power },
          { id: 'sanity', label: 'Sanity', kind: 'display' as const, value: sanity },
          { id: 'points', label: 'Unspent customization points', kind: 'display' as const, value: unspentPoints },
        ]),
      ],
    },
  };
}

/** Neighborhood Watch's entry point for the Sifu engine. */
export const neighborhoodWatchModule: GameModule = {
  roomIds: locationIds,
  gameViews,
  setupStatus(state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    if (!session?.isCharacterCreated) return 'Character creation is incomplete.';
    return state.currentRoomId === null ? 'Starting location has not been confirmed.' : null;
  },
  formControls(formId, values, state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    const hasName = Boolean(values.name?.trim());
    if (formId === 'create-character' && session && !session.isCharacterCreated) {
      return {
        primary: {
          id: 'create-character', label: 'Create Character',
          disabled: !hasName, icon: 'gold-exclamation',
        },
      };
    }
    if (formId === 'rename-character' && session?.isCharacterCreated) {
      return { primary: { id: 'save-name', label: 'Save name', disabled: !hasName } };
    }
    return {};
  },

  handleRequest(request) {
    if (request.type === 'sessionStarted') {
      const moduleState = createInitialState();
      return [
        { type: 'replaceModuleState', moduleState },
        characterForm(moduleState, false),
      ];
    }

    if (request.type === 'actionSelected' || request.type === 'formSubmitted') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session) {
        throw new Error('Character creation requires an active session.');
      }

      if (request.type === 'actionSelected') {
        if (!session.isCharacterCreated) {
          return [];
        }
        if (request.actionId === 'choose-start' && request.state.currentRoomId === null) {
          return [{ type: 'enterRoom', roomId: session.currentLocationId }];
        }
        return request.actionId === renameAction.actionId && request.state.currentRoomId !== null
          ? [characterForm(session, true)] : [];
      }

      const isCreating = !session.isCharacterCreated && request.formId === 'create-character';
      const isRenaming = session.isCharacterCreated && request.formId === 'rename-character' &&
        request.state.currentRoomId !== null;
      if (!isCreating && !isRenaming) {
        throw new Error('This character form is unavailable.');
      }

      const name = validateName(request.values.name);
      return [
        {
          type: 'replaceModuleState',
          moduleState: { ...session, isCharacterCreated: true, character: { ...session.character, name } },
        },
        ...(isCreating ? [{
          type: 'offerAction' as const,
          actionId: 'choose-start',
          label: 'Choose starting location: AA',
        }] : [renameAction]),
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
        ...(nextSession.isCharacterCreated ? [renameAction] : []),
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
