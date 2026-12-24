import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';
import type { EngineResult } from '../../engine/applyModuleRequests';

afterEach(() => vi.restoreAllMocks());

/** Creates a quiet starting room without any travel counted. */
function start(): EngineResult {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const initial = startSession(module);
  const created = submitForm(withCreationPoints(initial.state), 'create-character', { name: 'Barry' }, module);
  const selected = selectAction(created.state, 'AA', module);
  const entered = selectAction(selected.state, 'begin', module);
  expect(entered.state.moduleState).toMatchObject({ blocksTraveled: 0 });
  return submitRoll(entered.state, [53], module);
}

/** Returns persisted module state for assertions and fixture edits. */
function stateOf(snapshot: EngineResult): NeighborhoodWatchState {
  return snapshot.state.moduleState as NeighborhoodWatchState;
}

test.each([true, false])('eight-hour threshold handles water on first discovery and reload (water: %s)', (hasWater) => {
  const initial = start();
  const state = stateOf(initial);
  const inventory = state.inventory.filter(({ itemId }) => itemId !== 'water' || hasWater);
  const arrived = selectAction({ ...initial.state, moduleState: {
    ...state, inventory, blocksTraveled: 15,
  } }, 'travel:BA', module);
  const emphasis = hasWater ? 'highlight' : 'warning';

  // Starting water is 3; after drinking 1 at the eight-hour threshold, quantity becomes 2
  const expectedInventory = hasWater
    ? inventory.map((item) => (item.itemId === 'water' ? { ...item, quantity: 2 } : item))
    : inventory;

  expect(arrived.events).toContainEqual(expect.objectContaining({ type: 'textOutput', target: 'sceneLog', emphasis }));
  expect(stateOf(arrived)).toMatchObject({
    blocksTraveled: 16,
    inventory: expectedInventory,
    character: { fields: { health: hasWater ? 10 : 9 } },
  });
  const reloaded = restoreSession(JSON.parse(JSON.stringify(arrived)), module);
  const strip = module.gameViews?.condition?.(reloaded.state);
  expect(strip?.meters).toContainEqual(expect.objectContaining({ label: 'Health', current: hasWater ? 10 : 9,
    maximum: 10 }));
  expect(strip?.needs?.[1]).toMatchObject({ label: 'Thirst', current: hasWater ? 0 : 16, maximum: 16 });
  expect(reloaded.state).toEqual(arrived.state);
  const discovered = submitRoll(reloaded.state, [53], module);
  expect(module.gameLog?.(discovered.state)).toContainEqual(expect.objectContaining({ emphasis }));
  expect(stateOf(discovered).blocksTraveled).toBe(16);
});

test.each([[true, true], [false, true], [true, false], [false, false]])(
  'simultaneous thresholds handle water %s and food %s independently during a revisit', (water, food) => {
    const initial = start();
    const inventory = [...(water ? [{ itemId: 'water', quantity: 1 }] : []),
      ...(food ? [{ itemId: 'food', quantity: 1 }] : [])];
    const other = submitRoll(selectAction(initial.state, 'travel:BA', module).state, [53], module);
    const result = selectAction({ ...other.state, moduleState: { ...stateOf(other), inventory,
      survival: { elapsed: 23, lastDrink: 8, lastMeal: 0, exhaustion: 0 } } }, 'travel:AA', module);
    const expectedHealth = 10 - Number(!water) - Number(!food);
    expect(result.state.currentRoomId).toBe('AA');
    expect(stateOf(result)).toMatchObject({
      blocksTraveled: 2, inventory: [], character: { fields: { health: expectedHealth } },
    });
    expect(stateOf(result).scenes?.AA?.log).toEqual(expect.arrayContaining([
      water ? { text: 'You drink 1 Water.', emphasis: 'highlight' }
        : { text: 'You’re out of water. You lose 1 Health.', emphasis: 'warning' },
      food ? { text: 'You eat 1 Food.', emphasis: 'highlight' }
        : { text: 'You’re out of food. You lose 1 Health.', emphasis: 'warning' },
    ]));
    const restored = restoreSession(JSON.parse(JSON.stringify(result)), module);
    expect(restored.state).toEqual(result.state);
    expect(restored.events.filter((event) => event.type === 'textOutput' && event.emphasis)).toHaveLength(2 + Number(!water) + Number(!food));
    expect(module.gameViews?.character(restored.state)?.fields).toContainEqual(expect.objectContaining({
      label: 'Health Pool', value: expectedHealth + '/10',
    }));
  },
);

