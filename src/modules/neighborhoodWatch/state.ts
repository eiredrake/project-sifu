import type { CharacterInventory, CharacterSheet } from '../../engine/character.ts';
import type { LocationId } from './map';
import type { LocationType } from './locationTypes';
import type { GameState } from '../../engine/gameState';

/** The player's location, character sheet, and supplies in Neighborhood Watch. */
export type NeighborhoodWatchState = {
  readonly currentLocationId: LocationId;
  readonly character: CharacterSheet;
  readonly inventory: CharacterInventory;
  /** The location type rolled for each discovered square. */
  readonly discoveredLocations: Readonly<Partial<Record<LocationId, LocationType>>>;
};

/** Creates a fresh demo session at AA with starter supplies. */
export function createInitialState(): NeighborhoodWatchState {
  return {
    currentLocationId: 'AA',
    character: { name: null, fields: {} },
    inventory: [
      { itemId: 'food', quantity: 1 },
      { itemId: 'water', quantity: 1 },
    ],
    discoveredLocations: {}
  };
}

/** Creates a Neighborhood Watch session ready for its first location roll. */
export function createNeighborhoodWatchSession(): GameState<NeighborhoodWatchState> {
  const moduleState = createInitialState();

  return {
    currentRoomId: moduleState.currentLocationId,
    pendingRoll: null,
    moduleState,
  };
}