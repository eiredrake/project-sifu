import { expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { establishHome } from './world';
import { exportGame, importGame, validateSnapshot } from '../../ui/gameSaves';

test('an occupied house has a separate interior and a mission unlocks approved Search', () => {
  const initial = createInitialState('Barry');
  const state = { currentRoomId: 'BA', pendingRoll: null, moduleState: {
    ...initial, isCharacterCreated: true, currentLocationId: 'BA', blocksTraveled: 4,
    inventory: [{ itemId: 'batteries', quantity: 1 }], discoveredLocations: { BA: 'House' },
    scenes: { BA: generateScene('BA', 'House', () => 0) },
    world: { locations: { BA: { type: 'House', name: 'Corner House', condition: 'active',
      occupant: { id: 'occupant:BA', name: 'Jane Lee' } } },
    missions: { 'access:BA': { status: 'offered', home: 'BA', helpsNeighbors: true } } },
  } };
  const exterior = restoreSession({ state, events: [] }, module);
  expect(exterior.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('Status: Active'),
  }));
  expect(exterior.events).toContainEqual(expect.objectContaining({ actionId: 'building:enter' }));
  const inside = performAction(exterior.state, 'building:BA', 'enter-building', module);
  expect(inside.state.currentRoomId).toBe('BA-i');
  const accepted = selectAction(inside.state, 'mission:accept:access:BA', module);
  const completed = selectAction(accepted.state, 'mission:complete:access:BA', module);
  const snapshot = JSON.parse(JSON.stringify(completed));
  validateSnapshot(snapshot, module);
  const resumed = restoreSession(snapshot, module);
  expect(resumed.state.moduleState).toMatchObject({ blocksTraveled: 4, world: { neighborsStanding: 1,
    locations: { 'BA-i': { occupant: { name: 'Jane Lee', trust: 1 } } },
  } });
  expect(() => selectAction(resumed.state, 'mission:complete:access:BA', module)).toThrow('unavailable');
  const approved = performAction(resumed.state, 'occupant:BA-i', 'authorize-search', module);
  expect(approved.events).toContainEqual(expect.objectContaining({ actionId: 'search-scene' }));
  const outside = selectAction(approved.state, 'building:exit', module);
  expect(outside.state.currentRoomId).toBe('BA');
  const returned = selectAction(outside.state, 'building:enter', module);
  expect(returned.state.moduleState).toMatchObject({ world: {
    locations: { 'BA-i': { occupant: { searchAllowed: true } } },
  } });
});

test('Home offers Rest before repairs and draws return supplies from finite stock', () => {
  const home = establishHome({ ...createInitialState('Barry'), isCharacterCreated: true });
  const entered = selectAction({ currentRoomId: 'AA', pendingRoll: null, moduleState: home }, 'building:enter', module);
  expect(entered.events).toContainEqual(expect.objectContaining({ actionId: 'world:rest' }));
  const rested = selectAction(entered.state, 'world:rest', module);
  const session = rested.state.moduleState as NeighborhoodWatchState;
  const ready = { ...rested.state, moduleState: { ...session, inventory: [], world: { ...session.world!,
    locations: { ...session.world!.locations, 'AA-i': { ...session.world!.locations['AA-i']!,
      repaired: true, supplyFood: 1, supplyWater: 1 } } } } };
  const outside = selectAction(ready, 'building:exit', module);
  const supplied = selectAction(outside.state, 'building:enter', module);
  expect(supplied.events).toContainEqual(expect.objectContaining({
    toast: expect.objectContaining({ message: 'You receive 1 Food and 1 Water from the safehouse stock.' }),
  }));
  const saved = restoreSession(JSON.parse(JSON.stringify(supplied)), module);
  expect(saved.events.some(({ type }) => type === 'toastRequested')).toBe(false);
  const backOutside = selectAction(saved.state, 'building:exit', module);
  const returned = selectAction(backOutside.state, 'building:enter', module);
  expect(returned.state.moduleState).toMatchObject({
    inventory: [{ itemId: 'food', quantity: 1 }, { itemId: 'water', quantity: 1 }],
    world: { locations: { 'AA-i': { supplyFood: 0, supplyWater: 0 } } },
  });
});

test('arrival rubble never closes the north exit just used to enter', () => {
  const initial = createInitialState('Barry');
  const random = vi.spyOn(Math, 'random').mockReturnValueOnce(.1).mockReturnValue(.32);
  try {
    const found = submitRoll({ currentRoomId: 'BB',
      pendingRoll: { actionId: 'reveal-location', diceExpression: '1d100' }, moduleState: {
        ...initial, currentLocationId: 'BB', previousLocationId: 'BA', isCharacterCreated: true,
      } }, [1], module);
    const session = found.state.moduleState as NeighborhoodWatchState;
    expect(session.scenes?.BB?.roadEvent).toMatchObject({ id: 'blocked-by-debris' });
    expect(session.scenes?.BB?.roadEvent?.target).toBeDefined();
    expect(session.exits?.['BA:BB']).toBeFalsy();
    expect(session.scenes?.BB?.roadEvent?.target).not.toBe('BA');
  } finally {
    random.mockRestore();
  }
});


test('a multiline safehouse description follows Home indoors and survives reload until cleared', () => {
  const home = establishHome({ ...createInitialState('Barry'), isCharacterCreated: true });
  const starting = { currentRoomId: 'AA', pendingRoll: null, moduleState: home };
  const editor = performAction(starting, 'AA', 'edit', module);
  expect(editor.events).toContainEqual(expect.objectContaining({ type: 'formRequested',
    form: expect.objectContaining({ fields: expect.arrayContaining([
      expect.objectContaining({ id: 'name', value: 'Home' }),
      expect.objectContaining({ id: 'description', multiline: true, value: 'Your home is quiet.' }),
    ]) }),
  }));
  const saved = submitForm(starting, 'rename-location:AA', {
    name: 'Lee Fun Dojo', description: 'Training mats line the floor.\nWeapon racks stand against the wall.',
  }, module);
  const inside = selectAction(saved.state, 'building:enter', module);
  const outside = selectAction(inside.state, 'building:exit', module);
  const returned = selectAction(outside.state, 'building:enter', module);
  const exported = exportGame({ id: 'dojo', moduleId: 'neighborhood-watch', title: 'Dojo',
    useCharacterTitle: false, snapshot: returned });
  const imported = importGame(JSON.parse(JSON.stringify(exported)), 'neighborhood-watch', module, [], 'imported-dojo');
  const reloaded = restoreSession(imported.snapshot, module);
  expect(reloaded.events).toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringContaining('Training mats line the floor.\nWeapon racks stand against the wall.'),
  }));
  expect(reloaded.events).toContainEqual(expect.objectContaining({ actionId: 'world:rest' }));
  expect(reloaded.state.moduleState).toMatchObject({ locationNames: { AA: 'Lee Fun Dojo', 'AA-i': 'Lee Fun Dojo' },
    discoveredLocations: { 'AA-i': 'House' }, world: { locations: { 'AA-i': { safehouse: 'open' } } },
  });
  const cleared = submitForm(reloaded.state, 'rename-location:AA-i', { name: 'Lee Fun Dojo', description: '' }, module);
  expect(restoreSession(cleared, module).events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('Your home is quiet.'),
  }));
});
