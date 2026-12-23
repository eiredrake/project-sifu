import { afterEach, expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import { mugger, startFight } from './melee';
import { visitWorld } from './world';
import { generateScene } from './sceneTables';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { validateSnapshot } from '../../ui/gameSaves';

afterEach(() => vi.restoreAllMocks());

/** Represents a saved bodega after the old discovery flow revealed its type. */
function savedStore(condition: 'active' | 'abandoned'): NeighborhoodWatchState {
  const initial = createInitialState('Tester');
  const rolls = [.99, .1];
  const scene = generateScene('BA-i', 'Store', () => rolls.shift() ?? 0);
  return { ...initial, isCharacterCreated: true, currentLocationId: 'BA-i',
    discoveredLocations: { BA: 'Store', 'BA-i': 'Store' }, locationNames: { 'BA-i': 'Bodega' }, scenes: { 'BA-i': scene },
    inventory: [...initial.inventory, { itemId: 'money', quantity: 5 }],
    world: { locations: { BA: { name: 'Bodega', type: 'Store', condition }, 'BA-i': { name: 'Bodega', type: 'Store', condition, foodStock: 4 } }, missions: {} },
  };
}

test('an operating bodega restores its room brief, locks Search, and shares one shop', () => {
  const saved = { state: { currentRoomId: 'BA-i', pendingRoll: null, moduleState: savedStore('active') }, events: [] };
  const loaded = restoreSession(saved, module);
  expect(loaded.events).toContainEqual(expect.objectContaining({ type: 'textOutput', target: 'locationDescription',
    text: expect.stringContaining('Stocked shelves'),
    actionableItems: expect.arrayContaining([expect.objectContaining({ id: 'occupant:BA-i', actions: ['talk-to', 'buy-supplies'] })]),
  }));
  const description = loaded.events.find((event) => event.type === 'textOutput' && event.target === 'locationDescription');
  expect(description).not.toMatchObject({ text: expect.stringMatching(/collapsed|Status: active/) });
  expect(loaded.events).not.toContainEqual(expect.objectContaining({ type: 'actionOffered', actionId: 'search-scene' }));
  expect(description).toMatchObject({ text: expect.stringContaining('Are you planning to buy something?') });
  expect(loaded.events).not.toContainEqual(expect.objectContaining({ actionId: 'discover-equipment' }));
  const merchant = performAction(loaded.state, 'occupant:BA-i', 'buy-supplies', module);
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
  ]), world: { locations: { 'BA-i': { foodStock: 3 } } } });
});

test('a legacy Equipment prompt becomes an abandoned store Search and pays out once', () => {
  const saved = { state: { currentRoomId: 'BA-i', pendingRoll: {
    actionId: 'discover-equipment', diceExpression: '1d100',
  }, moduleState: savedStore('abandoned') }, events: [] };
  validateSnapshot(saved, module);
  const loaded = restoreSession(saved, module);
  expect(loaded.state.pendingRoll).toBeNull();
  expect(loaded.events).toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringContaining('A display has collapsed') }));
  expect(loaded.events).not.toContainEqual(expect.objectContaining({ actionId: 'world:buy' }));
  expect(() => performAction(loaded.state, 'occupant:BA-i', 'buy-supplies', module)).toThrow('unavailable');
  const pending = selectAction(loaded.state, 'search-scene', module);
  const resumed = restoreSession(JSON.parse(JSON.stringify(pending)), module);
  vi.spyOn(Math, 'random').mockReturnValue(.99);
  const found = submitRoll(resumed.state, [7], module);
  expect(found.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ presentation: 'scene-result', message: expect.stringContaining('Handcuffs') }) }));
  expect(module.gameLog?.(found.state)).toContainEqual(expect.objectContaining({ text: expect.stringContaining('Handcuffs') }));
  const pickedUp = performAction(found.state, 'BA-i:search:loot', 'pick-up', module);
  const afterReload = restoreSession(JSON.parse(JSON.stringify(pickedUp)), module);
  expect(afterReload.state.moduleState).toMatchObject({ scenes: { 'BA-i': {
    searched: true, discoveryId: 'store-equipment', visibleGear: [],
  } }, inventory: expect.arrayContaining([expect.objectContaining({ itemId: 'handcuffs', quantity: 1 })]) });
  expect(selectAction(afterReload.state, 'search-scene', module).events).toEqual([]);
  const outside = selectAction(afterReload.state, 'building:exit', module);
  const away = selectAction(outside.state, 'travel:BB', module);
  const park = submitRoll(away.state, [74], module);
  const returned = selectAction(park.state, 'travel:BA', module);
  const revisit = selectAction(returned.state, 'building:enter', module);
  expect(revisit.state.currentRoomId).toBe('BA-i');
  expect(selectAction(revisit.state, 'search-scene', module).events).toEqual([]);
  expect(revisit.state.moduleState).toMatchObject({ scenes: { 'BA-i': { visibleGear: [] } } });
});


