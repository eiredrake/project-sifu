import { withCreationPoints } from './creationTestFixtures';
import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';

afterEach(() => vi.restoreAllMocks());

/** Supplies the midpoint of each of the old ten bands to the linked resolver. */
function road(...faces: number[]) {
  return generateScene('AA', 'Road', () => ((faces.shift() ?? 1) - 0.5) / 10);
}

test('Road Contents uses the shared ranges and keeps the existing destinations', () => {
  expect(Array.from({ length: 10 }, (_, index) => road(index + 1, 4).discoveryId)).toEqual([
    'nothing', 'blocked-by-debris', 'blocked-by-debris',
    'mugger', 'mugger', 'mugger',
    'quiet-road-vehicle', 'quiet-road-vehicle', 'quiet-road-vehicle', 'discarded-weapon',
  ]);
  expect([1, 2, 6, 7].map((face) => road(7, face).encounter)).toEqual(Array(4).fill(undefined));
  expect(road(7, 6).discoveryId).toBe('quiet-road-drain');
  expect(road(4, 4).encounter?.id).toBe('mugger');
  expect(road(4, 5).encounter).toBeUndefined();
  expect(road(10, 9).vehicle).toBe('broken-down-vehicle');
  expect(road(10, 10).visibleGear).toEqual([]);
});

test('Nothing never rolls a subtable and the same event face routes by location', () => {
  for (const type of ['Road', 'Alley'] as const) {
    const random = vi.fn(() => 0);
    expect(generateScene('AA', type, random).discoveryId).toBe('nothing');
    expect(random).toHaveBeenCalledTimes(1);
  }
  expect(road(2, 1).discoveryId).toBe('electrical-disturbance');
  const rolls = [0.15, 0.05];
  expect(generateScene('AA', 'Alley', () => rolls.shift() ?? 0).discoveryId).toBe('falling-fire-escape');
  const missing = vi.fn(() => 0.35);
  expect(generateScene('AA', 'Store', missing)).toMatchObject({
    discoveryId: 'missing-npcs', description: expect.stringContaining('Empty shelves'), log: [],
  });
  expect(missing).toHaveBeenCalledTimes(1);
});

/** Enters a Road with a particular event and known seasonal weather. */
function discover(eventFace: number, seasonRoll = 0) {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    .mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(0)
    .mockReturnValueOnce(seasonRoll).mockReturnValueOnce(0);
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Tester' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  random.mockReturnValueOnce(0.15).mockReturnValueOnce((eventFace - 0.5) / 10);
  return submitRoll(entered.state, [1], module);
}

test('the icy car wounds once and revisiting keeps the result while another Road can differ', () => {
  const icy = discover(9);
  const failed = submitRoll(icy.state, [3], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(failed)), module);
  expect(module.gameViews?.character(restored.state)?.fields).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: 'Health Pool', value: '8/10' }),
    expect.objectContaining({ label: 'Banes', value: 'Broken limb' }),
  ]));
  const east = selectAction(restored.state, 'travel:BA', module);
  const otherRoad = submitRoll(east.state, [1], module);
  expect(otherRoad.state.moduleState).toMatchObject({ scenes: {
    AA: { discoveryId: 'car-passes', dodgeResolved: true }, BA: { discoveryId: 'working-vehicle' },
  } });
  const revisit = selectAction(otherRoad.state, 'travel:AA', module);
  expect(revisit.state.pendingRoll).toBeNull();
  expect(revisit.state.moduleState).toMatchObject({ character: { fields: { health: 8, wounds: 2 } } });
});

test('a car passes without a dodge in ordinary weather', () => {
  const clear = discover(9, 0.6);
  expect(clear.state.pendingRoll).toBeNull();
  expect(clear.events).toContainEqual(expect.objectContaining({
    target: 'sceneLog', text: 'A car drives by and continues down the road.',
  }));
});

test('cable failure leaves you on the near side and another route remains usable', () => {
  const cable = discover(1);
  const check = selectAction(cable.state, 'road:dash', module);
  expect(module.scenePrompt?.(check.state)).toMatchObject({ title: 'A fallen cable spits sparks across the road.' });
  const failed = submitRoll(check.state, [1], module);
  expect(failed.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ presentation: 'scene-result',
      message: 'The cable shocks you. Take a 1-point wound and lose 1 Health.',
      detail: expect.stringContaining('Electrical Burn') }) }));
  expect(module.gameLog?.(failed.state)).toContainEqual(expect.objectContaining({
    text: expect.stringContaining('Electrical Burn'),
  }));
  expect(failed.state.currentRoomId).toBe('AA');
  expect(failed.state.moduleState).toMatchObject({
    character: { fields: { health: 9, wounds: 1 } },
    exits: { 'AA:BA': { reason: 'Sparking cable', cleared: false } },
  });
  expect(selectAction(failed.state, 'travel:AB', module).state.currentRoomId).toBe('AB');
});


test('missing combat profiles reroll the same branch and never leak their narration', () => {
  const rolls = [.65, .25, .45]; // Adversary, escaped lunatic, quiet ditch.
  const random = vi.fn(() => rolls.shift() ?? 0);
  const found = generateScene('AA', 'Road', random);
  expect(found.discoveryId).toBe('quiet-road-ditch');
  expect(found.encounter).toBeUndefined();
  expect(found.log).toEqual([]);
  expect(random).toHaveBeenCalledTimes(3);

  const unsupported = vi.fn().mockReturnValue(.25).mockReturnValueOnce(.65);
  const quiet = generateScene('AA', 'Road', unsupported);
  expect(quiet).toMatchObject({ discoveryId: 'nothing', log: [] });
  expect(quiet.encounter).toBeUndefined();
  expect(unsupported).toHaveBeenCalledTimes(6);
});


test('the room brief describes a burst pipe even after taking the detour and resuming', () => {
  const road = discover(2);
  const outcome = selectAction(road.state, 'road:detour', module);
  for (const result of [road, restoreSession(JSON.parse(JSON.stringify(outcome)), module)]) {
    expect(result.events).toContainEqual(expect.objectContaining({
      target: 'locationDescription', text: expect.stringContaining('A burst pipe sends cloudy water across the street.'),
    }));
  }
});

test('a persistent roadblock stays in the room brief until its exit is cleared', () => {
  const road = discover(4);
  expect(road.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('East exit blocked: Rubble.'),
  }));
  const session = road.state.moduleState as import('./state').NeighborhoodWatchState;
  const edge = session.exits?.['AA:BA'];
  if (!edge) throw new Error('Expected a rubble obstruction.');
  const clearedState = { ...road.state, moduleState: { ...session,
    exits: { ...session.exits, 'AA:BA': { ...edge, cleared: true } },
  } };
  const restored = restoreSession({ state: clearedState, events: road.events }, module);
  const description = restored.events.find((event) => event.type === 'textOutput' &&
    event.target === 'locationDescription');
  expect(description).not.toMatchObject({ text: expect.stringContaining('East exit blocked') });
});
