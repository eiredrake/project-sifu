import { expect, test, vi } from 'vitest';
import type { InventoryStack } from '../../engine/character';
import { hasAllTags } from '../../engine/tags';
import { withCreationPoints } from './creationTestFixtures';
import { carryingCapacity, changeInventory, stackReference } from './capacity';
import { wornImmunities } from './wornProtection';
import { beginAttack, mugger, rollFight, startFight } from './melee';
import { startRoll } from '../../engine/startRoll';
import { submitRoll } from '../../engine/submitRoll';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { findGear, gearTable } from './gear';
import { itemTables, rollCatalogItem } from './itemTables';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import type { NeighborhoodWatchState } from './state';

const expected = {
  consumables: ['food', 'water', 'ammunition', 'first-aid-supplies', 'medicine',
    'antitoxin', 'fuel', 'batteries', 'repair-supplies', 'hygiene-supplies'],
  armor: [undefined, 'civilian-vest', 'civilian-vest', 'civilian-helmet', 'knee-pads',
    'knee-pads', 'elbow-pads', 'leather-jacket', 'military-vest', 'military-helmet'],
  clothing: ['top', 'pants', 'pants', 'footwear', 'jacket', 'jacket', 'raincoat', 'heavy-jacket', 'warm-hat', 'gloves'],
  tools: ['homeowners-tools', 'homeowners-tools', 'woodworkers-tools', 'woodworkers-tools',
    'electrical-tools', 'electrical-tools', 'electronics-tools', 'electronics-tools', 'vehicle-tools', 'medical-tools'],
  vehicles: ['motorcycle', 'motorcycle', 'bicycle', 'bicycle', 'consumer-car', 'consumer-car',
    'light-military-vehicle', 'heavy-military-vehicle', 'armored-car', 'construction-vehicle'],
} satisfies Record<Exclude<keyof typeof itemTables, 'equipment'>, readonly (string | undefined)[]>;

test.each(Object.keys(expected) as (keyof typeof expected)[])(
  'every face of %s resolves exactly once', (table) => {
    expect(Array.from({ length: 100 }, (_, index) => {
      const dice = vi.fn(() => index + 1);
      const result = rollCatalogItem(table, dice);
      expect(dice).toHaveBeenCalledExactlyOnceWith('1d100');
      return result?.id;
    })).toEqual(expected[table].flatMap((id) => Array<string | undefined>(10).fill(id)));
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
      ...scene, visibleGear: [{ id: 'kit', gearId: rollCatalogItem('equipment', () => 89)?.id },
        { id: 'car', gearId: rollCatalogItem('vehicles', () => 45)?.id }],
    } },
  } };
  expect(() => performAction(location, 'car', 'pick-up', module)).toThrow('no longer available');
  const pickedUp = performAction(location, 'kit', 'pick-up', module);
  expect(pickedUp.state.moduleState).toMatchObject({
    inventory: expect.arrayContaining([{ itemId: 'first-aid-kit', instanceId: 'kit', quantity: 1 }]),
    scenes: { AA: { visibleGear: [{ id: 'car', gearId: 'consumer-car' }] } },
  });
});

test('every Equipment roll is covered exactly once with its authored weight', () => {
  const expected = [
    ['lockpicks', 7], ['two-way-radio', 7], ['mobile-phone', 9], ['flashlight', 14],
    ['binoculars', 7], ['street-map', 10], ['rope', 12], ['gas-mask', 4], ['bedroll', 9],
    ['first-aid-kit', 10], ['shooters-earmuffs', 4], ['duty-belt', 4], ['handcuffs', 3],
  ] as const;
  const faces = expected.flatMap(([id, count]) => Array<string>(count).fill(id));
  expect(faces).toHaveLength(100);
  for (const [index, id] of faces.entries()) {
    const face = index + 1;
    expect(itemTables.equipment.rows.filter(({ min, max }) => face >= min && face <= max)).toHaveLength(1);
    const roll = vi.fn(() => face);
    expect(rollCatalogItem('equipment', roll)?.id).toBe(id);
    expect(roll).toHaveBeenCalledExactlyOnceWith('1d100');
  }
  expect(rollCatalogItem('equipment', () => 100)?.name).toBe('Handcuffs');
  expect(gearTable.handcuffs.restraint).toEqual({ requiresHumanoid: true, excludesSpectral: true });
});

