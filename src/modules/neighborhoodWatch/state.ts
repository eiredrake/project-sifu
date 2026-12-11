import type { CharacterInventory, CharacterSheet } from '../../engine/character.ts';
import type { LocationId } from './map';
import type { LocationType } from './locationTypes';
import type { GameState } from '../../engine/gameState';

type StartingStats = {
  readonly health: number;
  readonly power: number;
  readonly sanity: number;
  readonly unspentPoints: number;
};

/** The player's location, character sheet, and supplies in Neighborhood Watch. */
export type NeighborhoodWatchState = {
  readonly currentLocationId: LocationId;
  readonly selectedStartId?: LocationId;
  readonly character: CharacterSheet<StartingStats>;
  readonly isCharacterCreated: boolean;
  readonly inventory: CharacterInventory;
  /** The location type rolled for each discovered square. */
  readonly discoveredLocations: Readonly<Partial<Record<LocationId, LocationType>>>;
};

/** Generates one default name for a new character. */
function generateName(): string {
  const names = ['Alex Reed', 'Sam Rivera', 'Morgan Bell', 'Jamie Brooks', 'Casey Chen'];
  return names[Math.floor(Math.random() * names.length)];
}

/** Creates a fresh character draft and starter supplies. */
export function createInitialState(): NeighborhoodWatchState {
  return {
    currentLocationId: 'AA',
    character: {
      name: generateName(),
      fields: { health: 10, power: 1, sanity: 10, unspentPoints: 10 },
    },
    isCharacterCreated: false,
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