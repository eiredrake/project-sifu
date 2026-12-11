import type { GameViews } from '../../engine/gameViews';
import type { GameState } from '../../engine/gameState';
import { locationEdit, locationName } from './locationNames';
import { locationTypeByRoll } from './locationTypes';
import type { LocationType } from './locationTypes';
import { locationIds, mapLabels } from './map';
import type { LocationId } from './map';
import type { NeighborhoodWatchState } from './state';

const locationIcons: Record<LocationType, string> = {
  Road: '🛣', Alley: '🧱', House: '🏠', Store: '🛒', 'Cemetery / Graveyard': '🪦',
  'Sewer Entrance': '🚧', Park: '🌳', Garage: '🔧', 'Holy Place': '⛪', 'Parking Lot': '🅿',
};

/**
 * Validates a name for creation and both rename entry points.
 * @param value - A submitted character name.
 * @returns The trimmed name.
 */
export function validateName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError('Enter a character name.');
  }
  return value.trim();
}

/**
 * Checks whether a value is a JSON object.
 * @param value - The unknown value.
 * @returns Whether the value is a record.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates a Neighborhood Watch session before using its fields.
 * @param state - The generic save state.
 * @returns The validated module state.
 */
function readState(state: GameState): NeighborhoodWatchState {
  const session = state.moduleState;
  const allowedTypes: readonly unknown[] = Object.values(locationTypeByRoll);
  const rooms: readonly unknown[] = locationIds;

  if (!isRecord(session) || !rooms.includes(session.currentLocationId) ||
      typeof session.isCharacterCreated !== 'boolean' ||
      !isRecord(session.character) || !isRecord(session.character.fields) ||
      validateName(session.character.name) !== session.character.name ||
      !['health', 'power', 'sanity', 'unspentPoints'].every((key) => {
        const fields = session.character as { fields: Record<string, unknown> };
        const amount = fields.fields[key];
        return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0;
      }) ||
      !Array.isArray(session.inventory) || !session.inventory.every((item: unknown) =>
        isRecord(item) && typeof item.itemId === 'string' && item.itemId.trim() &&
        typeof item.quantity === 'number' && Number.isSafeInteger(item.quantity) && item.quantity > 0) ||
      !isRecord(session.discoveredLocations) ||
      !Object.entries(session.discoveredLocations).every(([room, type]) =>
        rooms.includes(room) && allowedTypes.includes(type)) ||
      (session.locationNames !== undefined && (!isRecord(session.locationNames) ||
        !Object.entries(session.locationNames).every(([id, name]) =>
          rooms.includes(id) && typeof name === 'string' && name.trim() === name &&
          name.length > 0 && name.length <= 100 && !/[\r\n]/.test(name)))) ||
      (session.earlierVisits !== undefined && (!isRecord(session.earlierVisits) ||
        !Object.entries(session.earlierVisits).every(([id, visits]) =>
          rooms.includes(id) && Array.isArray(visits) && visits.every((visit: unknown) =>
            Array.isArray(visit) && visit.every((message: unknown) => typeof message === 'string'))))) ||
      (state.currentRoomId !== null && state.currentRoomId !== session.currentLocationId) ||
      (session.selectedStartId !== undefined && (!rooms.includes(session.selectedStartId) ||
        !session.isCharacterCreated || state.currentRoomId !== null)) ||
      (!session.isCharacterCreated && (state.currentRoomId !== null || state.pendingRoll !== null)) ||
      (state.currentRoomId === null && Object.keys(session.discoveredLocations).length > 0) ||
      (state.pendingRoll !== null && (state.currentRoomId === null
        ? state.pendingRoll.actionId !== 'random-start' || state.pendingRoll.diceExpression !== '2d10'
        :
        state.pendingRoll.diceExpression !== '1d10' ||
        (Object.hasOwn(session.discoveredLocations, state.currentRoomId)
          ? session.discoveredLocations[state.currentRoomId] !== 'Road' ||
            !['dodge-car', 'search-scene'].includes(state.pendingRoll.actionId)
          : state.pendingRoll.actionId !== 'discover-location')))) {
    throw new TypeError('Invalid Neighborhood Watch save data.');
  }

  return session as NeighborhoodWatchState;
}

/** Module-owned validation, character sheet, and discovered map. */
export const gameViews: GameViews = {
  validate(state) {
    readState(state);
  },
  character(state) {
    const session = readState(state);
    if (!session.isCharacterCreated) {
      return null;
    }
    const { name, fields } = session.character;
    return {
      name: validateName(name),
      fields: [
        { label: 'Health', value: fields.health },
        { label: 'Power', value: fields.power },
        { label: 'Sanity', value: fields.sanity },
        { label: 'Unspent customization points', value: fields.unspentPoints },
      ],
      data: session.character,
    };
  },
  map(state) {
    const session = readState(state);
    const locations = session.discoveredLocations;
    const discovered = Object.entries(locations) as [LocationId, LocationType][];
    return {
      fields: [
        { label: 'Current location', value: state.currentRoomId ?? 'Undecided' },
        ...discovered.map(([label, value]) => ({ label, value })),
      ],
      grid: {
        columns: 10,
        cells: locationIds.map((id) => ({
          label: id,
          description: locations[id] ?? 'Undiscovered',
          current: state.currentRoomId === id,
          ...(locations[id] ? { displayName: locationName(session, id), edit: locationEdit(id) } : {}),
        })),
      },
      ...(state.currentRoomId !== null ? { liveMap: {
        kind: 'grid' as const, shape: 'square' as const, name: 'Neighborhood map',
        columns: mapLabels.length, rows: mapLabels.length, columnLabels: mapLabels, rowLabels: mapLabels,
        cells: locationIds.map((id) => {
          const type = locations[id];
          const current = state.currentRoomId === id;
          return { id, name: type ? locationName(session, id) : `${id}: Unexplored`,
            muted: !type, disabled: !type, highlighted: current, pulse: current,
            ...(type ? { text: locationName(session, id),
              icons: [{ glyph: locationIcons[type], label: type }] } : {}) };
        }),
      } } : {}),
      data: { currentLocation: state.currentRoomId, discoveredLocations: locations },
    };
  },
  renameCharacter(state, name) {
    const session = readState(state);
    if (!session.isCharacterCreated) {
      throw new Error('Finish character creation before renaming.');
    }
    return { ...state, moduleState: {
      ...session, character: { ...session.character, name: validateName(name) },
    } };
  },
};
