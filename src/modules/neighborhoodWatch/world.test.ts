import { expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { neighborhoodWatchModule as module } from './module';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { changeMission, establishHome, journal, receives, visitWorld } from './world';
import { generateScene } from './sceneTables';
import { submitRoll } from '../../engine/submitRoll';
import { locationIds, type LocationId } from './map';

test('a new game starts at a known home and discovers familiar landmarks on arrival', () => {
  const draft = startSession(module);
  const started = submitForm(draft.state, 'create-character', { name: 'Barry' }, module, 'create-anyway');
  const selected = selectAction(started.state, 'JJ', module);
  const home = selectAction(selected.state, 'begin', module);
  const session = home.state.moduleState as NeighborhoodWatchState;
  expect(home.state.pendingRoll).toBeNull();
  expect(session.world?.locations.JJ).toMatchObject({ name: 'Home', safehouse: 'open' });
  expect(Object.keys(session.world!.locations).every((id) => locationIds.includes(id as LocationId))).toBe(true);
  expect(Object.keys(session.discoveredLocations)).toEqual(['JJ']);
  const accepted = selectAction(home.state, 'mission:accept:food:JJ', module);
  const reloaded = restoreSession(JSON.parse(JSON.stringify(accepted)), module);
  const completed = selectAction(reloaded.state, 'mission:complete:food:JJ', module);
  expect(module.missions?.(completed.state)?.find(({ id }) => id === 'food:JJ')?.status).toBe('complete');
  expect(() => selectAction(completed.state, 'mission:complete:food:JJ', module)).toThrow();
  const intermediate = selectAction(completed.state, 'travel:JI', module);
  const inspected = submitRoll(intermediate.state, [33], module);
  const bodega = selectAction(inspected.state, 'travel:JH', module);
  expect((bodega.state.moduleState as NeighborhoodWatchState).discoveredLocations.JH).toBe('Store');
  expect(bodega.state.pendingRoll).toBeNull();
});

test('radio and cellphone deliveries require their own carried device and survive removing it', () => {
  const home = establishHome(createInitialState('Barry'));
  for (const [inventory, radio, cellphone] of [
    [[], false, false],
    [[{ itemId: 'two-way-radio', quantity: 1 }], true, false],
    [[{ itemId: 'mobile-phone', quantity: 1 }], false, true],
    [[{ itemId: 'two-way-radio', quantity: 1 }, { itemId: 'mobile-phone', quantity: 1 }], true, true],
  ] as const) {
    const traveling = { ...home, currentLocationId: 'BA' as const, blocksTraveled: 4, inventory,
      discoveredLocations: { ...home.discoveredLocations, BA: 'House' as const },
      scenes: { ...home.scenes, BA: generateScene('BA', 'House', () => 0) } };
    expect(receives(traveling, 'radio')).toBe(radio);
    expect(receives(traveling, 'cellphone')).toBe(cellphone);
    const arrived = visitWorld(traveling, () => 0);
    const offer = journal(arrived).find(({ communication }) => communication);
    if (!radio && !cellphone) {
      expect(offer).toBeUndefined();
      continue;
    }
    expect(offer?.communication?.channel).toBe(radio ? 'radio' : 'cellphone');
    const accepted = changeMission(arrived, 'mission:accept:' + offer!.id);
    const returned = { ...accepted, currentLocationId: 'AA' as const,
      inventory: [{ itemId: 'water', quantity: 2 }] };
    expect(journal(changeMission(returned, 'mission:complete:' + offer!.id))
      .find(({ id }) => id === offer!.id)?.status).toBe('complete');
  }
});

test('a later Store visit can change conditions without restoring collected loot', () => {
  const base = establishHome(createInitialState('Barry'));
  const scene = generateScene('BA', 'Store', () => 0);
  const session: NeighborhoodWatchState = { ...base, currentLocationId: 'BA',
    discoveredLocations: { ...base.discoveredLocations, BA: 'Store' },
    scenes: { ...base.scenes, BA: { ...scene, searched: true, visibleGear: [] } },
    world: { ...base.world!, locations: { ...base.world!.locations, BA: {
      type: 'Store', name: 'Bodega', condition: 'active', visitedDay: 0,
    } } },
  };
  const burnt = visitWorld(session, () => 0);
  expect(burnt.world?.locations.BA).toMatchObject({ condition: 'ruined' });
  expect(burnt.scenes?.BA?.visibleGear).toEqual([]);
  expect(burnt.scenes?.BA?.searched).toBe(true);
  const looted = visitWorld(session, () => .2);
  expect(looted.scenes?.BA?.encounter?.id).toBe('looters');
  expect(visitWorld(looted, () => 0).scenes?.BA?.encounter?.id).toBe('looters');
});

test('claim and repair preserve materials until all requirements are met', () => {
  const base = establishHome(createInitialState('Barry'));
  const scene = generateScene('BA', 'House', () => 0);
  const ready: NeighborhoodWatchState = { ...base, isCharacterCreated: true, currentLocationId: 'BA',
    inventory: [{ itemId: 'repair-supplies', quantity: 1 }],
    discoveredLocations: { ...base.discoveredLocations, BA: 'House' },
    scenes: { ...base.scenes, BA: scene }, world: { ...base.world!, locations: { ...base.world!.locations,
      BA: { type: 'House', name: 'Abandoned House', condition: 'abandoned' },
    } } };
  const claimed = selectAction({ currentRoomId: 'BA', pendingRoll: null, moduleState: ready }, 'world:claim', module);
  expect(() => selectAction(claimed.state, 'mission:complete:claim:BA', module)).toThrow('Mechanical 1');
  const session = claimed.state.moduleState as NeighborhoodWatchState;
  const skilled = { ...claimed.state, moduleState: { ...session, character: { ...session.character,
    fields: { ...session.character.fields, skills: [{ id: 'mechanical', rating: 1 }] },
  } } };
  const done = selectAction(skilled, 'mission:complete:claim:BA', module);
  const reloaded = restoreSession(JSON.parse(JSON.stringify(done)), module).state.moduleState as NeighborhoodWatchState;
  expect(reloaded.world?.locations.BA?.safehouse).toBe('open');
  expect(reloaded.inventory).toEqual([]);
  expect(reloaded.character.fields.xp).toBe(2);
});

test('a survivor reaches the starting safehouse and pays the escort reward once', () => {
  const home = establishHome(createInitialState('Barry'));
  const rolls = [.35, .24];
  const road = generateScene('BA', 'Road', () => rolls.shift() ?? 0);
  const state = { currentRoomId: 'BA', pendingRoll: null, moduleState: {
    ...home, currentLocationId: 'BA', isCharacterCreated: true, exits: { 'AA:BA': null },
    discoveredLocations: { ...home.discoveredLocations, BA: 'Road' },
    scenes: { ...home.scenes, BA: road },
  } };
  const child = module.scenePrompt?.(state)?.actionableItem;
  if (!child) throw new Error('Expected the child.');
  const helped = performAction(state, child.id, 'help', module);
  const rescued = performAction(helped.state, child.id, 'rescue', module);
  const loaded = restoreSession(JSON.parse(JSON.stringify(rescued)), module);
  const arrived = selectAction(loaded.state, 'travel:AA', module);
  const reloaded = restoreSession(JSON.parse(JSON.stringify(arrived)), module);
  const session = reloaded.state.moduleState as NeighborhoodWatchState;
  expect(session.world?.locations.AA?.survivors).toEqual(['Lost child from BA']);
  expect(session.escort).toBeUndefined();
  expect(session.character.fields.xp).toBe(2);
});

test('a threatened safehouse keeps both map badges and the current position marker', () => {
  const home = establishHome(createInitialState('Barry'));
  const place = home.world!.locations.AA!;
  const view = module.gameViews?.map({ currentRoomId: 'AA', pendingRoll: null,
    moduleState: { ...home, isCharacterCreated: true, world: { ...home.world!, locations: {
      ...home.world!.locations, AA: { ...place, danger: 'Fire' },
    } } } });
  expect(view?.liveMap?.cells.find(({ id }) => id === 'AA')).toMatchObject({
    highlighted: true, tooltip: 'Home · House', tint: 'danger', icons: expect.arrayContaining([
      expect.objectContaining({ label: 'Safehouse' }), expect.objectContaining({ label: 'Fire' }),
    ]),
  });
  expect(view?.liveMap?.cells).toEqual(expect.arrayContaining([
    expect.objectContaining({ tooltip: 'Bodega · Store' }),
    expect.objectContaining({ id: 'BA', tooltip: 'Unexplored', muted: true }),
  ]));
});


test('a renamed starting safehouse gives resident work while Search remains unavailable', () => {
  const initial = establishHome(createInitialState('Barry'));
  const world = initial.world!;
  const place = world.locations.AA!;
  const oldSession: NeighborhoodWatchState = {
    ...initial, isCharacterCreated: true, locationNames: { AA: 'The Burrow' },
    inventory: [{ itemId: 'food', quantity: 2 }, { itemId: 'repair-supplies', quantity: 1 },
      { itemId: 'batteries', quantity: 1 }],
    character: { ...initial.character, fields: { ...initial.character.fields,
      skills: [{ id: 'mechanical', rating: 1 }],
    } },
    world: { ...world, startingSafehouseId: undefined,
      locations: { ...world.locations, AA: { ...place, name: 'The Burrow',
        occupant: { id: 'occupant:AA', name: 'Ruth Ellis', searchAllowed: true },
      } },
      missions: { ...world.missions, 'access:AA': { home: 'AA', status: 'accepted' },
        'ammo:AA': { home: 'AA', status: 'offered' },
      },
    },
  };
  const saved = { state: { currentRoomId: 'AA', pendingRoll: { actionId: 'search-scene', diceExpression: '1d10' },
    moduleState: oldSession }, events: [] };
  const restored = restoreSession(saved, module);
  expect(restored.state.pendingRoll).toBeNull();
  expect(restored.state.moduleState).toMatchObject({ world: { startingSafehouseId: 'AA',
    locations: { AA: { occupant: { searchAllowed: false } } },
    missions: { 'ammo:AA': { status: 'expired' }, 'access:AA': { status: 'expired' } },
  } });
  expect(restored.events).toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringContaining('Ruth Ellis, the resident'),
  }));
  expect(restored.events).not.toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringMatching(/permission to search/) }));
  expect(restored.events).not.toContainEqual(expect.objectContaining({ actionId: 'search-scene' }));
  const talk = performAction(restored.state, 'occupant:AA', 'talk-to', module);
  const dialogue = talk.events.find((event) => event.type === 'formRequested');
  expect(dialogue?.form.fields).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: expect.objectContaining({ id: 'mission:accept:repair:AA' }) }),
    expect.objectContaining({ action: expect.objectContaining({ id: 'mission:accept:food:AA' }) }),
  ]));
  expect(JSON.stringify(dialogue)).not.toMatch(/permission|access:AA|ammo:AA/);
  expect(() => selectAction(restored.state, 'mission:complete:access:AA', module)).toThrow('unavailable');
  const random = vi.spyOn(Math, 'random');
  try {
    expect(selectAction(restored.state, 'search-scene', module).state).toEqual(restored.state);
    expect(random).not.toHaveBeenCalled();
  } finally {
    random.mockRestore();
  }

  let next = restored;
  for (const kind of ['repair', 'food']) {
    const accepted = selectAction(next.state, 'mission:accept:' + kind + ':AA', module);
    const completed = selectAction(accepted.state, 'mission:complete:' + kind + ':AA', module);
    next = restoreSession(JSON.parse(JSON.stringify(completed)), module);
    expect(next.events).not.toContainEqual(expect.objectContaining({ actionId: 'search-scene' }));
    expect(selectAction(next.state, 'search-scene', module).state.pendingRoll).toBeNull();
  }
  expect(next.state.moduleState).toMatchObject({
    inventory: [{ itemId: 'batteries', quantity: 1 }],
    scenes: { AA: { description: expect.stringContaining('The entrance has been secured.'), visibleGear: [] } },
    world: { startingSafehouseId: 'AA', missions: {
      'repair:AA': { status: 'complete' }, 'food:AA': { status: 'complete' },
    } },
  });
});
