import { expect, test, vi } from 'vitest';
import { enterRoom } from '../../engine/enterRoom';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { startRoll } from '../../engine/startRoll';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule } from './module';
import { createNeighborhoodWatchSession } from './state';

test('routes each gear choice once and transfers the specific instance atomically', () => {
  const original = neighborhoodWatchModule;
  const entered = enterRoom(createNeighborhoodWatchSession(), { type: 'enterRoom', roomId: 'AA' }, original);
  const road = submitRoll(entered.state, [1], original);
  const handler = vi.fn(original.handleRequest);
  const module = { ...original, handleRequest: handler };
  const id = 'AA:snow-shovel';
  const examined = performAction(road.state, id, 'examine', module);
  expect(handler).toHaveBeenCalledExactlyOnceWith({
    type: 'performAction', itemId: id, actionType: 'examine', state: road.state,
  });
  expect(examined.state.moduleState).toMatchObject({ scenes: { AA: { visibleGear: [{ id }] } } });
  handler.mockClear();
  const pickedUp = performAction(examined.state, id, 'pick-up', module);
  expect(handler).toHaveBeenCalledExactlyOnceWith({
    type: 'performAction', itemId: id, actionType: 'pick-up', state: examined.state,
  });
  expect(pickedUp.state.moduleState).toMatchObject({
    scenes: { AA: { visibleGear: [] } },
    inventory: expect.arrayContaining([{ itemId: 'snow-shovel', instanceId: id, quantity: 1 }]),
  });
  expect(() => performAction(pickedUp.state, id, 'pick-up', module)).toThrow('no longer available');
  expect(pickedUp.state.pendingRoll).toEqual(road.state.pendingRoll);
});

test('entering AA requests a d10 and a roll of 4 discovers a Store', () => {
  const session = createNeighborhoodWatchSession();
  const command = { type: 'enterRoom', roomId: 'AA' } as const;
  const entry = enterRoom(session, command, neighborhoodWatchModule);

  expect(entry.state.pendingRoll).toEqual({
    actionId: 'discover-location',
    diceExpression: '1d10',
  });

  const result = submitRoll(entry.state, [4], neighborhoodWatchModule);

  expect(result.state.pendingRoll).toBeNull();
  expect(result.state.moduleState).toMatchObject({ discoveredLocations: { AA: 'Store' } });
  expect(result.events).toContainEqual(expect.objectContaining({
    type: 'textOutput',
    target: 'narration',
    text: 'Location AA: Store.',
  }));
});

test('Road discovery creates a persisted scene, search reveals loot, and dodge resolves once', () => {
  const entry = enterRoom(createNeighborhoodWatchSession(), { type: 'enterRoom', roomId: 'AA' }, neighborhoodWatchModule);
  const discovered = submitRoll(entry.state, [1], neighborhoodWatchModule);
  expect(discovered.state.moduleState).toMatchObject({ scenes: {
    AA: { locationType: 'Road', searched: false, dodgeResolved: false },
  } });
  expect(discovered.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', label: 'Roll 1d10 to Dodge',
  }));

  const dodgeFirst = submitRoll(discovered.state, [8], neighborhoodWatchModule);
  const search = selectAction(dodgeFirst.state, 'search-scene', neighborhoodWatchModule);
  const searched = submitRoll(search.state, [8], neighborhoodWatchModule);
  expect(searched.state.moduleState).toMatchObject({ scenes: {
    AA: { searched: true, revealed: true },
  } });
  expect(searched.events).toContainEqual(expect.objectContaining({
    type: 'textOutput', text: expect.stringContaining('emergency kit'),
  }));

  expect(searched.state.moduleState).toMatchObject({ scenes: { AA: { dodgeResolved: true } } });
  expect((searched.state.moduleState as { character: { fields: { wounds?: number } } }).character.fields)
    .toMatchObject({ wounds: 0 });
  expect(selectAction(searched.state, 'search-scene', neighborhoodWatchModule).events).toEqual([]);
});
test('creates one default name and keeps the draft when the name is rejected', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const opened = startSession(neighborhoodWatchModule);
    const formEvent = opened.events.find((event) => event.type === 'formRequested');
    expect(formEvent?.form.fields.map((field) => field.kind === 'file' ? undefined : field.value)).toEqual(['Alex Reed', 10, 1, 10, 10]);
    expect(() => submitForm(opened.state, 'create-character', { name: '   ' }, neighborhoodWatchModule))
      .toThrow('Enter a character name.');
    expect(opened.state.moduleState).toMatchObject({
      isCharacterCreated: false, character: { name: 'Alex Reed' },
    });
    const created = submitForm(opened.state, 'create-character', {
      name: '  Riley Chen  ', health: '99',
    }, neighborhoodWatchModule);
    expect(created.state.moduleState).toMatchObject({
      isCharacterCreated: true,
      character: { name: 'Riley Chen', fields: { health: 10, power: 1, sanity: 10, unspentPoints: 10 } },
    });
    expect(created.events).toContainEqual(expect.objectContaining({
      type: 'rollOffered', actionId: 'random-start',
    }));
    expect(random).toHaveBeenCalledTimes(1);
  } finally {
    random.mockRestore();
  }
});