test('a fresh visit assigns occupants to operating buildings', () => {
  for (const [type, role] of [
    ['Store', 'shopkeeper'], ['House', 'resident'], ['Hospital', 'staff member'], ['Holy Place', 'caretaker'],
  ] as const) {
    const session = savedStore('active');
    const name = type === 'Store' ? 'Bodega' : type;
    const entered = visitWorld({ ...session, discoveredLocations: { 'BA-i': type },
      scenes: { 'BA-i': generateScene('BA-i', type, () => 0) },
      world: { locations: { 'BA-i': { name, type } }, missions: {} },
    }, () => 0);
    const view = restoreSession({ state: { currentRoomId: 'BA-i', pendingRoll: null,
      moduleState: entered }, events: [] }, module);
    expect(view.events).toContainEqual(expect.objectContaining({ target: 'locationDescription',
      text: expect.stringContaining('the ' + role), actionableItems: expect.arrayContaining([
        expect.objectContaining({ id: 'occupant:BA-i', actions: expect.arrayContaining(['talk-to']) }),
      ]) }));
    expect(view.state.moduleState).toMatchObject({ world: { locations: { 'BA-i': {
      occupant: { name: expect.any(String) },
    } } } });
  }
});

test('a saved shopkeeper locks old Search actions until the battery quest grants access', () => {
  const store = savedStore('active');
  const initial = { ...store, world: { ...store.world!, locations: { 'BA-i': {
    ...store.world!.locations['BA-i']!, occupant: { id: 'occupant:BA-i', name: 'Luis Vega' },
  } } } };
  const saved = { state: { currentRoomId: 'BA-i', pendingRoll: { actionId: 'search-scene', diceExpression: '1d10' },
    moduleState: { ...initial, inventory: [...initial.inventory, { itemId: 'batteries', quantity: 1 }] },
  }, events: [] };
  const loaded = restoreSession(saved, module);
  expect(loaded.state.pendingRoll).toBeNull();
  const random = vi.spyOn(Math, 'random').mockReturnValue(.01);
  const blocked = selectAction(loaded.state, 'search-scene', module);
  expect(blocked.state).toEqual(loaded.state);
  expect(blocked.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ message: 'The shopkeeper asks, “Are you planning to buy something?”' }) }));
  expect(random).not.toHaveBeenCalled();
  const talk = performAction(loaded.state, 'occupant:BA-i', 'talk-to', module);
  expect(talk.events).toContainEqual(expect.objectContaining({ type: 'formRequested',
    form: expect.objectContaining({ fields: expect.arrayContaining([
      expect.objectContaining({ action: { id: 'mission:accept:access:BA-i', label: 'Accept' } }),
    ]) }),
  }));
  const accepted = selectAction(loaded.state, 'mission:accept:access:BA-i', module);
  const complete = selectAction(accepted.state, 'mission:complete:access:BA-i', module);
  const reopened = restoreSession(JSON.parse(JSON.stringify(complete)), module);
  expect(reopened.state.moduleState).toMatchObject({ world: {
    missions: { 'access:BA-i': { status: 'complete' } },
    locations: { 'BA-i': { occupant: { name: 'Luis Vega', searchAllowed: true }, foodStock: 4 } },
  } });
  expect(reopened.events).toContainEqual(expect.objectContaining({ type: 'actionOffered', actionId: 'search-scene' }));
  const pending = selectAction(reopened.state, 'search-scene', module);
  const searched = submitRoll(pending.state, [9], module);
  expect(random).toHaveBeenCalledTimes(2);
  const result = restoreSession(JSON.parse(JSON.stringify(searched)), module);
  expect(result.state.moduleState).toMatchObject({ scenes: { 'BA-i': { searched: true,
    visibleGear: [{ id: 'BA-i:search:loot', gearId: 'flashlight', quantity: 1 }],
  } }, world: { locations: { 'BA-i': { foodStock: 4 } } } });
  expect(selectAction(result.state, 'search-scene', module).events).toEqual([]);
  expect(() => selectAction(result.state, 'mission:complete:access:BA-i', module)).toThrow('unavailable');
});


