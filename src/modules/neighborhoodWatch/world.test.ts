import { achievementKey } from '../../engine/achievements';
import { buyStoreItem, shopPrompt } from './store';
import { rollSearchLoot } from './searchLoot';
import { expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { neighborhoodWatchModule as module } from './module';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { changeMission, establishHome, journal, receives, safehouseConstruction, safehouseCount, visitWorld } from './world';
import { enterBuilding } from './world';
import { generateScene } from './sceneTables';
import { submitRoll } from '../../engine/submitRoll';
import { locationIds } from './map';

test('a new game starts at a known home and discovers familiar landmarks on arrival', () => {
  const draft = startSession(module);
  const started = submitForm(draft.state, 'create-character', { name: 'Barry' }, module, 'create-anyway');
  const selected = selectAction(started.state, 'JJ', module);
  const home = selectAction(selected.state, 'begin', module);
  const session = home.state.moduleState as NeighborhoodWatchState;
  expect(home.state.pendingRoll).toBeNull();
  expect(session.world?.locations.JJ).toMatchObject({ name: 'Home', safehouse: 'open' });
  expect(Object.keys(session.world!.locations).every((id) => locationIds.some((location) => location === id))).toBe(true);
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

test('construction survives reload and spends materials only after a slot and tools are available', () => {
  const base = enterBuilding(establishHome(createInitialState('Barry')))!;
  const scene = generateScene('BA-i', 'House', () => 0);
  const materials = { itemId: 'building-materials', quantity: safehouseConstruction.quantity };
  const ready: NeighborhoodWatchState = { ...base, isCharacterCreated: true, currentLocationId: 'BA-i',
    inventory: [materials],
    discoveredLocations: { ...base.discoveredLocations, 'BA-i': 'House' },
    scenes: { ...base.scenes, 'BA-i': scene }, world: { ...base.world!, locations: { ...base.world!.locations,
      'AA-i': { ...base.world!.locations['AA-i']!, stash: [materials], survivors: ['Resident'] },
      BC: { type: 'House', name: 'Second safehouse', condition: 'active', safehouse: 'open' },
      BD: { type: 'House', name: 'Third safehouse', condition: 'active', safehouse: 'open' },
      'BA-i': { type: 'House', name: 'Abandoned House', condition: 'abandoned' },
    } } };
  const claimed = selectAction({ currentRoomId: 'BA-i', pendingRoll: null, moduleState: ready }, 'world:claim', module);
  expect(claimed.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ message: 'Construction started. 3 of 3 safehouses established.' }) }));
  const restored = restoreSession(JSON.parse(JSON.stringify(claimed)), module);
  const awaiting = restored.state.moduleState as NeighborhoodWatchState;
  expect(awaiting.world?.missions['claim:BA-i'].status).toBe('accepted');
  expect(safehouseCount(awaiting)).toBe('3 of 3 safehouses established.');
  expect(() => selectAction(restored.state, 'mission:complete:claim:BA-i', module)).toThrow('3 of 3');
  expect(awaiting.inventory).toEqual([materials]);

  const atHome = { ...restored.state, currentRoomId: 'AA-i', moduleState: { ...awaiting, currentLocationId: 'AA-i' as const } };
  const confirm = selectAction(atHome, 'world:abandon', module);
  expect(confirm.events).toContainEqual(expect.objectContaining({
    type: 'formRequested', form: expect.objectContaining({ title: 'Abandon Home?' }),
  }));
  expect(selectAction(confirm.state, 'world:cancel-abandon', module).state).toEqual(atHome);
  const abandoned = selectAction(confirm.state, 'world:confirm-abandon:AA-i', module);
  const resumed = restoreSession(JSON.parse(JSON.stringify(abandoned)), module).state.moduleState as NeighborhoodWatchState;
  expect(resumed.world?.locations['AA-i']).toMatchObject({ stash: [materials], survivors: ['Resident'] });
  expect(resumed.world?.missions['repair:AA']).toEqual(awaiting.world?.missions['repair:AA']);
  expect(resumed.world?.locations['AA-i']?.safehouse).toBeUndefined();
  expect(safehouseCount(resumed)).toBe('2 of 3 safehouses established.');

  const project = { ...restored.state, moduleState: { ...resumed, currentLocationId: 'BA-i' as const } };
  expect(() => selectAction(project, 'mission:complete:claim:BA-i', module)).toThrow('Homeowner’s Tools');
  const tools = { itemId: 'homeowners-tools', quantity: 1 };
  const supplied = { ...project, moduleState: { ...project.moduleState, inventory: [materials, tools] } };
  const done = selectAction(supplied, 'mission:complete:claim:BA-i', module);
  const reloaded = restoreSession(JSON.parse(JSON.stringify(done)), module).state.moduleState as NeighborhoodWatchState;
  expect(reloaded.world?.locations['BA-i']?.safehouse).toBe('open');
  expect(safehouseCount(reloaded)).toBe('3 of 3 safehouses established.');
  expect(reloaded.inventory).toEqual([tools]);
  expect(reloaded.character.fields.xp).toBe(2);
  expect(reloaded.scenes?.['BA-i']?.log).toContain('You’ve set up a safehouse here. 3 of 3 safehouses established.');
});

