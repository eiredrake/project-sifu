import { gearTable, type GearId } from './gear';
import type { LocationType } from './locationTypes';
import { percentileValues } from './percentileTables';

export const searchTarget = 4;

type Loot = { readonly gearId: GearId; readonly quantity: number };
type LootRow = readonly [weight: number, gearId: GearId, quantity?: number];

/** Builds a weighted Search table whose rows all yield a portable item. */
function table(id: string, rows: readonly LootRow[]) {
  return percentileValues<Loot>(id, rows.map(([weight, gearId, quantity = 1]) =>
    [weight, gearId, { gearId, quantity }]));
}

const locationLoot = {
  Road: table('search-road', [[35, 'water'], [25, 'food'], [20, 'batteries'], [20, 'work-gloves']]),
  Alley: table('search-alley', [[30, 'water'], [25, 'food'], [25, 'work-gloves'], [20, 'batteries']]),
  House: table('search-house', [[35, 'food', 2], [30, 'water', 2], [20, 'bandages'], [15, 'batteries']]),
  Store: table('search-store', [[30, 'food', 2], [30, 'water', 2], [25, 'batteries'], [15, 'handcuffs']]),
  'Cemetery / Graveyard': table('search-cemetery', [[40, 'work-gloves'], [35, 'flashlight'], [25, 'water']]),
  'Sewer Entrance': table('search-sewer', [[40, 'work-gloves'], [35, 'rope'], [25, 'flashlight']]),
  Park: table('search-park', [[40, 'water'], [35, 'food'], [25, 'bandages']]),
  Garage: table('search-garage', [[35, 'fuel'], [35, 'repair-supplies'], [30, 'homeowners-tools']]),
  'Holy Place': table('search-holy-place', [[40, 'bandages'], [35, 'water'], [25, 'food']]),
  'Parking Lot': table('search-parking-lot', [[40, 'flashlight'], [30, 'water'], [30, 'repair-supplies']]),
  Hospital: table('search-hospital', [[45, 'first-aid-supplies'], [35, 'bandages'], [20, 'medicine']]),
} satisfies Record<LocationType, ReturnType<typeof table>>;

const authorizedLoot: Partial<Record<LocationType, ReturnType<typeof table>>> = {
  Store: table('search-store-back-room', [[45, 'flashlight'], [40, 'repair-supplies'], [15, 'handcuffs']]),
  House: table('search-house-hall-closet', [[55, 'repair-supplies'], [45, 'bandages']]),
  Hospital: table('search-hospital-aid-station', [[60, 'first-aid-supplies'], [40, 'bandages']]),
  'Holy Place': table('search-holy-place-supply-cupboard', [[60, 'bandages'], [40, 'hygiene-supplies']]),
};

/** Rolls once on the permitted table and adds one unit to stackable finds on a large success. */
export function rollSearchLoot(type: LocationType, authorized: boolean, margin: number, random: () => number): Loot {
  const source = authorized ? authorizedLoot[type] : locationLoot[type];
  if (!source) throw new Error('No Search Loot table is defined for that area.');
  const loot = source.roll(random);
  return margin >= 5 && gearTable[loot.gearId].stackRule
    ? { ...loot, quantity: loot.quantity + 1 } : loot;
}
