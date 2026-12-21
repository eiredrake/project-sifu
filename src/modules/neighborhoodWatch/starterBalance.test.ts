import { afterEach, expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { encounterAdversary, hitTarget, mugger } from './melee';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

test('starter foes use fixed TN 4 and the player keeps base 5', () => {
  const rat = encounterAdversary('rat')!;
  expect(rat).toMatchObject({ dexterity: 2, reaction: 3, health: 1, skills: { dodge: 0 } });
  expect(hitTarget(rat, 'Dodge', 'enemy')).toBe(4);
  expect(hitTarget(mugger, 'Dodge', 'enemy')).toBe(4);
  expect(hitTarget(encounterAdversary('mugger')!, 'Dodge', 'enemy')).toBe(4);
  expect(hitTarget(mugger, 'Dodge', 'player')).toBe(7);
});

test.each([[4, 2], [8, 2], [9, 3], [10, 3]] as const)(
  'a Search roll of %i finds %i Food on the same pantry result', (face, quantity) => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
    expect((created.state.moduleState as NeighborhoodWatchState).inventory).toEqual(expect.arrayContaining([
      { itemId: 'food', quantity: 3 }, { itemId: 'water', quantity: 3 },
    ]));
    const picked = selectAction(created.state, 'AA', module);
    const entered = selectAction(picked.state, 'begin', module);
    const discovered = submitRoll(entered.state, [33], module);
    expect(discovered.state.moduleState).toMatchObject({ scenes: { AA: {
      discoveryId: 'nothing', visibleGear: [],
    } } });
    const pending = selectAction(discovered.state, 'search-scene', module);
    module.gameViews?.validate(pending.state);
    random.mockClear();
    const done = submitRoll(pending.state, [face], module);
    expect(random).toHaveBeenCalledTimes(1);
    const restored = restoreSession(JSON.parse(JSON.stringify(done)), module);
    expect(restored.state.moduleState).toMatchObject({ scenes: { AA: {
      searched: true, visibleGear: [{ id: 'AA:search:loot', gearId: 'food', quantity }],
    } } });
    expect(random).toHaveBeenCalledTimes(1);
    expect(restored.events.some((event) => event.type === 'actionOffered' && event.actionId === 'search-scene')).toBe(false);
    const afterPickup = performAction(restored.state, 'AA:search:loot', 'pick-up', module);
    const away = selectAction(afterPickup.state, 'travel:BA', module);
    const next = submitRoll(away.state, [53], module);
    const back = selectAction(next.state, 'travel:AA', module);
    expect((back.state.moduleState as NeighborhoodWatchState).scenes?.AA?.visibleGear).toEqual([]);
    expect(selectAction(back.state, 'search-scene', module).state.pendingRoll).toBeNull();
  });

test('a quiet Park offers Search once and sends a no-find result to the prompt and Scene Log', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
  const picked = selectAction(created.state, 'AA', module);
  const entered = selectAction(picked.state, 'begin', module);
  const park = submitRoll(entered.state, [74], module);
  expect(park.events).toContainEqual(expect.objectContaining({ actionId: 'search-scene' }));
  const pending = selectAction(park.state, 'search-scene', module);
  module.gameViews?.validate(pending.state);
  vi.mocked(Math.random).mockClear();
  const result = submitRoll(pending.state, [3], module);
  expect(Math.random).not.toHaveBeenCalled();
  expect(result.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'info', presentation: 'scene-result', message: 'You don’t find anything.' } });
  expect(module.gameLog?.(result.state)).toContainEqual(expect.objectContaining({ text: 'You don’t find anything.' }));
  const restored = restoreSession(JSON.parse(JSON.stringify(result)), module);
  expect(selectAction(restored.state, 'search-scene', module).state.pendingRoll).toBeNull();
});