test('hardware stores sell construction materials and abandoned buildings can yield them', () => {
  const base = establishHome(createInitialState('Barry'));
  const place = { type: 'Store', name: 'Hardware store', condition: 'active' } as const;
  const shopper: NeighborhoodWatchState = { ...base, currentLocationId: 'AC-i', inventory: [{ itemId: 'money', quantity: 3 }],
    world: { ...base.world!, locations: { ...base.world!.locations, 'AC-i': place } } };
  expect(shopPrompt(shopper).fields).toContainEqual(expect.objectContaining({ id: 'materials' }));
  const bought = buyStoreItem(shopper, 'building-materials');
  expect(bought.inventory).toEqual([{ itemId: 'building-materials', quantity: 1 }]);
  expect(bought.world?.locations['AC-i']?.materialStock).toBe(11);
  expect(rollSearchLoot('Store', false, 0, () => 0, 'hardware')).toEqual({ gearId: 'building-materials', quantity: 3 });
  expect(rollSearchLoot('Garage', false, 0, () => .5, 'abandoned').gearId).toBe('building-materials');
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
  const entered = selectAction(restored.state, 'building:enter', module);
  expect(entered.events).toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringContaining('Ruth Ellis, the resident'),
  }));
  expect(entered.events).not.toContainEqual(expect.objectContaining({ target: 'locationDescription',
    text: expect.stringMatching(/permission to search/) }));
  expect(entered.events).not.toContainEqual(expect.objectContaining({ actionId: 'search-scene' }));
  const talk = performAction(entered.state, 'occupant:AA-i', 'talk-to', module);
  const dialogue = talk.events.find((event) => event.type === 'formRequested');
  expect(dialogue?.form.promptIcon).toBe('speech');
  expect(dialogue?.form.fields).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: expect.objectContaining({ id: 'mission:accept:repair:AA', label: 'Accept' }) }),
    expect.objectContaining({ action: expect.objectContaining({ id: 'mission:accept:food:AA' }) }),
  ]));
  expect(JSON.stringify(dialogue)).not.toMatch(/permission|access:AA|ammo:AA/);
  expect(() => selectAction(entered.state, 'mission:complete:access:AA', module)).toThrow('unavailable');
  const random = vi.spyOn(Math, 'random');
  try {
    expect(selectAction(entered.state, 'search-scene', module).state).toEqual(entered.state);
    expect(random).not.toHaveBeenCalled();
  } finally {
    random.mockRestore();
  }

  let next = entered;
  for (const kind of ['repair', 'food']) {
    const accepted = selectAction(next.state, 'mission:accept:' + kind + ':AA', module);
    expect(accepted.events).toContainEqual(expect.objectContaining({
      type: 'toastRequested',
      toast: expect.objectContaining({ presentation: 'scene-result', message: expect.stringContaining('Ruth Ellis says') }),
    }));
    const completed = selectAction(accepted.state, 'mission:complete:' + kind + ':AA', module);
    next = restoreSession(JSON.parse(JSON.stringify(completed)), module);
    expect(next.events).not.toContainEqual(expect.objectContaining({ actionId: 'search-scene' }));
    expect(selectAction(next.state, 'search-scene', module).state.pendingRoll).toBeNull();
  }
  expect(next.state.moduleState).toMatchObject({
    inventory: [{ itemId: 'batteries', quantity: 1 }],
    scenes: { 'AA-i': { description: expect.stringContaining('The entrance has been secured.'), visibleGear: [] } },
    world: { startingSafehouseId: 'AA-i', missions: {
      'repair:AA': { status: 'complete' }, 'food:AA': { status: 'complete' },
    } },
  });
});

test('exploration milestone unlocks after the tenth distinct reveal away from Home', () => {
  const home = establishHome({ ...createInitialState('Barry'), world: { locations: {}, missions: {} },
    isCharacterCreated: true });
  const catalog = module.achievements!;
  const key = achievementKey(catalog, 'explore-ten-blocks');
  let session = home;
  let history: import('../../engine/achievements').AchievementHistory | undefined;
  const destinations = locationIds.filter((id) => id !== home.currentLocationId).slice(0, 10);
  vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    for (const [index, id] of destinations.entries()) {
      const reveal = { currentRoomId: id, pendingRoll: { actionId: 'reveal-location', diceExpression: '1d100' },
        moduleState: { ...session, currentLocationId: id } };
      const result = submitRoll({ ...reveal, achievements: history }, [33], module);
      history = result.state.achievements;
      session = result.state.moduleState as NeighborhoodWatchState;
      expect(history?.[key].progress).toBe(index + 1);
      expect(result.events.filter(({ type }) => type === 'achievementUnlocked')).toHaveLength(index === 9 ? 1 : 0);
      expect(submitRoll({ ...result.state, pendingRoll: reveal.pendingRoll }, [33], module).state.achievements).toEqual(history);
      if (index === 9) {
        const earned = history?.[key];
        expect(earned).toMatchObject({ unlockDate: expect.any(String),
          shortDescription: "You've explored ten location blocks! Your neighborhood is safer already." });
        expect(catalog.entries.find(({ id }) => id === 'explore-ten-blocks')?.artwork?.src).toBeTruthy();
        const loaded = restoreSession(JSON.parse(JSON.stringify(result)), module);
        expect(loaded.state.achievements?.[key]).toEqual(earned);
        expect(loaded.events.some(({ type }) => type === 'achievementUnlocked')).toBe(false);
      }
    }
  } finally {
    vi.restoreAllMocks();
  }
});


test('an incomplete delivery says how much Food is required and leaves the mission accepted', () => {
  const home = establishHome(createInitialState('Barry'));
  const accepted = changeMission({ ...home, inventory: [{ itemId: 'food', quantity: 1 }] },
    'mission:accept:food:AA');
  expect(() => changeMission(accepted, 'mission:complete:food:AA')).toThrow(
    'You need 2 Food to complete this quest. You have 1.',
  );
  expect(accepted.world?.missions['food:AA'].status).toBe('accepted');
  expect(accepted.inventory).toEqual([{ itemId: 'food', quantity: 1 }]);
});