test('a blocked move consumes nothing, and zero Health prevents spawning a fight', () => {
  const initial = start();
  const state = stateOf(initial);
  const vulnerable = { ...initial.state, moduleState: { ...state, blocksTraveled: 15, inventory: [],
    character: { ...state.character, fields: { ...state.character.fields, health: 1 } },
  } };
  const blocked = selectAction({ ...vulnerable, moduleState: {
    ...vulnerable.moduleState, exits: { 'AA:BA': { kind: 'roadblock', reason: 'Debris', cleared: false } },
  } }, 'travel:BA', module);
  expect(blocked.state.currentRoomId).toBe('AA');
  expect(stateOf(blocked).blocksTraveled).toBe(15);
  const arrived = selectAction(vulnerable, 'travel:BA', module);
  expect(arrived.state.pendingRoll).toBeNull();
  expect(stateOf(arrived).character.fields.health).toBe(0);
  expect(module.gameOver?.(arrived.state)).toMatchObject({
    message: expect.stringContaining('die from the ration shortage'),
    unavailable: expect.stringContaining('discovered'),
  });
  const restored = restoreSession(JSON.parse(JSON.stringify(arrived)), module);
  expect(restored.state).toEqual(arrived.state);
  const spawned = selectAction(restored.state, 'melee:spawn:BA:0:opponent', module);
  expect(spawned.state).toEqual(restored.state);
});

test('the condition strip follows travel timing and saved pool changes', () => {
  const initial = start();
  const state = stateOf(initial);
  const condition = module.gameViews?.condition;
  const next = selectAction(initial.state, 'travel:BA', module);
  expect(condition?.(initial.state)?.needs?.[1]).toMatchObject({ current: 0, maximum: 16 });
  expect(condition?.(next.state)?.needs?.[1]).toMatchObject({ current: 1, maximum: 16 });
  const changed = { ...initial.state, moduleState: { ...state, blocksTraveled: 15,
    character: { ...state.character, fields: { ...state.character.fields, power: 6, sanity: 3, sanityMax: 8 } },
  } };
  expect(condition?.(changed)?.needs?.[1]).toMatchObject({ current: 15, maximum: 16 });
  expect(condition?.(changed)?.meters).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: 'Power', current: 6, maximum: 10 }),
    expect.objectContaining({ label: 'Sanity', current: 3, maximum: 8 }),
  ]));
});


test.each([false, true])('using Water rehydrates once and restarts its countdown, thirsty: %s', (thirsty) => {
  const initial = start();
  const session = stateOf(initial);
  const state = { ...initial.state, moduleState: { ...session, blocksTraveled: 15,
    missedRations: thirsty ? ['water'] : [],
    inventory: session.inventory.map((stack) => stack.itemId === 'water' ? { ...stack, quantity: 2 } : stack),
  } };
  const water = module.gameViews?.character(state)?.inventoryRows?.find(({ name }) => name === 'Water');
  const action = water?.commands.find(({ kind }) => kind === 'Use')?.id;
  if (!action) throw new Error('Water needs a Use command.');
  const drunk = selectAction(state, action, module);
  const reloaded = restoreSession(JSON.parse(JSON.stringify(drunk)), module);
  expect(stateOf(reloaded).inventory).toContainEqual({ itemId: 'water', quantity: 1 });
  expect(module.gameViews?.condition?.(reloaded.state)?.needs?.[1]).toMatchObject({ current: 0, maximum: 16 });
  expect(module.gameLog?.(reloaded.state).filter(({ text }) => text === 'You drink 1 Water.')).toHaveLength(1);
  expect(() => selectAction(reloaded.state, action, module)).toThrow('has changed');
  const next = selectAction(reloaded.state, 'travel:BA', module);
  expect(stateOf(next).inventory).toContainEqual({ itemId: 'water', quantity: 1 });
  expect(module.gameViews?.condition?.(next.state)?.needs?.[1]).toMatchObject({ current: 1, maximum: 16 });
});


