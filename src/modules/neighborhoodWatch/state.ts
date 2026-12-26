import { emptyStory, type StoryState } from './story';
import { modernHumanName } from './humanNames';
import type { Trauma } from './traumas';
import type { CoverObject } from './cover';
import type { NeighborhoodWorld } from './world';
import type { ExtraGearId, StarterKitId } from './starterKits';
import type { EquipmentSlot } from './gear';
import type { Adversary, CharacterInventory, CharacterSheet, NPC } from '../../engine/character.ts';
import type { LocationType } from './locationTypes';
import type { GameState } from '../../engine/gameState';
import type { GearInstance } from './gear';
import type { NeighborhoodTime } from './weather';
import type { LocationId } from './map';
import type { Taggable } from '../../engine/tags';
import type { AlleyEvent } from './alleyEvents';
import type { RoadEvent } from './roadEvents';
import type { Defense, Fight } from './melee';
import { defaultSaveRatings, type RatedTrait, type SaveRatings } from './savingThrows';

import { canonicalSkillId } from './skillIds';
export type { RatedTrait } from './savingThrows';

type StartingStats = Partial<SaveRatings> & {
  readonly ratingScale?: 2;
  readonly strength?: number;
  readonly dexterity?: number;
  readonly reaction?: number;
  readonly health: number;
  readonly xp?: number;
  readonly xpSpent?: number;
  readonly power: number;
  readonly sanity: number;
  readonly healthMax?: number;
  readonly powerMax?: number;
  readonly sanityMax?: number;
  readonly purchasedSanityMax?: number;
  readonly insanityBanes?: readonly string[];
  readonly unspentPoints: number;
  readonly traumas?: readonly Trauma[];
  readonly traumaSequence?: number;
  readonly wounds?: number;
  readonly flaws?: readonly string[];
  readonly skills?: readonly RatedTrait[];
  readonly boons?: readonly RatedTrait[];
  readonly banes?: readonly RatedTrait[];
  readonly conditions?: readonly string[];
};

/** Supplies defaults for fields added after older characters were created. */
export function characterFields(fields: StartingStats) {
  const convert = (rating: number) => fields.ratingScale === 2 ? rating : Math.floor(rating / 2);
  const skills = new Map<string, RatedTrait>();
  for (const entry of fields.skills ?? []) {
    const id = canonicalSkillId(typeof entry === 'string' ? entry : entry.id);
    const previous = skills.get(id);
    if (typeof entry === 'string') {
      if (!previous) skills.set(id, id);
    } else {
      const rating = convert(entry.rating);
      if (typeof previous !== 'object' || rating > previous.rating) {
        skills.set(id, { ...entry, id, rating });
      }
    }
  }
  return { boons: [], banes: fields.flaws ?? [], ...fields, xp: fields.xp ?? 0, xpSpent: fields.xpSpent ?? 0, ratingScale: 2 as const,
    strength: fields.strength ?? 2,
    dexterity: fields.dexterity ?? 2,
    reaction: fields.reaction ?? 2,
    avoid: fields.avoid === undefined ? defaultSaveRatings.avoid : convert(fields.avoid),
    toughness: fields.toughness === undefined ? defaultSaveRatings.toughness : convert(fields.toughness),
    sanitySave: fields.sanitySave === undefined ? defaultSaveRatings.sanitySave : convert(fields.sanitySave),
    skills: [...skills.values()],
  };
}

export type SceneLogEntry = string | {
  readonly text: string;
  readonly emphasis: 'highlight' | 'warning';
};

export type NeighborhoodWatchScene = Taggable & {
  readonly locationId: LocationId;
  readonly locationType: LocationType;
  readonly discoveryId?: string;
  readonly alleyEvent?: AlleyEvent;
  readonly roadEvent?: RoadEvent;
  readonly melee?: Fight;
  readonly cover?: readonly CoverObject[];
  readonly fleeAttempt?: { readonly target: LocationId; readonly tn?: number; readonly dice: readonly number[] };
  readonly spawnSequence?: number;
  readonly hiddenFromEncounter?: boolean;
  readonly interaction?: 'reassured' | 'escorting' | 'rescued' | 'left' | 'custody';
  readonly surrendered?: boolean;
  readonly openingStealth?: { readonly tn: number; readonly dice: readonly number[] };
  readonly vehicle?: 'broken-down-vehicle' | 'working-vehicle';
  readonly indoors?: boolean;
  readonly encounterNotice?: string;
  readonly darkStumbleDice?: readonly number[];
  readonly encounter?: Partial<Pick<NPC | Adversary, 'name' | 'description' | 'icon' | 'image'>> &
    Taggable & Pick<NPC | Adversary, 'kind' | 'id'> & {
    readonly statBlockId: string; readonly opening?: string; readonly alerted?: boolean; readonly variant?: number; readonly loadout?: number };
  readonly description: string;
  readonly visibleLoot?: string;
  readonly hiddenLoot?: string;
  readonly hiddenThreat?: string;
  readonly searched: boolean;
  readonly supplySearch?: { readonly water: number; readonly food: number };
  readonly revealed: boolean;
  readonly dodgeResolved: boolean;
  readonly dodgeDice?: readonly number[];
  readonly dodgeOutcome?: string;
  readonly weather?: string;
  readonly shovelInspected?: boolean;
  readonly visibleGear?: readonly GearInstance[];
  readonly gearMessage?: string;
  readonly log?: readonly SceneLogEntry[];
  readonly temperatureFahrenheit: number;
  readonly snowDepthInches: number;
};

