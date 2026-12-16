import { expect, test, vi } from 'vitest';
import type { InventoryStack } from '../../engine/character';
import { hasAllTags } from '../../engine/tags';
import { performAction, startSession } from '../../engine/session';
import { findGear, gearTable } from './gear';
import { itemTables, rollCatalogItem } from './itemTables';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import type { NeighborhoodWatchState } from './state';

const expected = {
  consumables: ['food', 'water', 'ammunition', 'first-aid-supplies', 'medicine',
    'antitoxin', 'fuel', 'batteries', 'repair-supplies', 'hygiene-supplies'],
  equipment: ['lockpicks', 'two-way-radio', 'mobile-phone', 'flashlight', 'binoculars',
    'street-map', 'rope', 'gas-mask', 'bedroll', 'first-aid-kit'],
  armor: [undefined, 'civilian-vest', 'civilian-vest', 'civilian-helmet', 'knee-pads',
    'knee-pads', 'elbow-pads', 'leather-jacket', 'military-vest', 'military-helmet'],
  clothing: ['top', 'pants', 'pants', 'footwear', 'jacket', 'jacket', 'raincoat', 'heavy-jacket', 'warm-hat', 'gloves'],
  tools: ['homeowners-tools', 'homeowners-tools', 'woodworkers-tools', 'woodworkers-tools',
    'electrical-tools', 'electrical-tools', 'electronics-tools', 'electronics-tools', 'vehicle-tools', 'medical-tools'],
  vehicles: ['motorcycle', 'motorcycle', 'bicycle', 'bicycle', 'consumer-car', 'consumer-car',
    'light-military-vehicle', 'heavy-military-vehicle', 'armored-car', 'construction-vehicle'],
} satisfies Record<keyof typeof itemTables, readonly (string | undefined)[]>;

test.each(Object.keys(expected) as (keyof typeof itemTables)[])(
  'every face of %s resolves exactly once', (table) => {
    expect(Array.from({ length: 10 }, (_, index) => {
      const dice = vi.fn(() => index + 1);
      const result = rollCatalogItem(table, dice);
      expect(dice).toHaveBeenCalledExactlyOnceWith('1d10');
      return result?.id;
    })).toEqual(expected[table]);
  },
);

test('saved IDs, data, and weapon tags resolve through the catalog', () => {
  const legacy: InventoryStack[] = JSON.parse('[{"itemId":"food","quantity":2},{"itemId":"water","quantity":1},' +
    '{"itemId":"cheap-katana","quantity":1},{"itemId":"mobile-phone","quantity":1}]');
  expect(legacy.map(({ itemId }) => findGear(itemId)?.name)).toEqual(['Food', 'Water', 'Cheap Katana', 'Cellphone']);
  for (const [id, item] of Object.entries(gearTable)) {
    expect(item).toMatchObject({ id, name: expect.any(String), description: expect.any(String) });
  }
  expect(gearTable['military-vest'].armorBonus).toBe(2);
  expect(gearTable['warm-hat'].clothingNote).toBe(2);
  expect(gearTable['hand-to-hand']).toMatchObject({ baseDamage: 0, damageType: 'blunt', isPortable: false });
  expect(gearTable.grenade).toMatchObject({ baseDamage: 4, notes: 'Affects groups of enemies.' });
  expect(hasAllTags(gearTable.grenade, ['neighborhood-watch:weapon', 'neighborhood-watch:ranged',
    'neighborhood-watch:thrown', 'neighborhood-watch:blast', 'neighborhood-watch:short-range'])).toBe(true);
});

test('a rolled portable item is picked up by instance ID while a vehicle stays in the scene', () => {
  const game = startSession(module);
  const state = game.state.moduleState as NeighborhoodWatchState;
  const scene = generateScene('AA', 'Store', () => 0);
  const location = { ...game.state, currentRoomId: 'AA', moduleState: { ...state,
    isCharacterCreated: true, discoveredLocations: { AA: 'Store' }, scenes: { AA: {
      ...scene, visibleGear: [{ id: 'kit', gearId: rollCatalogItem('equipment', () => 10)?.id },
        { id: 'car', gearId: rollCatalogItem('vehicles', () => 5)?.id }],
    } },
  } };
  expect(() => performAction(location, 'car', 'pick-up', module)).toThrow('no longer available');
  const pickedUp = performAction(location, 'kit', 'pick-up', module);
  expect(pickedUp.state.moduleState).toMatchObject({
    inventory: expect.arrayContaining([{ itemId: 'first-aid-kit', instanceId: 'kit', quantity: 1 }]),
    scenes: { AA: { visibleGear: [{ id: 'car', gearId: 'consumer-car' }] } },
  });
});
