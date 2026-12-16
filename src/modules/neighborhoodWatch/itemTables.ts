import { resolveRollTable, type RollTable } from '../../engine/linkedRollTables';
import { findGear, gearTable, type GearId } from './gear';

type Row = readonly [min: number, max: number, id: GearId | null];

/** Defines a weighted ordinary dice table with one concrete item or no-item result per row. */
function itemTable(id: string, rows: readonly Row[], sides = 10): RollTable {
  return { id, diceExpression: `1d${sides}`, rows: rows.map(([min, max, gearId]) => ({
    id: gearId ?? 'no-armor', min, max,
    outcome: { type: 'result', result: {
      id: gearId ?? 'no-armor', label: gearId ? gearTable[gearId].name : 'No Armor',
      kind: gearId ? gearTable[gearId].isPortable ? 'gear' : 'scene-object' : 'no-item',
    } },
  })) };
}

/** Provides one row per face for tables with no repeated outcomes. */
function singleFaces(ids: readonly GearId[]): Row[] {
  return ids.map((id, index) => [index + 1, index + 1, id]);
}

export const equipmentRollId = 'discover-equipment';

export const itemTables = {
  consumables: itemTable('consumables', singleFaces(['food', 'water', 'ammunition', 'first-aid-supplies',
    'medicine', 'antitoxin', 'fuel', 'batteries', 'repair-supplies', 'hygiene-supplies'])),
  equipment: itemTable('equipment', [
    [1, 7, 'lockpicks'], [8, 14, 'two-way-radio'], [15, 23, 'mobile-phone'], [24, 37, 'flashlight'],
    [38, 44, 'binoculars'], [45, 54, 'street-map'], [55, 66, 'rope'], [67, 70, 'gas-mask'],
    [71, 79, 'bedroll'], [80, 89, 'first-aid-kit'], [90, 93, 'shooters-earmuffs'],
    [94, 97, 'duty-belt'], [98, 100, 'handcuffs'],
  ], 100),
  armor: itemTable('armor', [[1, 1, null], [2, 3, 'civilian-vest'], [4, 4, 'civilian-helmet'],
    [5, 6, 'knee-pads'], [7, 7, 'elbow-pads'], [8, 8, 'leather-jacket'],
    [9, 9, 'military-vest'], [10, 10, 'military-helmet']]),
  clothing: itemTable('clothing', [[1, 1, 'top'], [2, 3, 'pants'], [4, 4, 'footwear'],
    [5, 6, 'jacket'], [7, 7, 'raincoat'], [8, 8, 'heavy-jacket'], [9, 9, 'warm-hat'], [10, 10, 'gloves']]),
  tools: itemTable('tools', [[1, 2, 'homeowners-tools'], [3, 4, 'woodworkers-tools'],
    [5, 6, 'electrical-tools'], [7, 8, 'electronics-tools'], [9, 9, 'vehicle-tools'], [10, 10, 'medical-tools']]),
  vehicles: itemTable('vehicles', [[1, 2, 'motorcycle'], [3, 4, 'bicycle'], [5, 6, 'consumer-car'],
    [7, 7, 'light-military-vehicle'], [8, 8, 'heavy-military-vehicle'], [9, 9, 'armored-car'],
    [10, 10, 'construction-vehicle']]),
} as const;

/** Resolves a catalog table using the shared resolver. No Armor returns no item. */
export function rollCatalogItem(table: keyof typeof itemTables, roll: (expression: string) => number) {
  const result = resolveRollTable(Object.values(itemTables), table, roll);
  return result.kind === 'no-item' ? undefined : findGear(result.id);
}