/** The player's location, character sheet, and supplies in Neighborhood Watch. */
export type CarriedStack = CharacterInventory[number] & { readonly instanceId?: string; readonly customName?: string; readonly firstAidUses?: number };

export type NeighborhoodWatchState = {
  readonly defaultDefense?: Defense;
  readonly time?: NeighborhoodTime;
  readonly story?: StoryState;
  readonly currentLocationId: LocationId;
  readonly world?: NeighborhoodWorld;
  readonly blocksTraveled?: number;
  readonly surfaceRevisits?: number;
  readonly survival?: { readonly elapsed: number; readonly lastMeal: number; readonly lastDrink: number;
    readonly exhaustion: number };
  readonly lastManualDrinkBlock?: number;
  readonly lastManualMealBlock?: number;
  readonly missedRations?: readonly ('food' | 'water')[];
  readonly previousLocationId?: LocationId;
  readonly escort?: { readonly origin: LocationId; readonly destination: LocationId;
    readonly itemId: string; readonly name: string };
  readonly seenWorseDay?: number;
  /** Arrival messages awaiting the destination's first discovery. */
  readonly logOrder?: readonly string[];
  readonly arrivalLog?: readonly SceneLogEntry[];
  readonly selectedStartId?: LocationId;
  readonly fatalTrauma?: string;
  readonly enteredUnderground?: boolean;
  readonly flashlightOn?: boolean;
  readonly character: CharacterSheet<StartingStats>;
  readonly isCharacterCreated: boolean;
  /** Amount paid per skill rank in the draft, indexed by rank minus one. */
  readonly skillRankPayments?: Readonly<Record<string, readonly number[]>>;
  readonly ratingFloors?: Readonly<Record<string, number>>;
  readonly inventory: readonly CarriedStack[];
  readonly gameOver?: { readonly reason: string };
  readonly starterKitId?: StarterKitId;
  readonly starterKitCost?: number;
  readonly extraStartingGear?: readonly ExtraGearId[];
  readonly extraStartingGearPrices?: Readonly<Partial<Record<ExtraGearId, number>>>;
  readonly equippedWeaponId?: string;
  readonly equippedWeaponStack?: CarriedStack;
  readonly capacityGear?: Readonly<Partial<Record<EquipmentSlot, CarriedStack>>>;
  /** The location type rolled for each discovered square. */
  readonly discoveredLocations: Readonly<Partial<Record<LocationId, LocationType>>>;
  readonly scenes?: Readonly<Partial<Record<LocationId, NeighborhoodWatchScene>>>;
  readonly safehouseDescriptions?: Readonly<Partial<Record<LocationId, string>>>;
  readonly locationNames?: Readonly<Partial<Record<LocationId, string>>>;
  readonly earlierVisits?: Readonly<Partial<Record<LocationId, readonly (readonly SceneLogEntry[])[]>>>;
  readonly exits?: Readonly<Record<string, TravelObstruction | null>>;
};

export type TravelObstruction = {
  readonly kind: 'locked-door' | 'roadblock';
  readonly reason: string;
  readonly requiredTool?: 'key' | 'lockpick' | 'extinguisher';
  readonly cleared: boolean;
  readonly eventOrigin?: LocationId;
};

const startingCustomizationPoints = 50;

/** Creates a fresh character draft and starter supplies. */
export function createInitialState(name = modernHumanName()): NeighborhoodWatchState {
  return {
    story: emptyStory,
    currentLocationId: 'AA',
    world: { locations: {}, missions: {} },
    character: {
      id: 'player', description: '',
      name,
      fields: characterFields({ health: 10, power: 10, sanity: 10, unspentPoints: startingCustomizationPoints, healthMax: 10, powerMax: 10, sanityMax: 10,
        ratingScale: 2, strength: 1, dexterity: 1, reaction: 1, avoid: 1, toughness: 1, sanitySave: 1 }),
    },
    isCharacterCreated: false,
    inventory: [
      { itemId: 'food', quantity: 3 },
      { itemId: 'water', quantity: 3 },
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
