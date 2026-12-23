import { withCreationPoints } from './creationTestFixtures';
import { afterEach, expect, test, vi } from 'vitest';
import { enterRoom } from '../../engine/enterRoom';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { startRoll } from '../../engine/startRoll';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule } from './module';
import { createNeighborhoodWatchSession } from './state';
import { generateScene } from './sceneTables';
import { locationRanges } from './locationTypes';
import { resolveCheck } from './savingThrows';

afterEach(() => vi.restoreAllMocks());

test.each([[8, 0], [7, 1], [5, 1], [4, 2], [1, 2]])(
  'car Avoid roll %i applies %i wound points', (face, wounds) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const module = neighborhoodWatchModule;
    const entry = enterRoom(createNeighborhoodWatchSession(), { type: 'enterRoom', roomId: 'AA' }, module);
    vi.mocked(Math.random).mockReturnValueOnce(0.15).mockReturnValueOnce(0.85);
    const road = submitRoll(entry.state, [1], module);
    const result = submitRoll(road.state, [face], module);
    expect(result.state.moduleState).toMatchObject({ character: { fields: {
      health: 10 - wounds, wounds, banes: wounds === 2 ? ['Broken limb'] : [],
    } } });
  },
);

test('exploding checks apply modifiers once, meet TN, and enforce both automatic thresholds', () => {
  const ability = { kind: 'skill' as const, id: 'first-aid' };
  expect(resolveCheck([5], { skills: [{ id: 'first-aid', rating: 2 }] },
    { ability, tn: 8, modifier: 1 })).toMatchObject({ total: 8, success: true });
  expect(resolveCheck([1], {}, { ability, tn: -1, modifier: -2 }))
    .toMatchObject({ total: -1, success: false });
  expect(resolveCheck([10, 5], {}, { ability, tn: 20 }))
    .toMatchObject({ total: 15, success: true });
  expect(resolveCheck([10, 10], {}, { ability, tn: 30 })).toBeNull();
  expect(resolveCheck([10, 10, 3], { skills: [{ id: 'first-aid', rating: 2 }] },
    { ability, tn: 30, modifier: -1 })).toEqual({ dice: [10, 10, 3], total: 24, success: true });
  expect(() => resolveCheck([1], {}, { ability, tn: 5, modifier: 3 })).toThrow(RangeError);
});

test('old character sheets retain their pools and inventory and gain default saves', () => {
  const module = neighborhoodWatchModule;
  const initial = createNeighborhoodWatchSession();
  const inventory = [{ itemId: 'water', quantity: 3 }];
  const fields = { health: 7, power: 1, sanity: 8, unspentPoints: 4, avoid: 9, toughness: 1 };
  const legacy = { ...initial, moduleState: { ...initial.moduleState, isCharacterCreated: true,
    character: { name: 'Riley', fields }, inventory } };
  module.gameViews?.validate(legacy);
  const migrated = restoreSession({ state: legacy, events: [] }, module);
  const sheet = module.gameViews?.character(migrated.state);
  expect(sheet?.data).toMatchObject({ inventory, fields: {
    ...fields, ratingScale: 2, avoid: 4, toughness: 0, sanitySave: 2, skills: [], boons: [], banes: [],
  } });
  expect(sheet?.fields).toContainEqual(expect.objectContaining({ label: 'Sanity Save', value: 2 }));
});

test('routes each gear choice once and transfers the specific instance atomically', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const original = neighborhoodWatchModule;
  const entered = enterRoom(createNeighborhoodWatchSession(), { type: 'enterRoom', roomId: 'AA' }, original);
  vi.mocked(Math.random).mockReturnValueOnce(0.15).mockReturnValueOnce(0.85);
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
    actionId: 'reveal-location',
    diceExpression: '1d100',
  });

  const result = submitRoll(entry.state, [53], neighborhoodWatchModule);

  expect(result.state.pendingRoll).toBeNull();
  expect(result.state.moduleState).toMatchObject({ discoveredLocations: { AA: 'Store' } });
  expect(result.events).toContainEqual(expect.objectContaining({
    type: 'textOutput',
    target: 'narration',
    text: 'Location AA: Store.',
  }));
});

