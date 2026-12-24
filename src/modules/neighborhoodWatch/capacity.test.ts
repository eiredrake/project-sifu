import { expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { carryingCapacity } from './capacity';
import { withCreationPoints } from './creationTestFixtures';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import type { CarriedStack, NeighborhoodWatchState } from './state';
import type { EngineResult } from '../../engine/applyModuleRequests';

/** Creates an ordinary saved character with fixture inventory. */
function saved(inventory: readonly CarriedStack[]): EngineResult {
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  return { ...created, state: { ...created.state, moduleState: { ...stateOf(created), inventory } } };
}

/** Reads the persistent Neighborhood Watch state for the test. */
function stateOf(snapshot: EngineResult): NeighborhoodWatchState {
  return snapshot.state.moduleState as NeighborhoodWatchState;
}

/** Runs a module-provided inventory action using its actual character-screen label. */
function act(snapshot: EngineResult, label: string): EngineResult {
  const action = module.gameViews!.character(snapshot.state)?.inventoryRows?.flatMap(({ commands }) => commands).find((entry) => entry.label === label);
  if (!action) throw new Error('Missing inventory action ' + label);
  const result = selectAction(snapshot.state, action.id, module);
  if (action.kind !== 'Discard') return result;
  const quantity = label.split('×').at(-1)!;
  return submitForm(result.state, action.id, { quantity }, module);
}

test('equipment stacks to 25 slots, and cannot be removed or swapped when it would overflow', () => {
  const original = saved([{ itemId: 'adult-backpack', quantity: 1 }, { itemId: 'jacket', quantity: 1 },
    { itemId: 'small-bag', quantity: 1 }, { itemId: 'child-backpack', quantity: 1 }]);
  const equipped = act(act(original, 'Equip Adult Backpack'), 'Equip Jacket');
  expect(carryingCapacity(stateOf(equipped))).toMatchObject({ total: 25, used: 3, available: 22 });

  const loaded = { ...equipped, state: { ...equipped.state, moduleState: { ...stateOf(equipped),
    inventory: [...stateOf(equipped).inventory, { itemId: 'rifle', quantity: 6 }],
  } } };
  expect(() => act(loaded, 'Unequip Adult Backpack')).toThrow('Free up 9 slots');
  expect(() => act(loaded, 'Equip Small Bag')).toThrow('Free up 6 slots');
  const restored = restoreSession(JSON.parse(JSON.stringify(loaded)), module);
  expect(stateOf(restored)).toEqual(stateOf(loaded));
  expect(module.gameViews?.character(restored.state)?.fields).toContainEqual(expect.objectContaining({
    label: 'Inventory', value: expect.stringContaining('21 / 25 slots used'),
  }));
});

test('ammo counts by type, and survival consumption from six rations frees a slot', () => {
  expect(carryingCapacity({ inventory: [{ itemId: 'pistol-ammunition', quantity: 5000 },
    { itemId: 'pistol-ammunition', quantity: 1 }, { itemId: 'rifle-ammunition', quantity: 1 }] }).used).toBe(2);
  const initial = saved([{ itemId: 'water', quantity: 4 }, { itemId: 'water', quantity: 2 },
    { itemId: 'food', quantity: 6 }]);
  const entered = selectAction(selectAction(initial.state, 'AA', module).state, 'begin', module);
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const start = submitRoll(entered.state, [53], module);
    const state = { ...stateOf(start), blocksTraveled: 15 };
    const next = selectAction({ ...start.state, moduleState: state }, 'travel:BA', module);
    expect(carryingCapacity(state).used).toBe(4);
    expect(carryingCapacity(stateOf(next)).used).toBe(3);
    expect(stateOf(next).inventory[0]).toMatchObject({ itemId: 'water', quantity: 3 });
  } finally {
    random.mockRestore();
  }
});

test('overloaded legacy saves keep their stacks and can reduce them, while full pickups stay in the scene', () => {
  const legacy = saved([{ itemId: 'book', quantity: 11 }]);
  const restored = restoreSession(JSON.parse(JSON.stringify(legacy)), module);
  expect(carryingCapacity(stateOf(restored)).excess).toBe(1);
  expect(stateOf(restored).inventory).toEqual([{ itemId: 'book', quantity: 11 }]);
  expect(carryingCapacity(stateOf(act(restored, 'Discard discarded book ×11'))).excess).toBe(0);

  const scene = { ...generateScene('AA', 'Store', () => 0),
    visibleGear: [{ id: 'kit', gearId: 'first-aid-kit' as const }] };
  const full = { ...legacy.state, currentRoomId: 'AA', moduleState: { ...stateOf(legacy),
    inventory: [{ itemId: 'book', quantity: 9 }], discoveredLocations: { AA: 'Store' }, scenes: { AA: scene },
  } };
  const rejected = performAction(full, 'kit', 'pick-up', module);
  expect(rejected.events).toEqual([{ type: 'toastRequested', toast: {
    kind: 'error', message: 'No room for First Aid Kit. Free up 1 slot.',
  } }]);
  expect(rejected.state).toEqual(full);
});