test('renames a character during play without changing stats, inventory, or discoveries', () => {
  const opened = startSession(neighborhoodWatchModule);
  const created = submitForm(opened.state, 'create-character', { name: 'Riley' }, neighborhoodWatchModule);
  const entered = selectAction(selectAction(created.state, 'AA', neighborhoodWatchModule).state, 'begin', neighborhoodWatchModule);
  const played = submitRoll(entered.state, [4], neighborhoodWatchModule);
  expect(played.events).not.toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'rename-character',
  }));
  const rename = selectAction(played.state, 'rename-character', neighborhoodWatchModule);
  expect(rename.events).toContainEqual(expect.objectContaining({
    type: 'formRequested', form: expect.objectContaining({
      id: 'rename-character',
      fields: [expect.objectContaining({ id: 'name', value: 'Riley' })],
    }),
  }));
  expect(() => submitForm(rename.state, 'rename-character', { name: ' ' }, neighborhoodWatchModule))
    .toThrow('Enter a character name.');
  const renamed = submitForm(rename.state, 'rename-character', { name: '  Rowan  ' }, neighborhoodWatchModule);
  const expected = structuredClone(played.state) as {
    moduleState: { character: { name: string } };
  };
  expected.moduleState.character.name = 'Rowan';
  expect(renamed.state).toEqual(expected);
});

test('keeps starting selections provisional and enters the confirmed room exactly once', () => {
  const module = neighborhoodWatchModule;
  const started = startSession(module);
  const created = submitForm(started.state, 'create-character', { name: 'Riley' }, module);
  expect(created.state.currentRoomId).toBeNull();
  expect(created.events.find((event) => event.type === 'mapRequested')?.map)
    .toMatchObject({ columns: 10, rows: 10, shape: 'square' });
  const restoredSetup = restoreSession(JSON.parse(JSON.stringify(created)), module);
  expect(restoredSetup.events.find((event) => event.type === 'mapRequested')?.map)
    .toMatchObject({ columns: 10, rows: 10, shape: 'square' });
  expect(selectAction(created.state, 'begin', module).state).toBe(created.state);
  const legacy = restoreSession({ state: created.state, events: [
    { type: 'actionOffered', actionId: 'choose-start', label: 'Choose starting location: AA' },
  ] }, module);
  expect(legacy.events.some((event) => event.type === 'mapRequested')).toBe(true);

  const manual = selectAction(created.state, 'CF', module);
  expect(manual.state.moduleState).toMatchObject({ selectedStartId: 'CF', discoveredLocations: {} });
  const offer = manual.events.find((event) => event.type === 'rollOffered');
  if (!offer) throw new Error('Random Start should be offered.');
  expect(offer).toMatchObject({ label: 'Random Start', diceExpression: '2d10', allowManual: false });
  const pending = startRoll(manual.state, offer);
  const random = submitRoll(pending, [2, 10], module);
  expect(random.state.moduleState).toMatchObject({ selectedStartId: 'BJ', discoveredLocations: {} });
  expect(random.state.currentRoomId).toBeNull();

  const restored = restoreSession(JSON.parse(JSON.stringify(random)), module);
  const map = restored.events.find((event) => event.type === 'mapRequested')?.map;
  expect(map?.kind === 'grid' && map.cells.find((cell) => cell.selected)?.id).toBe('BJ');
  const entered = selectAction(restored.state, 'begin', module);
  expect(entered.events.filter((event) => event.type === 'roomEntered')).toEqual([
    { type: 'roomEntered', roomId: 'BJ' },
  ]);
  expect(entered.state).toMatchObject({
    currentRoomId: 'BJ',
    pendingRoll: { actionId: 'discover-location', diceExpression: '1d10' },
    moduleState: { currentLocationId: 'BJ', discoveredLocations: {} },
  });
  expect(() => selectAction(entered.state, 'begin', module)).toThrow('Finish the pending roll');
  const played = submitRoll(entered.state, [4], module);
  expect(selectAction(played.state, 'begin', module).events).toEqual([]);
  const resumed = restoreSession(played, module);
  expect(resumed.state).toEqual(played.state);
  expect(resumed.events).toContainEqual({
    type: 'actionOffered', actionId: 'travel:BI', label: 'North',
  });
});
