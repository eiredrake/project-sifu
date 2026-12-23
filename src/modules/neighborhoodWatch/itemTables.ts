import { resolveRollTable, type RollTable } from '../../engine/linkedRollTables';
import { lightSourceTable } from './lightSources';
import { percentileDice } from './percentileTables';
import { findGear, gearTable, type GearId } from './gear';

type Row = readonly [min: number, max: number, id: GearId | null];

/** Defines a weighted ordinary dice table with one concrete item or no-item result per row. */
function itemTable(id: string, rows: readonly Row[]): RollTable {
  return { id, diceExpression: percentileDice, rows: rows.map(([min, max, gearId]) => ({
    id: gearId === 'flashlight' && id === 'equipment' ? 'light-sources' : gearId ?? 'no-armor', min, max,
    outcome: gearId === 'flashlight' && id === 'equipment'
      ? { type: 'link', link: { type: 'table', tableId: 'light-sources' } }
      : { type: 'result', result: {
      id: gearId ?? 'no-armor', label: gearId ? gearTable[gearId].name : 'No Armor',
      kind: gearId ? gearTable[gearId].isPortable ? 'gear' : 'scene-object' : 'no-item',
    } },
  })) };
}

/** Provides ten equal percentile bands for catalogs that have ten outcomes. */
function tenPercentBands(ids: readonly GearId[]): Row[] {
  return ids.map((id, index) => [index * 10 + 1, (index + 1) * 10, id]);
}

export const equipmentRollId = 'discover-equipment';

export const itemTables = {
  consumables: itemTable('consumables', tenPercentBands(['food', 'water', 'ammunition', 'first-aid-supplies',
    'medicine', 'antitoxin', 'fuel', 'batteries', 'repair-supplies', 'hygiene-supplies'])),
  equipment: itemTable('equipment', [
    [1, 7, 'lockpicks'], [8, 14, 'two-way-radio'], [15, 23, 'mobile-phone'], [24, 37, 'flashlight'],
    [38, 44, 'binoculars'], [45, 54, 'street-map'], [55, 66, 'rope'], [67, 70, 'gas-mask'],
    [71, 79, 'bedroll'], [80, 89, 'first-aid-kit'], [90, 93, 'shooters-earmuffs'],
    [94, 97, 'duty-belt'], [98, 100, 'handcuffs'],
  ]),
  armor: itemTable('armor', [[1, 10, null], [11, 30, 'civilian-vest'], [31, 40, 'civilian-helmet'],
    [41, 60, 'knee-pads'], [61, 70, 'elbow-pads'], [71, 80, 'leather-jacket'],
    [81, 90, 'military-vest'], [91, 100, 'military-helmet']]),
  clothing: itemTable('clothing', [[1, 10, 'top'], [11, 30, 'pants'], [31, 40, 'footwear'],
    [41, 60, 'jacket'], [61, 70, 'raincoat'], [71, 80, 'heavy-jacket'], [81, 90, 'warm-hat'], [91, 100, 'gloves']]),
  tools: itemTable('tools', [[1, 20, 'homeowners-tools'], [21, 40, 'woodworkers-tools'],
    [41, 60, 'electrical-tools'], [61, 80, 'electronics-tools'], [81, 90, 'vehicle-tools'], [91, 100, 'medical-tools']]),
  vehicles: itemTable('vehicles', [[1, 20, 'motorcycle'], [21, 40, 'bicycle'], [41, 60, 'consumer-car'],
    [61, 70, 'light-military-vehicle'], [71, 80, 'heavy-military-vehicle'], [81, 90, 'armored-car'],
    [91, 100, 'construction-vehicle']]),
} as const;

/** Resolves a catalog table using the shared resolver. No Armor returns no item. */
export function rollCatalogItem(table: keyof typeof itemTables, roll: (expression: string) => number) {
  const result = resolveRollTable([...Object.values(itemTables), lightSourceTable], table, roll);
  return result.kind === 'no-item' ? undefined : findGear(result.id);
}
