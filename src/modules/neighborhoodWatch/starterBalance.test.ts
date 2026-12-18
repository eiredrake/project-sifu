import { afterEach, expect, test, vi } from 'vitest';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { encounterAdversary, hitTarget, mugger } from './melee';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

test('starter foes have TN 4 or 5 and the player keeps base 5', () => {
  const rat = encounterAdversary('rat')!;
  expect(rat).toMatchObject({ dexterity: 2, reaction: 3, health: 1, skills: { dodge: 0 } });
  expect(hitTarget(rat, 'Dodge', 'enemy')).toBe(4);
  expect(hitTarget(mugger, 'Dodge', 'enemy')).toBe(4);
  expect(hitTarget(encounterAdversary('mugger')!, 'Dodge', 'enemy')).toBe(5);
  expect(hitTarget(mugger, 'Dodge', 'player')).toBe(7);
});

test.each([[33, 0.49, 0.29, true], [53, 0.64, 0.49, true], [33, 0.5, 0.3, false],
  [53, 0.65, 0.5, false]] as const)('supply search at location face %i records the result once',
  (face, water, food, found) => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
    expect((created.state.moduleState as NeighborhoodWatchState).inventory).toEqual(expect.arrayContaining([
      { itemId: 'food', quantity: 3 }, { itemId: 'water', quantity: 3 },
    ]));
    const picked = selectAction(created.state, 'AA', module);
    const entered = selectAction(picked.state, 'begin', module);
    const discovered = submitRoll(entered.state, [face], module);
    const pending = selectAction(discovered.state, 'search-scene', module);
    module.gameViews?.validate(pending.state);
    random.mockReturnValueOnce(water).mockReturnValueOnce(food).mockReturnValueOnce(0).mockReturnValueOnce(0.99);
    const done = submitRoll(pending.state, [1], module);
    const restored = restoreSession(JSON.parse(JSON.stringify(done)), module);
    expect((restored.state.moduleState as NeighborhoodWatchState).scenes?.AA?.supplySearch)
      .toEqual(found ? { water: 2, food: 4 } : { water: 0, food: 0 });
    expect(restored.events.some((event) => event.type === 'actionOffered' && event.actionId === 'search-scene')).toBe(false);
    const afterPickup = found ? performAction(restored.state, 'AA:search:water', 'pick-up', module) : restored;
    const away = selectAction(afterPickup.state, 'travel:BA', module);
    const next = submitRoll(away.state, [53], module);
    const back = selectAction(next.state, 'travel:AA', module);
    expect((back.state.moduleState as NeighborhoodWatchState).scenes?.AA?.visibleGear)
      .not.toContainEqual(expect.objectContaining({ id: 'AA:search:water' }));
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
  const result = submitRoll(pending.state, [8], module);
  expect(result.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'info', presentation: 'scene-result', message: 'You find nothing concealed.' } });
  expect(module.gameLog?.(result.state)).toContainEqual(expect.objectContaining({ text: 'You find nothing concealed.' }));
  expect(selectAction(result.state, 'search-scene', module).state.pendingRoll).toBeNull();
});