test('Road discovery creates a persisted scene, search reveals loot, and dodge resolves once', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const entry = enterRoom(createNeighborhoodWatchSession(), { type: 'enterRoom', roomId: 'AA' }, neighborhoodWatchModule);
  vi.mocked(Math.random).mockReturnValueOnce(0.15).mockReturnValueOnce(0.85);
  const discovered = submitRoll(entry.state, [1], neighborhoodWatchModule);
  expect(discovered.state.moduleState).toMatchObject({ scenes: {
    AA: { locationType: 'Road', searched: false, dodgeResolved: false },
  } });
  expect(discovered.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', label: 'Dodge',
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

test('linked discovery tables cover every type and yield distinct Road outcomes', () => {
  const variants = [0, 0.35, 0.65, 0.95].map((roll) => {
    const draws = [roll, 0.45];
    return generateScene('AA', 'Road', () => draws.shift() ?? 0);
  });
  expect(new Set(variants.map(({ discoveryId }) => discoveryId)).size).toBe(4);
  expect(variants[2].discoveryId).toBe('quiet-road-ditch');
  for (const [face, , type] of locationRanges) {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const entry = enterRoom(createNeighborhoodWatchSession(), { type: 'enterRoom', roomId: 'AA' }, neighborhoodWatchModule);
    const discovered = submitRoll(entry.state, [Number(face)], neighborhoodWatchModule);
    const roomId = ['House', 'Store', 'Garage', 'Hospital', 'Holy Place'].includes(type) ? 'AA-i' : 'AA';
    expect(discovered.state.moduleState).toMatchObject({ scenes: { [roomId]: { locationType: type } } });
    expect(discovered.events).toContainEqual(expect.objectContaining({
      type: 'textOutput', target: 'locationDescription', text: expect.stringContaining(type),
    }));
    expect(discovered.events).toContainEqual(expect.objectContaining({
      type: 'actionOffered', actionId: 'travel:BA',
    }));
  }
});

test('two outdoor tiles share daily weather and revisits preserve discovery after the day changes', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  const module = neighborhoodWatchModule;
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Riley' }, module);
  random.mockReturnValueOnce(0).mockReturnValueOnce(0);
  const entry = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const road = submitRoll(entry.state, [1], module);
  const named = submitForm(road.state, 'rename-location:AA', { name: 'My Road' }, module);
  const original = generateScene('AA', 'Road', () => 0.99);
  const east = selectAction(named.state, 'travel:BA', module);
  const other = submitRoll(east.state, [1], module);
  expect(other.events).toContainEqual(expect.objectContaining({ text: expect.stringContaining('Clear and icy') }));
  const west = selectAction(other.state, 'travel:AA', module);
  const eastAgain = selectAction(west.state, 'travel:BA', module);
  random.mockReturnValueOnce(0.5);
  const late = eastAgain.state.moduleState as import('./state').NeighborhoodWatchState;
  const nextDay = selectAction({ ...eastAgain.state, moduleState: { ...late,
    time: { ...late.time!, minuteOfDay: 23 * 60 + 30 } } }, 'travel:AA', module);
  expect(nextDay.state.moduleState).toMatchObject({
    time: { day: 2, weather: { label: 'Snowing' } },
    locationNames: { AA: 'My Road' }, scenes: { AA: { discoveryId: original.discoveryId } },
  });
  expect(nextDay.events).toContainEqual(expect.objectContaining({
    text: expect.stringContaining('Weather: Snowing'),
  }));
  random.mockClear();
  restoreSession(nextDay, module);
  expect(random).not.toHaveBeenCalled();
});
test('creates one default name and keeps the draft when the name is rejected', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const opened = startSession(neighborhoodWatchModule);
    const formEvent = opened.events.find((event) => event.type === 'formRequested');
    expect(formEvent?.form).toMatchObject({
      title: 'Neighborhood Watch - Character Generation',
      header: { titleField: 'name', counterField: 'points' },
      primaryPlacement: 'tabs',
      panels: [
        { title: 'Statistics', rows: [
          ['health', 'power', 'sanity'], ['avoid', 'toughness', 'sanity-save'],
          ['strength', 'dexterity', 'reaction'],
        ] },
        { title: 'Skills', rows: expect.arrayContaining([['skill:notice']]) },
        { title: 'Boons and Banes', layout: 'split', rows: [['boons', 'banes']] },
        { title: 'Inventory', rows: [['starter-kit'], ['extra-starting-gear']] },
        { title: 'Images', layout: 'character-images', rows: [] },
      ],
      fields: [
        { id: 'points', label: 'Points Left', value: 50 },
        { id: 'name', value: 'James Smith' },
        ...formEvent!.form.fields.slice(2),
      ],
    });
    expect(formEvent?.form.fields).toEqual(expect.arrayContaining([
      ...['strength', 'dexterity', 'reaction', 'avoid', 'toughness', 'sanity-save'].map((id) =>
        expect.objectContaining({ id, value: 1, rating: expect.objectContaining({ commit: 'immediate' }) })),
      ...['Health Pool', 'Power Pool', 'Max Sanity'].map((label) => expect.objectContaining({ label })),
      expect.objectContaining({ id: 'health', value: 10,
        rating: expect.objectContaining({ commit: 'immediate' }) }),
      expect.objectContaining({ id: 'skill:notice', value: 0,
        rating: expect.objectContaining({ appearance: 'pips', commit: 'immediate' }) }),
    ]));
    expect(() => submitForm(opened.state, 'create-character', { name: '   ' }, neighborhoodWatchModule))
      .toThrow('Enter a character name.');
    expect(opened.state.moduleState).toMatchObject({
      isCharacterCreated: false, character: { name: 'James Smith' },
    });
    const created = submitForm(withCreationPoints(opened.state), 'create-character', {
      name: '  Riley Chen  ', health: '99',
    }, neighborhoodWatchModule);
    expect(created.state.moduleState).toMatchObject({
      isCharacterCreated: true,
      character: { name: 'Riley Chen', fields: { health: 10, power: 10, sanity: 10, unspentPoints: 0 } },
    });
    expect(created.events).toContainEqual(expect.objectContaining({
      type: 'rollOffered', actionId: 'random-start',
    }));
    expect(random).toHaveBeenCalledTimes(3);
  } finally {
    random.mockRestore();
  }
});