test('Police Officer clothing and armor are worn, and equipping one pistol leaves a spare carried', () => {
  const draft = startSession(module);
  const kit = selectAction(withCreationPoints(draft.state, 3), 'creation:kit:police-officer', module);
  const officer = submitForm(kit.state, 'create-character', { name: 'Police Officer' }, module);
  expect(carryingCapacity(stateOf(officer)).used).toBe(8);
  const issued = stateOf(officer).inventory.map((stack) => stack.itemId === 'small-pistol'
    ? { ...stack, instanceId: 'issued' } : stack);
  const withSpare = { ...officer, state: { ...officer.state, moduleState: { ...stateOf(officer),
    inventory: [...issued, { itemId: 'small-pistol', instanceId: 'spare', quantity: 1 }],
  } } };
  expect(carryingCapacity(stateOf(withSpare)).used).toBe(9);
  const restored = restoreSession(JSON.parse(JSON.stringify(act(withSpare, 'Equip Small Pistol'))), module);
  expect(stateOf(restored).equippedWeaponStack).toMatchObject({ instanceId: 'issued', quantity: 1 });
  expect(stateOf(restored).inventory.filter(({ itemId }) => itemId === 'small-pistol')).toEqual([
    { itemId: 'small-pistol', instanceId: 'spare', quantity: 1 },
  ]);
  expect(carryingCapacity(stateOf(restored)).used).toBe(8);
  expect(module.gameViews?.character(restored.state)?.inventoryRows).toContainEqual(
    expect.objectContaining({ name: 'Small Pistol', status: 'Equipped' }),
  );

  const full = { ...restored, state: { ...restored.state, moduleState: { ...stateOf(restored),
    inventory: [...stateOf(restored).inventory, { itemId: 'book', quantity: 7 }],
  } } };
  expect(() => act(full, 'Unequip Small Pistol')).toThrow('Free up 1 slot.');
  expect(() => act(full, 'Unequip Civilian Vest')).toThrow('Free up 1 slot.');
  expect(stateOf(full).equippedWeaponStack?.instanceId).toBe('issued');
  expect(stateOf(full).capacityGear?.outerLayer?.itemId).toBe('civilian-vest');

  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const entered = selectAction(selectAction(restored.state, 'AA', module).state, 'begin', module);
    const scene = submitRoll(entered.state, [53], module);
    const spawned = selectAction(scene.state, 'melee:spawn:AA:0:opponent', module);
    const turn = submitRoll(submitRoll(spawned.state, [8], module).state, [1], module);
    expect(turn.events).toContainEqual(expect.objectContaining({
      type: 'actionOffered', label: 'Attack!',
    }));
    expect(turn.state.pendingRoll).toBeNull();
    const unarmed = selectAction(turn.state, 'melee:equip:unarmed', module);
    expect(unarmed.events).toContainEqual(expect.objectContaining({
      type: 'actionOffered', label: 'Attack!',
    }));
  } finally {
    random.mockRestore();
  }
});

test('swapping to a smaller weapon rejects the swap when its predecessor will not fit', () => {
  const rifle = act(saved([{ itemId: 'rifle', quantity: 1 }, { itemId: 'small-pistol', quantity: 1 },
    { itemId: 'book', quantity: 9 }]), 'Equip Rifle');
  expect(carryingCapacity(stateOf(rifle)).used).toBe(10);
  expect(() => act(rifle, 'Equip Small Pistol')).toThrow('Free up 2 slots.');
  expect(stateOf(rifle).equippedWeaponStack?.itemId).toBe('rifle');
});

test('a full character can equip a backpack from the scene and cannot swap to a bag that is too small', () => {
  const initial = saved([{ itemId: 'book', quantity: 10 }]);
  const scene = { ...generateScene('AA', 'Road', () => 0), visibleGear: [
    { id: 'pack', gearId: 'adult-backpack' as const },
    { id: 'bag', gearId: 'small-bag' as const },
  ] };
  const full = { ...initial.state, currentRoomId: 'AA', moduleState: { ...stateOf(initial),
    discoveredLocations: { AA: 'Road' }, scenes: { AA: scene },
  } };
  const live = restoreSession({ state: full, events: [] }, module);
  expect(live.events).toContainEqual(expect.objectContaining({ actionableItems: expect.arrayContaining([
    expect.objectContaining({ id: 'pack', actions: ['examine', 'pick-up', 'pick-up-and-equip'] }),
  ]) }));
  expect(performAction(live.state, 'pack', 'pick-up', module).state).toEqual(live.state);
  const wearing = performAction(live.state, 'pack', 'pick-up-and-equip', module);
  const restored = restoreSession(JSON.parse(JSON.stringify(wearing)), module);
  expect(carryingCapacity(stateOf(restored))).toMatchObject({ used: 10, total: 20 });
  expect(stateOf(restored).capacityGear?.bag).toMatchObject({ itemId: 'adult-backpack', instanceId: 'pack' });
  expect(stateOf(restored).scenes?.AA?.visibleGear?.map(({ id }) => id)).toEqual(['bag']);
  const loaded = { ...restored.state, moduleState: { ...stateOf(restored), inventory: [{ itemId: 'book', quantity: 13 }] } };
  const rejected = performAction(loaded, 'bag', 'pick-up-and-equip', module);
  expect(rejected.state).toEqual(loaded);
  expect(rejected.events).toContainEqual(expect.objectContaining({
    toast: expect.objectContaining({ message: expect.stringContaining('Free up') }),
  }));
});