test('eating or drinking early resets only that ration timer', () => {
  const initial = start();
  const session = stateOf(initial);
  const state = { ...initial.state, moduleState: { ...session, blocksTraveled: 2 } };
  const use = (id: 'Food' | 'Water') => {
    const row = module.gameViews?.character(state)?.inventoryRows?.find(({ name }) => name === id);
    const command = row?.commands.find(({ kind }) => kind === 'Use');
    if (!command) throw new Error(id + ' needs a Use command.');
    const changed = selectAction(state, command.id, module);
    return restoreSession(JSON.parse(JSON.stringify(changed)), module);
  };
  const meal = use('Food');
  expect(module.gameViews?.condition?.(meal.state)?.needs?.map(({ current }) => current))
    .toEqual([0, 2, 0]);
  expect(module.gameLog?.(meal.state).filter(({ text }) => text === 'You eat 1 Food.')).toHaveLength(1);
  const drink = use('Water');
  expect(module.gameViews?.condition?.(drink.state)?.needs?.map(({ current }) => current))
    .toEqual([2, 0, 0]);
});


test('waiting adds exhaustion and resting advances rations only at an established safehouse', () => {
  const initial = start();
  const session = stateOf(initial);
  expect(initial.events).toContainEqual(expect.objectContaining({ actionId: 'world:wait' }));
  expect(() => selectAction(initial.state, 'world:rest', module)).toThrow('unavailable');
  const place = { type: 'Store' as const, name: 'Safehouse', condition: 'active' as const };
  const state = { ...initial.state, currentRoomId: 'AA-i', moduleState: { ...session,
    currentLocationId: 'AA-i' as const, discoveredLocations: { 'AA-i': place.type },
    scenes: { 'AA-i': { ...session.scenes!.AA!, locationId: 'AA-i' as const } }, world: { missions: {},
    locations: { 'AA-i': { ...place, safehouse: 'open' as const } },
  } } };
  const first = selectAction(state, 'world:wait', module);
  const waited = selectAction(first.state, 'world:wait', module);
  expect(stateOf(waited)).toMatchObject({ blocksTraveled: 0,
    survival: { elapsed: 2, exhaustion: 2, lastMeal: 0, lastDrink: 0 } });
  const rested = selectAction(waited.state, 'world:rest', module);
  const reloaded = restoreSession(JSON.parse(JSON.stringify(rested)), module);
  expect(stateOf(reloaded)).toMatchObject({ blocksTraveled: 0,
    survival: { elapsed: 6, exhaustion: 0, lastMeal: 0, lastDrink: 0 },
    time: { day: 1, moves: 6, minuteOfDay: 900 }, inventory: expect.arrayContaining([{ itemId: 'water', quantity: 3 }]),
  });
  expect(module.gameViews?.condition?.(reloaded.state)?.needs?.map(({ current }) => current))
    .toEqual([6, 6, 0]);
  expect(module.gameLog?.(reloaded.state)).not.toContainEqual(expect.objectContaining({ text: 'You drink 1 Water.' }));
});

test('thirst stays full after a missed requirement while time continues to pass', () => {
  const initial = start();
  const session = stateOf(initial);
  const dry = { ...initial.state, moduleState: { ...session, blocksTraveled: 15,
    inventory: session.inventory.filter(({ itemId }) => itemId !== 'water'),
  } };
  const thirsty = selectAction(dry, 'world:wait', module);
  const waited = selectAction(thirsty.state, 'world:wait', module);
  expect(module.gameViews?.condition?.(waited.state)?.needs?.[1]).toMatchObject({ current: 16, maximum: 16 });
  expect(stateOf(waited).character.fields.health).toBe(9);
});