test('renames a character during play without changing stats, inventory, or discoveries', () => {
  const opened = startSession(neighborhoodWatchModule);
  const created = submitForm(withCreationPoints(opened.state), 'create-character', { name: 'Riley' }, neighborhoodWatchModule);
  const entered = selectAction(selectAction(created.state, 'AA', neighborhoodWatchModule).state, 'begin', neighborhoodWatchModule);
  const played = submitRoll(entered.state, [53], neighborhoodWatchModule);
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
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Riley' }, module);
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
    pendingRoll: { actionId: 'reveal-location', diceExpression: '1d100' },
    moduleState: { currentLocationId: 'BJ', discoveredLocations: {} },
  });
  expect(() => selectAction(entered.state, 'begin', module)).toThrow('Finish the pending roll');
  const played = submitRoll(entered.state, [53], module);
  expect(selectAction(played.state, 'begin', module).events).toEqual([]);
  const resumed = restoreSession(played, module);
  expect(resumed.state).toEqual(played.state);
  expect(resumed.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'travel:BI', label: 'North', dashboardIcon: '↑',
  }));
});

test('a Hospital uses separate Contents odds and survives a reload and revisit', () => {
  const module = neighborhoodWatchModule;
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Riley' }, module);
  const picked = selectAction(created.state, 'AA', module);
  const entry = selectAction(picked.state, 'begin', module);
  module.gameViews?.validate(entry.state);
  for (const invalid of [0, 101, 99.5]) {
    expect(() => submitRoll(entry.state, [invalid], module)).toThrow(RangeError);
  }
  const hospital = submitRoll(entry.state, [100], module);
  expect(hospital.state.moduleState).toMatchObject({ scenes: {
    AA: { locationType: 'Hospital', discoveryId: 'missing-loot', indoors: true },
  } });
  const restored = restoreSession(JSON.parse(JSON.stringify(hospital)), module);
  module.gameViews?.validate(restored.state);
  const next = selectAction(restored.state, 'travel:BA', module);
  const store = submitRoll(next.state, [53], module);
  const revisit = selectAction(store.state, 'travel:AA', module);
  expect(revisit.state.pendingRoll).toBeNull();
  expect(revisit.state.moduleState).toMatchObject({ scenes: {
    AA: { locationType: 'Hospital', discoveryId: 'missing-loot' },
  } });
});
