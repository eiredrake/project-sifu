import { rollLightSource } from './lightSources';
import { carryingCapacity } from './capacity';
import { consumeFoundRation } from './survival';
import type { NeighborhoodWatchState } from './state';
import { gearTable, type GearId, type GearInstance } from './gear';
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
  Garage: table('search-garage', [[30, 'fuel'], [30, 'repair-supplies'], [25, 'homeowners-tools'], [15, 'flashlight']]),
  'Holy Place': table('search-holy-place', [[40, 'bandages'], [35, 'water'], [25, 'food']]),
  'Parking Lot': table('search-parking-lot', [[40, 'flashlight'], [30, 'water'], [30, 'repair-supplies']]),
  'Sewer Tunnel': table('search-sewer-tunnel', [[50, 'rope'], [30, 'work-gloves'], [20, 'flashlight']]),
  'Waste Tunnel': table('search-waste-tunnel', [[50, 'gas-mask'], [30, 'work-gloves'], [20, 'repair-supplies']]),
  'Subway Tunnel': table('search-subway-tunnel', [[50, 'batteries'], [30, 'flashlight'], [20, 'water']]),
  'Subway Platform': table('search-subway-platform', [[45, 'water'], [35, 'food'], [20, 'first-aid-supplies']]),
  'Utility Passage': table('search-utility-passage', [[45, 'electrical-tools'], [25, 'batteries'], [20, 'repair-supplies'], [10, 'flashlight']]),
  'Maintenance Room': table('search-maintenance-room', [[45, 'homeowners-tools'], [35, 'flashlight'], [20, 'batteries']]),
  Hospital: table('search-hospital', [[45, 'first-aid-supplies'], [35, 'bandages'], [20, 'medicine']]),
} satisfies Record<LocationType, ReturnType<typeof table>>;

const hardwareLoot = table('search-hardware-store',
  [[60, 'building-materials', 3], [20, 'homeowners-tools'], [10, 'repair-supplies'], [10, 'flashlight']]);
const abandonedBuildingLoot: Partial<Record<LocationType, ReturnType<typeof table>>> = {
  Store: table('search-abandoned-store', [[30, 'food', 2], [30, 'water', 2], [25, 'batteries'], [15, 'building-materials']]),
  House: table('search-abandoned-house', [[35, 'food', 2], [30, 'water', 2], [20, 'bandages'], [15, 'building-materials']]),
  Garage: table('search-abandoned-garage', [[30, 'fuel'], [35, 'building-materials'], [20, 'homeowners-tools'], [15, 'flashlight']]),
  'Holy Place': table('search-abandoned-holy-place', [[40, 'bandages'], [35, 'water'], [25, 'building-materials']]),
  Hospital: table('search-abandoned-hospital', [[45, 'first-aid-supplies'], [35, 'bandages'], [10, 'medicine'], [10, 'building-materials']]),
};

const authorizedLoot: Partial<Record<LocationType, ReturnType<typeof table>>> = {
  Store: table('search-store-back-room', [[45, 'flashlight'], [40, 'repair-supplies'], [15, 'handcuffs']]),
  House: table('search-house-hall-closet', [[55, 'repair-supplies'], [45, 'bandages']]),
  Hospital: table('search-hospital-aid-station', [[60, 'first-aid-supplies'], [40, 'bandages']]),
  'Holy Place': table('search-holy-place-supply-cupboard', [[60, 'bandages'], [40, 'hygiene-supplies']]),
};

/** Rolls once on the permitted table and adds one unit to stackable finds on a large success. */
export function rollSearchLoot(type: LocationType, authorized: boolean, margin: number, random: () => number,
  site?: 'hardware' | 'abandoned'): Loot {
  const source = authorized ? authorizedLoot[type] : site === 'hardware' ? hardwareLoot
    : (site === 'abandoned' ? abandonedBuildingLoot[type] : undefined) ?? locationLoot[type];
  if (!source) throw new Error('No Search Loot table is defined for that area.');
  const result = source.roll(random);
  const loot = result.gearId === 'flashlight' ? { ...result, gearId: rollLightSource(random) } : result;
  return margin >= 5 && gearTable[loot.gearId].stackRule
    ? { ...loot, quantity: loot.quantity + 1 } : loot;
}


/** Consumes needed rations and collects the largest portion the pack can hold. */
export function collectSearchSupplies(session: NeighborhoodWatchState, finds: readonly GearInstance[]) {
  const remaining: GearInstance[] = [];
  const messages: string[] = [];
  let updated = session;
  for (const item of finds) {
    const itemId = item.gearId;
    if (gearTable[itemId].stackRule !== 'ration') {
      remaining.push(item);
      continue;
    }
    const consumed = consumeFoundRation(updated, itemId);
    if (consumed) {
      updated = consumed.session;
      messages.push(consumed.message);
    }
    const available = (item.quantity ?? 1) - Number(Boolean(consumed));
    const stack = updated.inventory.findIndex((entry) => entry.itemId === itemId);
    let taken = available;
    for (; taken > 0; taken -= 1) {
      const inventory = [...updated.inventory];
      if (stack < 0) inventory.push({ itemId, quantity: taken, instanceId: item.id + ':auto' });
      else inventory[stack] = { ...inventory[stack], quantity: inventory[stack].quantity + taken };
      if (carryingCapacity({ ...updated, inventory }).excess > 0) continue;
      updated = { ...updated, inventory };
      break;
    }
    const left = available - taken;
    if (taken) messages.push('You pick up ' + taken + ' × ' + gearTable[itemId].name + '.');
    if (left) {
      remaining.push({ ...item, quantity: left });
      messages.push('You leave ' + left + ' × ' + gearTable[itemId].name + ' here.');
    }
  }
  return { session: updated, remaining, messages };
}
