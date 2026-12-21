import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { carryingCapacity } from './capacity';
import { collectSearchSupplies } from './searchLoot';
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
      searched: true, visibleGear: [],
    } }, inventory: expect.arrayContaining([{ itemId: 'food', quantity: 3 + quantity }]) });
    expect(random).toHaveBeenCalledTimes(1);
    expect(restored.events.some((event) => event.type === 'actionOffered' && event.actionId === 'search-scene')).toBe(false);
    const away = selectAction(restored.state, 'travel:BA', module);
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


test.each([false, true])('Search packs a partial find or drinks directly from the find when full (dry: %s)',
  (dry) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
    const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
    const house = submitRoll(entered.state, [33], module);
    const original = house.state.moduleState as NeighborhoodWatchState;
    const filled: NeighborhoodWatchState = { ...original, blocksTraveled: 5,
      inventory: dry ? [{ itemId: 'batteries', quantity: 10 }]
        : [{ itemId: 'batteries', quantity: 9 }, { itemId: 'food', quantity: 4 }],
      missedRations: dry ? ['water'] : [],
    };
    expect(carryingCapacity(filled).available).toBe(0);
    const pending = selectAction({ ...house.state, moduleState: filled }, 'search-scene', module);
    vi.mocked(Math.random).mockReturnValue(dry ? .40 : 0);
    const result = submitRoll(pending.state, [9], module);
    const resumed = restoreSession(JSON.parse(JSON.stringify(result)), module);
    const state = resumed.state.moduleState as NeighborhoodWatchState;
    expect(state.scenes?.AA?.visibleGear).toEqual([
      { id: 'AA:search:loot', gearId: dry ? 'water' : 'food', quantity: 2 },
    ]);
    expect(state.inventory).toEqual(dry ? filled.inventory
      : [{ itemId: 'batteries', quantity: 9 }, { itemId: 'food', quantity: 5 }]);
    if (dry) {
      expect(module.gameViews?.condition?.(resumed.state)?.needs?.[1]).toMatchObject({ current: 0 });
      expect(state.survival?.lastDrink).toBe(5);
      expect(state.character.fields.health).toBe(filled.character.fields.health);
    }
    const detail = dry ? 'You drink 1 Water. You leave 2 × Water here.'
      : 'You pick up 1 × Food. You leave 2 × Food here.';
    expect(result.events).toContainEqual(expect.objectContaining({
      toast: expect.objectContaining({ presentation: 'scene-result', message: expect.stringContaining(detail) }),
    }));
    expect(module.gameLog?.(resumed.state).filter(({ text }) => text.includes(detail))).toHaveLength(1);
    expect(selectAction(resumed.state, 'search-scene', module).events).toEqual([]);
  });

test('a find with both ration types consumes each matching unmet need first', () => {
  const session = startSession(module).state.moduleState as NeighborhoodWatchState;
  const found = collectSearchSupplies({ ...session, inventory: [], missedRations: ['food', 'water'] }, [
    { id: 'food', gearId: 'food' }, { id: 'water', gearId: 'water' },
  ]);
  expect(found.session.missedRations).toEqual([]);
  expect(found.session.inventory).toEqual([]);
  expect(found.remaining).toEqual([]);
  expect(found.messages).toEqual(['You eat 1 Food.', 'You drink 1 Water.']);
});