test('Store equipment accepts manual d100 results and preserves the item across reload', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  try {
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
    const picked = selectAction(created.state, 'AA', module);
    const entered = selectAction(picked.state, 'begin', module);
    const store = submitRoll(entered.state, [53], module);
    const offer = store.events.find((event) => event.type === 'rollOffered');
    if (!offer) throw new Error('Expected an Equipment offer.');
    const pending = startRoll(store.state, offer);
    module.gameViews?.validate(pending);
    for (const invalid of [0, 100.5, 101]) {
      expect(() => submitRoll(pending, [invalid], module)).toThrow(RangeError);
    }
    const generated = submitRoll(pending, [100], module);
    const saved = restoreSession(JSON.parse(JSON.stringify(generated)), module);
    expect(saved.state.moduleState).toMatchObject({
      scenes: { AA: { visibleGear: [{ id: 'AA:equipment:handcuffs', gearId: 'handcuffs' }] } },
    });
    expect(saved.events.some((event) => event.type === 'rollOffered')).toBe(false);
    const state = generated.state.moduleState as NeighborhoodWatchState;
    const generatedScene = state.scenes?.AA;
    if (!generatedScene) throw new Error('Expected a discovered Store.');
    const legacy = restoreSession({ ...generated, state: { ...generated.state, moduleState: {
      ...state, inventory: [...state.inventory, { itemId: 'gas-mask', quantity: 1 }],
      scenes: { AA: { ...generatedScene, discoveryId: 'store-loot',
        visibleGear: [{ id: 'AA:flashlight', gearId: 'flashlight' }] } },
    } } }, module);
    expect(legacy.state.moduleState).toMatchObject({
      inventory: expect.arrayContaining([{ itemId: 'gas-mask', quantity: 1 }]),
      scenes: { AA: { visibleGear: [{ id: 'AA:flashlight', gearId: 'flashlight' }] } },
    });
    expect(legacy.events.some((event) => event.type === 'rollOffered')).toBe(false);
  } finally {
    random.mockRestore();
  }
});

test('worn earmuffs stop sound damage while carrying them leaves damage resolution intact', () => {
  const state = startSession(module).state.moduleState as NeighborhoodWatchState;
  const earmuffs = { itemId: 'shooters-earmuffs', quantity: 1 };
  const carried = { ...state, isCharacterCreated: true, inventory: [earmuffs] };
  const worn = changeInventory(carried, 'inventory:equip:0:' + stackReference(earmuffs));
  const enemy = { ...mugger, weapon: { ...mugger.weapon, type: 'sound' as const } };
  for (const [session, protectedByGear] of [[carried, false], [worn, true]] as const) {
    const player = { ...mugger, wornImmunities: wornImmunities(session) };
    const attack = beginAttack({ ...startFight(player, enemy), acting: 'enemy' }, 'Dodge');
    const hit = rollFight(attack, 8);
    expect(Boolean(hit.immunityMessage)).toBe(protectedByGear);
    if (protectedByGear) expect(hit.fight.fighters.player.health).toBe(player.health);
    else expect(hit.fight.phase).toBe('absorb');
  }
});

test('the Duty Belt adds five small-item slots and cannot be removed while needed', () => {
  const state = startSession(module).state.moduleState as NeighborhoodWatchState;
  const belt = { itemId: 'duty-belt', quantity: 1 };
  const carried = { ...state, isCharacterCreated: true, inventory: [belt, { itemId: 'lockpicks', quantity: 12 }] };
  expect(carryingCapacity(carried).total).toBe(10);
  const worn = changeInventory(carried, 'inventory:equip:0:' + stackReference(belt));
  expect(carryingCapacity(worn)).toMatchObject({ total: 15, used: 12, excess: 0 });
  expect(carryingCapacity({ ...worn, inventory: [{ itemId: 'rope', quantity: 6 }] }).excess).toBe(2);
  expect(() => changeInventory(worn, 'inventory:remove:belt:' + stackReference(belt))).toThrow('Free up 3 slots');
});
