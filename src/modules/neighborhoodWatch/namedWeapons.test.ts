import { afterEach, expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Prepares a finalized character at a quiet starting tile. */
function start() {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  const picked = selectAction(created.state, 'AA', module);
  return submitRoll(selectAction(picked.state, 'begin', module).state, [53], module);
}

/** Reads the module state of a saved game. */
function data(result: EngineResult) {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Finds the actual inventory action offered by the module. */
function action(result: EngineResult, label: string) {
  const entry = module.gameViews?.character(result.state)?.actions?.find((item) => item.label === label);
  if (!entry) throw new Error('Expected inventory action ' + label);
  return entry.id;
}

/** Round-trips the complete game snapshot. */
function reload(result: EngineResult) {
  const snapshot = JSON.parse(JSON.stringify(result)) as EngineResult;
  module.gameViews?.validate(snapshot.state);
  return restoreSession(snapshot, module);
}

test('ordinary Road loot yields an unnamed Cheap Katana and pickup does not equip it', () => {
  const quiet = start();
  const entered = selectAction(quiet.state, 'travel:BA', module);
  vi.mocked(Math.random).mockReturnValueOnce(0.99).mockReturnValueOnce(0.35);
  const revealed = submitRoll(entered.state, [1], module);
  expect(data(revealed).scenes?.BA?.visibleGear).toEqual([{ id: 'BA:cheap-katana', gearId: 'cheap-katana' }]);
  const pickup = performAction(revealed.state, 'BA:cheap-katana', 'pick-up', module);
  expect(data(pickup).inventory).toContainEqual({ itemId: 'cheap-katana', instanceId: 'BA:cheap-katana', quantity: 1 });
  expect(data(pickup).equippedWeaponStack).toBeUndefined();
  const rolls = [0.7, 0.15];
  expect(generateScene('AA', 'Road', () => rolls.shift() ?? 0).visibleGear?.[0]?.gearId).toBe('cheap-katana');
});

test('renames one of two copies, equips it, and preserves the name for combat after reload', () => {
  const quiet = start();
  const snapshot = { ...quiet, state: { ...quiet.state, moduleState: { ...data(quiet),
    inventory: [{ itemId: 'cheap-katana', quantity: 2 }],
  } } };
  const rename = action(snapshot, 'Rename Cheap Katana');
  const opened = selectAction(snapshot.state, rename, module);
  expect(opened.state).toEqual(snapshot.state);
  expect(opened.events).toContainEqual(expect.objectContaining({ type: 'formRequested',
    form: expect.objectContaining({ title: 'Rename Weapon', presentation: 'prompt' }) }));
  const named = submitForm(snapshot.state, rename, { name: 'Macaronico' }, module);
  expect(data(named).inventory).toEqual([
    { itemId: 'cheap-katana', quantity: 1, customName: 'Macaronico' },
    { itemId: 'cheap-katana', quantity: 1 },
  ]);
  const equipped = reload(selectAction(named.state, action(named, 'Equip Macaronico'), module));
  expect(data(equipped).equippedWeaponStack).toMatchObject({ itemId: 'cheap-katana', customName: 'Macaronico' });
  expect(data(equipped).inventory).toEqual([{ itemId: 'cheap-katana', quantity: 1 }]);
  const spawned = selectAction(equipped.state, 'melee:spawn:AA:0:opponent', module);
  const ready = reload(submitRoll(submitRoll(spawned.state, [8], module).state, [1], module));
  expect(ready.events).toContainEqual(expect.objectContaining({ actionId: 'melee:attack',
    label: expect.stringContaining('Macaronico') }));
  const hit = submitRoll(selectAction(ready.state, 'melee:attack', module).state, [9], module);
  expect(data(hit).scenes?.AA?.melee?.fighters.player.weapon).toMatchObject({
    catalogId: 'cheap-katana', name: 'Macaronico', type: 'slashing', damage: 2,
  });
  expect(module.gameLog?.(hit.state)).toContainEqual(expect.objectContaining({
    text: expect.stringContaining('attacks with Macaronico'),
  }));
  const cleared = submitForm(equipped.state, action(equipped, 'Rename Macaronico (equipped)'), { name: '' }, module);
  expect(data(reload(cleared)).equippedWeaponStack?.customName).toBeUndefined();
  expect(action(cleared, 'Rename Cheap Katana (equipped)')).toBeTruthy();
});

test('old owned copies keep their name and equipped instance while unclaimed loot uses the catalog name', () => {
  const quiet = start();
  const state = data(quiet);
  const old = JSON.parse(JSON.stringify({ ...quiet, state: { ...quiet.state, moduleState: { ...state,
    equippedWeaponId: 'macaronico', equippedWeaponStack: { itemId: 'macaronico', quantity: 1, instanceId: 'equipped' },
    inventory: [{ itemId: 'macaronico', quantity: 1, instanceId: 'spare' }],
    scenes: { AA: { ...state.scenes?.AA, visibleGear: [{ id: 'unclaimed', gearId: 'macaronico' }] } },
  } } })) as EngineResult;
  const migrated = reload(old);
  expect(data(migrated)).toMatchObject({ equippedWeaponId: 'cheap-katana',
    equippedWeaponStack: { itemId: 'cheap-katana', instanceId: 'equipped', customName: 'Macaronico' },
    inventory: [{ itemId: 'cheap-katana', instanceId: 'spare', customName: 'Macaronico' }],
    scenes: { AA: { visibleGear: [{ id: 'unclaimed', gearId: 'cheap-katana' }] } },
  });
  expect(data(reload(migrated))).toEqual(data(migrated));
});
