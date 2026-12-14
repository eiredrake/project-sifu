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
  const action = module.gameViews!.character(snapshot.state)?.actions?.find((entry) => entry.label === label);
  if (!action) throw new Error('Missing inventory action ' + label);
  return selectAction(snapshot.state, action.id, module);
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
    const start = submitRoll(entered.state, [4], module);
    const state = { ...stateOf(start), blocksTraveled: 4 };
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
  expect(() => performAction(full, 'kit', 'pick-up', module)).toThrow('Free up 1 slot');
  expect(full.moduleState.inventory).toHaveLength(1);
  expect(full.moduleState.scenes.AA.visibleGear).toEqual(scene.visibleGear);
});
