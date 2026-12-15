import { hasTag, type Taggable } from '../../engine/tags';
import type { LocationType } from './locationTypes';
import type { Side } from './melee';
import { neighborhoodTags } from './tags';

export type CoverObject = Taggable & {
  readonly id: string;
  readonly name: string;
  readonly resistance: number;
  readonly betweenCombatants: boolean;
  readonly reachableBy: readonly Side[];
};

/** Authors positions for the existing abstract combat scene. */
export function createSceneCover(type: LocationType): readonly CoverObject[] | undefined {
  if (type !== 'Parking Lot') return undefined;
  return [{ id: 'concrete-barrier', name: 'Concrete barrier', resistance: 5,
    betweenCombatants: true, reachableBy: ['player', 'enemy'], tags: [neighborhoodTags.cover] }];
}

/** Finds the strongest reachable, intervening obstacle for the defender. */
export function availableCover(objects: readonly CoverObject[] | undefined, defender: Side): CoverObject | undefined {
  return objects?.filter((object) => object.resistance > 0 && object.betweenCombatants &&
    object.reachableBy.includes(defender) && hasTag(object, neighborhoodTags.cover))
    .sort((first, second) => second.resistance - first.resistance)[0];
}

/** Validates saved cover objects and their IDs. */
export function isCoverList(value: unknown): value is readonly CoverObject[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
    const object = entry as Partial<CoverObject>;
    if (typeof object.id !== 'string' || !object.id.trim() || ids.has(object.id) ||
        typeof object.name !== 'string' || !object.name.trim() ||
        typeof object.resistance !== 'number' || !Number.isSafeInteger(object.resistance) ||
        object.resistance < 0 || typeof object.betweenCombatants !== 'boolean' ||
        !Array.isArray(object.reachableBy) ||
        !object.reachableBy.every((side) => side === 'player' || side === 'enemy') ||
        (object.tags !== undefined && (!Array.isArray(object.tags) ||
          !object.tags.every((tag) => typeof tag === 'string')))) return false;
    ids.add(object.id);
    return true;
  });
}
