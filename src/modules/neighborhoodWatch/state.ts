import type { CharacterInventory, CharacterSheet } from '../../engine/character.ts';
import type { LocationType } from './locationTypes';
import type { GameState } from '../../engine/gameState';
import type { GearInstance } from './gear';
import type { LocationId } from './map';

type StartingStats = {
  readonly health: number;
  readonly power: number;
  readonly sanity: number;
  readonly unspentPoints: number;
  readonly wounds?: number;
  readonly flaws?: readonly string[];
};

export type NeighborhoodWatchScene = {
  readonly locationId: LocationId;
  readonly locationType: LocationType;
  readonly description: string;
  readonly visibleLoot?: string;
  readonly hiddenLoot?: string;
  readonly hiddenThreat?: string;
  readonly searched: boolean;
  readonly revealed: boolean;
  readonly dodgeResolved: boolean;
  readonly dodgeOutcome?: string;
  readonly weather?: string;
  readonly shovelInspected?: boolean;
  readonly visibleGear?: readonly GearInstance[];
  readonly gearMessage?: string;
  readonly log?: readonly string[];
  readonly temperatureFahrenheit: number;
  readonly snowDepthInches: number;
};

/** The player's location, character sheet, and supplies in Neighborhood Watch. */
export type NeighborhoodWatchState = {
  readonly currentLocationId: LocationId;
  readonly selectedStartId?: LocationId;
  readonly character: CharacterSheet<StartingStats>;
  readonly isCharacterCreated: boolean;
  readonly inventory: readonly (CharacterInventory[number] & { readonly instanceId?: string })[];
  /** The location type rolled for each discovered square. */
  readonly discoveredLocations: Readonly<Partial<Record<LocationId, LocationType>>>;
  readonly scenes?: Readonly<Partial<Record<LocationId, NeighborhoodWatchScene>>>;
  readonly locationNames?: Readonly<Partial<Record<LocationId, string>>>;
  readonly earlierVisits?: Readonly<Partial<Record<LocationId, readonly (readonly string[])[]>>>;
  readonly exits?: Readonly<Record<string, TravelObstruction | null>>;
};

export type TravelObstruction = {
  readonly kind: 'locked-door' | 'roadblock';
  readonly reason: string;
  readonly requiredTool?: 'key' | 'lockpick' | 'extinguisher';
  readonly cleared: boolean;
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
    discoveredLocations: {},
    scenes: {},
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