test('defeating the controlling looters opens Search, while unrelated defeats leave permission locked', () => {
  const initial = savedStore('active');
  const fight = startFight(mugger, mugger);
  const defeated = { ...fight, phase: 'finished' as const,
    fighters: { ...fight.fighters, enemy: { ...fight.fighters.enemy, health: 0 } } };
  for (const id of ['looters', 'mugger']) {
    const session = { ...initial,
      world: { ...initial.world!, locations: { 'BA-i': {
        ...initial.world!.locations['BA-i']!, danger: 'Looters',
      } } },
      scenes: { 'BA-i': { ...initial.scenes!['BA-i']!, encounter: {
        kind: 'npc' as const, id, statBlockId: id,
      }, melee: defeated } },
    };
    const loaded = restoreSession({ state: { currentRoomId: 'BA-i', pendingRoll: null,
      moduleState: session }, events: [] }, module);
    const search = selectAction(loaded.state, 'search-scene', module);
    expect(search.state.pendingRoll?.actionId).toBe(id === 'looters' ? 'search-scene' : undefined);
  }
});


test('a holy place explains personal Power recovery before the caretaker’s errand', () => {
  const session = savedStore('active');
  const loaded = restoreSession({ state: { currentRoomId: 'BA-i', pendingRoll: null, moduleState: {
    ...session, discoveredLocations: { 'BA-i': 'Holy Place' }, locationNames: {},
    scenes: { 'BA-i': generateScene('BA-i', 'Holy Place', () => 0) },
    world: { locations: { 'BA-i': { name: 'Holy Place', type: 'Holy Place', condition: 'active' } }, missions: {} },
    character: { ...session.character, fields: { ...session.character.fields, power: 7, powerMax: 12 } },
  } }, events: [] }, module);
  expect(loaded.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('You can replenish your Power Pool here.'),
  }));
  expect(loaded.events).toContainEqual(expect.objectContaining({
    actionId: 'world:restore', label: 'Replenish Power Pool',
  }));
  const dialogue = performAction(loaded.state, 'occupant:BA-i', 'talk-to', module);
  const prompt = dialogue.events.find((event) => event.type === 'formRequested');
  expect(prompt?.form.fields.slice(0, 2).map(({ id }) => id)).toEqual(['power-recovery', 'request']);
  const recovered = selectAction(loaded.state, 'world:restore', module);
  expect(recovered.state.moduleState).toMatchObject({ character: { fields: { power: 12 } } });
  expect(recovered.events).toContainEqual(expect.objectContaining({
    toast: expect.objectContaining({ message: 'Your Power Pool is replenished (12/12).' }),
  }));
  const full = selectAction(recovered.state, 'world:restore', module);
  expect(full.state).toEqual(recovered.state);
  expect(full.events).toContainEqual(expect.objectContaining({
    toast: expect.objectContaining({ message: 'Your Power Pool is already full (12/12).' }),
  }));
});
