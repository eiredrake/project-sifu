import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';

afterEach(() => vi.restoreAllMocks());

/** Supplies exact ordinary d10 faces to the linked resolver. */
function road(...faces: number[]) {
  return generateScene('AA', 'Road', () => ((faces.shift() ?? 1) - 0.5) / 10);
}

test('Road Discovery uses the exact ranges and branches', () => {
  expect(Array.from({ length: 10 }, (_, index) => road(index + 1, 4).discoveryId)).toEqual([
    'blocked-by-debris', 'blocked-by-debris', 'blocked-by-debris',
    'mugger', 'mugger', 'mugger',
    'mile-marker-killer', 'mile-marker-killer', 'mile-marker-killer', 'discarded-weapon',
  ]);
  expect(Array.from({ length: 10 }, (_, index) => road(7, 6, index + 1).discoveryId)).toEqual([
    'ghoul', 'mi-go', 'great-unclean-one', 'star-spawn', 'formless-beast', 'corner-hound',
    'hunter-in-the-dark', 'tentacled-horror', 'shoggoth', 'the-hungerer',
  ]);
  expect(road(4, 4).encounter?.id).toBe('mugger');
  expect(road(4, 5).encounter).toBeUndefined();
  expect(road(10, 9).vehicle).toBe('broken-down-vehicle');
  expect(road(10, 10).visibleGear).toEqual([]);
});

/** Enters a Road with a particular event and known seasonal weather. */
function discover(eventFace: number, seasonRoll = 0) {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    .mockReturnValueOnce(0).mockReturnValueOnce(seasonRoll).mockReturnValueOnce(0);
  const started = startSession(module);
  const created = submitForm(started.state, 'create-character', { name: 'Tester' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  random.mockReturnValueOnce(0).mockReturnValueOnce((eventFace - 0.5) / 10);
  return submitRoll(entered.state, [1], module);
}

test('the icy car wounds once and revisiting keeps the result while another Road can differ', () => {
  const icy = discover(9);
  const failed = submitRoll(icy.state, [3], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(failed)), module);
  expect(module.gameViews?.character(restored.state)?.fields).toEqual(expect.arrayContaining([
    { label: 'Health Pool', value: 8 }, { label: 'Banes', value: 'Broken limb' },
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
  const failed = submitRoll(check.state, [1], module);
  expect(failed.state.currentRoomId).toBe('AA');
  expect(failed.state.moduleState).toMatchObject({
    character: { fields: { health: 9, wounds: 1 } },
    exits: { 'AA:BA': { reason: 'Sparking cable', cleared: false } },
  });
  expect(selectAction(failed.state, 'travel:AB', module).state.currentRoomId).toBe('AB');
});
