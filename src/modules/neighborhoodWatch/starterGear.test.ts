import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { neighborhoodWatchModule as module } from './module';
import { withCreationPoints } from './creationTestFixtures';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Reads the saved character and combat state. */
function stateOf(result: EngineResult): NeighborhoodWatchState {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Selects Street Fighter, reloads the draft, and finalizes it. */
function create(): EngineResult {
  const draft = startSession(module);
  const picked = selectAction(draft.state, 'creation:kit:street-fighter', module);
  expect(stateOf(picked)).toMatchObject({ starterKitId: 'street-fighter',
    character: { fields: { unspentPoints: 50 } },
    inventory: [{ itemId: 'food', quantity: 1 }, { itemId: 'water', quantity: 1 }],
  });
  const resumed = restoreSession(JSON.parse(JSON.stringify(picked)), module);
  expect(resumed.events.find((event) => event.type === 'formRequested')?.form.fields).toContainEqual(
    expect.objectContaining({ id: 'inventory', value: '8 / 10 slots used',
      items: expect.arrayContaining(['Baseball Bat ×1', 'Leather Jacket ×1']) }),
  );
  return submitForm(withCreationPoints(resumed.state), 'create-character', { name: 'Barry' }, module);
}

test('a kit survives draft reload and grants its contents exactly once', () => {
  const created = create();
  const state = stateOf(created);
  expect(state.inventory.map(({ itemId }) => itemId)).toEqual([
    'food', 'water', 'baseball-bat', 'leather-jacket', 'top', 'pants', 'footwear',
  ]);
  expect(module.gameViews?.character(created.state)?.fields).toContainEqual(
    expect.objectContaining({ label: 'Inventory', items: expect.arrayContaining(['Baseball Bat ×1']) }),
  );
  expect(() => submitForm(created.state, 'create-character', { name: 'Barry' }, module)).toThrow();
  expect(stateOf(restoreSession(JSON.parse(JSON.stringify(created)), module)).inventory).toEqual(state.inventory);
});

test('a carried weapon can be equipped for free in combat and persists into the next fight', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const created = create();
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const store = submitRoll(entered.state, [4], module);
  const spawned = selectAction(store.state, 'melee:spawn:AA:0:opponent', module);
  const turn = submitRoll(submitRoll(spawned.state, [8], module).state, [1], module);
  expect(stateOf(turn).scenes?.AA?.melee?.fighters.player.weapon.name).toBe('fists');
  expect(turn.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', label: 'Inventory',
  }));
  const equipped = selectAction(turn.state, 'melee:equip:baseball-bat', module);
  expect(equipped.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', label: 'Attack with Baseball Bat',
  }));
  const attack = selectAction(equipped.state, 'melee:attack', module);
  expect(stateOf(attack).scenes?.AA?.melee?.fighters.player.weapon.damage).toBe(2);
  expect(() => selectAction(attack.state, 'melee:equip:unarmed', module)).toThrow('pending roll');

  const fled = submitRoll(selectAction(equipped.state, 'melee:flee:random', module).state, [9], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(fled)), module);
  const next = submitRoll(restored.state, [4], module);
  const fight = selectAction(next.state, 'melee:spawn:BA:0:opponent', module);
  expect(stateOf(fight)).toMatchObject({ equippedWeaponId: 'baseball-bat',
    scenes: { BA: { melee: { fighters: { player: { weapon: { name: 'Baseball Bat' } } } } } },
  });
});

test('older characters can equip carried weapons and fall back when the last copy is discarded', () => {
  const created = create();
  const legacy = { ...created.state, moduleState: { ...stateOf(created), starterKitId: undefined,
    inventory: [{ itemId: 'macaronico', quantity: 1 }],
  } };
  const equipped = selectAction(legacy, 'inventory:weapon:macaronico', module);
  expect(stateOf(equipped).equippedWeaponId).toBe('macaronico');
  const view = module.gameViews?.character(equipped.state);
  const action = view?.actions?.find(({ label }) => label === 'Discard Macaronico ×1');
  if (!action) throw new Error('Missing inventory action.');
  const discarded = selectAction(equipped.state, action.id, module);
  expect(stateOf(discarded).equippedWeaponId).toBeUndefined();
  expect(module.gameViews?.character(discarded.state)?.fields).toContainEqual({
    label: 'Equipped Weapon', value: 'fists',
  });
});
