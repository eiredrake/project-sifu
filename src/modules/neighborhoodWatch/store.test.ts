import { afterEach, expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { validateSnapshot } from '../../ui/gameSaves';

afterEach(() => vi.restoreAllMocks());

/** Represents a saved bodega after the old discovery flow revealed its type. */
function savedStore(condition: 'active' | 'abandoned'): NeighborhoodWatchState {
  const initial = createInitialState('Tester');
  const rolls = [.99, .1];
  const scene = generateScene('BA', 'Store', () => rolls.shift() ?? 0);
  return { ...initial, isCharacterCreated: true, currentLocationId: 'BA',
    discoveredLocations: { BA: 'Store' }, locationNames: { BA: 'Bodega' }, scenes: { BA: scene },
    inventory: [...initial.inventory, { itemId: 'money', quantity: 5 }],
    world: { locations: { BA: { name: 'Bodega', type: 'Store', condition, foodStock: 4 } }, missions: {} },
  };
}

test('an operating bodega restores its room brief, offers Search, and shares one shop', () => {
  const saved = { state: { currentRoomId: 'BA', pendingRoll: null, moduleState: savedStore('active') }, events: [] };
  const loaded = restoreSession(saved, module);
  expect(loaded.events).toContainEqual(expect.objectContaining({ type: 'textOutput', target: 'locationDescription',
    text: expect.stringContaining('Stocked shelves'),
    actionableItems: expect.arrayContaining([expect.objectContaining({ id: 'shopkeeper:BA', actions: ['buy-supplies'] })]),
  }));
  const description = loaded.events.find((event) => event.type === 'textOutput' && event.target === 'locationDescription');
  expect(description).not.toMatchObject({ text: expect.stringMatching(/collapsed|Status: active/) });
  expect(loaded.events).toContainEqual(expect.objectContaining({ type: 'actionOffered', actionId: 'search-scene' }));
  expect(loaded.events).not.toContainEqual(expect.objectContaining({ actionId: 'discover-equipment' }));
  const merchant = performAction(loaded.state, 'shopkeeper:BA', 'buy-supplies', module);
  const dashboard = selectAction(loaded.state, 'world:buy', module);
  expect(merchant).toEqual(dashboard);
  expect(dashboard.state).toEqual(loaded.state);
  expect(dashboard.events).toContainEqual(expect.objectContaining({ type: 'formRequested',
    form: expect.objectContaining({ title: 'Bodega Supplies', fields: expect.arrayContaining([
      expect.objectContaining({ action: expect.objectContaining({ id: 'world:buy-food', label: 'Buy Food ($2)' }) }),
    ]) }),
  }));
  const bought = selectAction(loaded.state, 'world:buy-food', module);
  const reopened = restoreSession(JSON.parse(JSON.stringify(bought)), module);
  expect(reopened.state.moduleState).toMatchObject({ inventory: expect.arrayContaining([
    { itemId: 'money', quantity: 3 }, { itemId: 'food', quantity: 4 },
  ]), world: { locations: { BA: { foodStock: 3 } } } });
});

test('a legacy Equipment prompt becomes an abandoned store Search and pays out once', () => {
  const saved = { state: { currentRoomId: 'BA', pendingRoll: {
    actionId: 'discover-equipment', diceExpression: '1d100',
  }, moduleState: savedStore('abandoned') }, events: [] };
  validateSnapshot(saved, module);
  const loaded = restoreSession(saved, module);
  expect(loaded.state.pendingRoll).toBeNull();
  expect(loaded.events).toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringContaining('A display has collapsed') }));
  expect(loaded.events).not.toContainEqual(expect.objectContaining({ actionId: 'world:buy' }));
  expect(() => performAction(loaded.state, 'shopkeeper:BA', 'buy-supplies', module)).toThrow('unavailable');
  const pending = selectAction(loaded.state, 'search-scene', module);
  const resumed = restoreSession(JSON.parse(JSON.stringify(pending)), module);
  vi.spyOn(Math, 'random').mockReturnValue(.99);
  const found = submitRoll(resumed.state, [7], module);
  expect(found.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ presentation: 'scene-result', message: expect.stringContaining('Handcuffs') }) }));
  expect(module.gameLog?.(found.state)).toContainEqual(expect.objectContaining({ text: expect.stringContaining('Handcuffs') }));
  const pickedUp = performAction(found.state, 'BA:equipment:handcuffs', 'pick-up', module);
  const afterReload = restoreSession(JSON.parse(JSON.stringify(pickedUp)), module);
  expect(afterReload.state.moduleState).toMatchObject({ scenes: { BA: {
    searched: true, discoveryId: 'store-equipment-resolved', visibleGear: [],
  } }, inventory: expect.arrayContaining([expect.objectContaining({ itemId: 'handcuffs', quantity: 1 })]) });
  expect(selectAction(afterReload.state, 'search-scene', module).events).toEqual([]);
  const away = selectAction(afterReload.state, 'travel:BB', module);
  const park = submitRoll(away.state, [74], module);
  const revisit = selectAction(park.state, 'travel:BA', module);
  expect(revisit.state.currentRoomId).toBe('BA');
  expect(selectAction(revisit.state, 'search-scene', module).events).toEqual([]);
  expect(revisit.state.moduleState).toMatchObject({ scenes: { BA: { visibleGear: [] } } });
});