test('crossing midnight changes the room clock and survives reload', () => {
  const startAtNoon = start();
  expect(startAtNoon.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('Day 1 · 12:00 PM'),
  }));
  const session = stateOf(startAtNoon);
  const late = { ...startAtNoon.state, moduleState: { ...session,
    time: { ...session.time!, minuteOfDay: 23 * 60 + 30 } } };
  const midnight = selectAction(late, 'world:wait', module);
  expect(midnight.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('Day 2 · 12:00 AM'),
  }));
  const saved = restoreSession(JSON.parse(JSON.stringify(midnight)), module);
  expect(stateOf(saved).time).toMatchObject({ day: 2, minuteOfDay: 0 });
  expect(saved.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('Day 2 · 12:00 AM'),
  }));
});

test('survival conditions combine into one onset prompt, survive reload, and clear independently', () => {
  const initial = start();
  const session = stateOf(initial);
  const state = { ...initial.state, currentRoomId: 'AA-i', moduleState: { ...session,
    currentLocationId: 'AA-i' as const, inventory: [], discoveredLocations: { 'AA-i': 'Store' as const },
    scenes: { 'AA-i': { ...session.scenes!.AA!, locationId: 'AA-i' as const } },
    survival: { elapsed: 39, lastDrink: 24, lastMeal: 16, exhaustion: 39 },
    world: { missions: {}, locations: { 'AA-i': { type: 'Store' as const, name: 'Shelter',
      condition: 'active' as const, safehouse: 'open' as const } } },
  } };
  const unmet = selectAction(state, 'world:wait', module);
  const badges = module.gameViews?.condition?.(unmet.state)?.badges ?? [];
  expect(badges.map(({ label }) => label)).toEqual(['Dehydrated', 'Starving', 'Exhausted']);
  const notices = unmet.events.filter(({ type }) => type === 'toastRequested');
  expect(notices).toHaveLength(1);
  expect(notices[0]).toMatchObject({ toast: { message: 'You’re dehydrated · You’re starving · You’re exhausted' } });
  for (const badge of badges) {
    const detail = badge.details?.[0];
    expect(JSON.stringify(notices)).toContain(detail?.treatment);
    expect(module.gameLog?.(unmet.state)?.some(({ text }) => text.includes(detail?.treatment ?? ''))).toBe(true);
  }
  const saved = restoreSession(JSON.parse(JSON.stringify(unmet)), module);
  expect(saved.events.some(({ type }) => type === 'toastRequested')).toBe(false);
  const next = selectAction(saved.state, 'world:wait', module);
  expect(next.events.some(({ type }) => type === 'toastRequested')).toBe(false);
  const sessionAfter = stateOf(next);
  let current: EngineResult['state'] = { ...next.state, moduleState: { ...sessionAfter,
    inventory: [{ itemId: 'food', quantity: 1 }, { itemId: 'water', quantity: 1 }] } };
  for (const name of ['Food', 'Water']) {
    const use = module.gameViews?.character(current)?.inventoryRows?.find((row) => row.name === name)
      ?.commands.find(({ kind }) => kind === 'Use');
    expect(use).toBeDefined();
    const used = selectAction(current, use!.id, module);
    current = used.state;
  }
  expect(module.gameViews?.condition?.(current)?.badges?.map(({ label }) => label)).toEqual(['Exhausted']);
  const rested = selectAction(current, 'world:rest', module);
  expect(module.gameViews?.condition?.(rested.state)?.badges).toEqual([]);
  const refreshed = restoreSession(JSON.parse(JSON.stringify(rested)), module);
  expect(stateOf(refreshed).survival?.exhaustion).toBe(0);
  expect(module.gameViews?.condition?.(refreshed.state)?.badges).toEqual([]);
});

test('automatic consumption suppresses unmet-need alerts', () => {
  const initial = start();
  const session = stateOf(initial);
  const state = { ...initial.state, moduleState: { ...session,
    survival: { elapsed: 23, lastDrink: 8, lastMeal: 0, exhaustion: 0 },
  } };
  const result = selectAction(state, 'world:wait', module);
  expect(result.events.some(({ type }) => type === 'toastRequested')).toBe(false);
  expect(module.gameViews?.condition?.(result.state)?.badges).toEqual([]);
  expect(module.gameViews?.condition?.(result.state)?.needs?.slice(0, 2).map(({ current }) => current)).toEqual([0, 0]);
});
