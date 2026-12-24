import { afterEach, expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { encounterAdversary, sceneAdversary } from './melee';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Generates a location using exact ordinary dice faces. */
function scene(type: 'Road' | 'Park', ...faces: number[]) {
  return generateScene('AA', type, () => ((faces.shift() ?? 1) - 0.5) / 10, 'Escalation');
}

test('grounded discovery uses the correct human templates, specific profiles, and animal table', () => {
  expect(sceneAdversary(scene('Road', 4, 6).encounter)).toMatchObject({
    name: 'Police Officer', xp: 2, health: 5, skills: { projectiles: 3 }, resistances: { piercing: 2 },
  });
  expect(sceneAdversary(scene('Road', 4, 1, 8, 10).encounter)).toMatchObject({
    name: 'Sniper', xp: 4, dexterity: 4, skills: { projectiles: 5 }, weapon: { name: 'Sniper Rifle' },
  });
  expect(sceneAdversary(scene('Road', 4, 3).encounter)).toMatchObject({ name: 'Lost Child', health: 3, xp: 0 });
  expect(sceneAdversary(scene('Road', 4, 4).encounter)).toMatchObject({ name: 'Mugger', toughness: 3, xp: 2 });
  expect(sceneAdversary(scene('Road', 4, 8, 1).encounter)).toMatchObject({ name: 'Dog', xp: 0, dexterity: 6 });
  expect(sceneAdversary(scene('Road', 7, 8, 10).encounter)).toMatchObject({ name: 'Cat', xp: 0 });
  expect(sceneAdversary(scene('Park', 7, 8).encounter)).toMatchObject({ name: 'Bear', health: 8, xp: 2 });
  expect(sceneAdversary(scene('Park', 7, 9).encounter)).toMatchObject({ name: 'Wolf', health: 6, xp: 1 });
  expect(Array.from({ length: 10 }, (_, index) => scene('Park', 7, index + 1).encounter?.id)).toEqual([
    'dog', 'cat', 'rat', 'raven', 'snake', 'farm-animal', 'deer', 'bear', 'wolf', 'gorilla',
  ]);
});

test('saved animal variants retain venom, species, and sex-specific attacks and loot', () => {
  expect(sceneAdversary(scene('Park', 7, 5, 4).encounter)?.venomous).toBe(true);
  expect(sceneAdversary(scene('Park', 7, 5, 5).encounter)?.venomous).toBe(false);
  expect(sceneAdversary(scene('Park', 7, 6, 8).encounter)).toMatchObject({ name: 'Goat', weapon: { name: 'Headbutt' } });
  expect(sceneAdversary(scene('Park', 7, 6, 6).encounter)).toMatchObject({ name: 'Horse', weapon: { name: 'Bite' } });
  const buck = scene('Park', 7, 7, 6);
  expect(sceneAdversary(JSON.parse(JSON.stringify(buck.encounter)))).toMatchObject({
    name: 'Buck', weapon: { name: 'Gore', skill: 'unarmed' }, loot: expect.arrayContaining(['antlers']),
  });
  expect(sceneAdversary(scene('Park', 7, 7, 5).encounter)?.loot).not.toContain('antlers');
  expect(encounterAdversary('test-mugger')).toMatchObject({ xp: 0, weapon: { fixedDamage: 4 } });
});

/** Reads module state from a gameplay result. */
function data(result: EngineResult) {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Reloads through the save-validation and session lifecycle. */
function reload(result: EngineResult) {
  const saved = JSON.parse(JSON.stringify(result)) as EngineResult;
  module.gameViews?.validate(saved.state);
  return restoreSession(saved, module);
}

/** Starts an existing Bear encounter to verify compatibility with earlier saves. */
function startBear(entered: EngineResult) {
  const park = submitRoll(entered.state, [74], module);
  const saved = data(park);
  const id = saved.currentLocationId;
  const bear = scene('Park', 7, 8).encounter;
  const restored = reload({ ...park, state: { ...park.state, moduleState: {
    ...saved, scenes: { ...saved.scenes, [id]: { ...saved.scenes![id]!, encounter: bear } },
  } } });
  const fight = selectAction(restored.state, 'melee:start', module);
  return submitRoll(submitRoll(fight.state, [8], module).state, [1], module);
}

/** Defeats the active enemy through one real attack and damage sequence. */
function defeat(turn: EngineResult) {
  const attack = selectAction(turn.state, 'melee:attack', module);
  const hit = submitRoll(submitRoll(attack.state, [10], module).state, [3], module);
  const damage = submitRoll(submitRoll(hit.state, [10], module).state, [9], module);
  return submitRoll(damage.state, [1], module);
}

test('fleeing pays nothing and two separate Bears award XP and loot once each across reloads', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const first = startBear(entered);
  const attempt = selectAction(first.state, 'melee:flee:random', module);
  const escaped = submitRoll(submitRoll(attempt.state, [10], module).state, [5], module);
  expect(module.gameViews?.character(escaped.state)?.counter).toMatchObject({ label: 'XP', value: '0 / 0' });
  const next = submitRoll(escaped.state, [53], module);
  const returned = selectAction(next.state, 'travel:AA', module);
  const reentered = selectAction(returned.state, 'melee:start', module);
  const renewed = submitRoll(submitRoll(reentered.state, [8], module).state, [1], module);
  const won = reload(defeat(renewed));
  expect(data(won).character.fields.xp).toBe(2);
  expect(module.gameLog?.(won.state)?.filter(({ text }) => text === 'You gained 2 XP.')).toHaveLength(1);
  const food = data(won).scenes?.AA?.visibleGear?.find(({ gearId }) => gearId === 'food');
  if (!food) throw new Error('Expected food from the Bear.');
  expect(food.quantity).toBe(5);
  expect(won.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'loot-encounter', choices: expect.arrayContaining([
      expect.objectContaining({ actionId: 'loot:' + food.id }),
    ]),
  }));
  const picked = selectAction(won.state, 'loot:' + food.id, module);
  const revisited = reload(selectAction(selectAction(picked.state, 'travel:BA', module).state,
    'travel:AA', module));
  expect(() => selectAction(revisited.state, 'loot:' + food.id, module)).toThrow();
  expect(data(revisited).inventory.filter(({ instanceId }) => instanceId === food.id)).toHaveLength(1);
  expect(data(picked).inventory).toContainEqual({ itemId: 'food', quantity: 5, instanceId: food.id });
  const second = startBear(selectAction(picked.state, 'travel:AB', module));
  const final = reload(defeat(second));
  expect(data(final).character.fields.xp).toBe(4);
  expect(module.gameViews?.character(final.state)?.counter).toMatchObject({ label: 'XP', value: '4 / 4' });
  const rejected = selectAction(final.state, 'customize:strength:3', module);
  expect(rejected.state).toEqual(final.state);
  expect(rejected.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'error', message: 'Not enough XP. Strength 1 → 3 costs 7 XP.' } });
  const trained = reload(selectAction(final.state, 'customize:skill:stealth:1', module));
  const trainedSheet = module.gameViews?.character(trained.state);
  expect(trainedSheet?.counter).toEqual({
    label: 'XP', value: '3 / 4', description: '3 unspent XP out of 4 earned.',
  });
  expect(trainedSheet?.fields.find((item) => item.id === 'skill:stealth')?.rating?.value).toBe(1);
  const upgraded = reload(selectAction(trained.state, 'customize:strength:2', module));
  const sheet = module.gameViews?.character(upgraded.state);
  expect(sheet?.counter?.value).toBe('0 / 4');
  expect(sheet?.fields.find((item) => item.id === 'strength')?.rating).toMatchObject({ value: 2 });
  expect(sheet?.fields.every(({ rating }) => !rating?.actionPrefix)).toBe(true);
  expect(module.gameLog?.(final.state)?.filter(({ text }) => text === 'You gained 2 XP.')).toHaveLength(2);
});

test('a Cat defeat clears active text, persists across revisits, and reads older saves', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  vi.mocked(Math.random).mockReturnValueOnce(0.65).mockReturnValueOnce(0.15);
  const park = submitRoll(entered.state, [74], module);
  expect(module.gameViews?.encounter?.(park.state)).toMatchObject({ name: 'Cat', notice: expect.stringMatching(/animal nearby/) });
  expect(park.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'melee:flee', placement: 'encounter', actionSymbol: 'flee',
  }));
  const flee = selectAction(park.state, 'melee:flee:BA', module);
  expect(submitRoll(submitRoll(flee.state, [10], module).state, [9], module).state.currentRoomId).toBe('BA');
  const combat = selectAction(park.state, 'melee:start', module);
  const won = defeat(submitRoll(submitRoll(combat.state, [8], module).state, [1], module));
  const leave = selectAction(won.state, 'travel:BA', module);
  const next = submitRoll(leave.state, [53], module);
  const returned = reload(selectAction(next.state, 'travel:AA', module));
  expect(module.gameViews?.encounter?.(returned.state)).toMatchObject({ name: 'Cat', status: 'Defeated' });
  expect(returned.events.flatMap((event) => event.type === 'textOutput' &&
    event.target === 'locationDescription' ? [event.text] : []).join(' ')).not.toMatch(/animal nearby/);
  expect(module.gameLog?.(returned.state)).toEqual(expect.arrayContaining([
    expect.objectContaining({ text: expect.stringMatching(/animal nearby/) }),
    expect.objectContaining({ text: 'There is no loot.' }),
  ]));
  expect(returned.events.some((event) => event.type === 'actionOffered' &&
    ['loot-encounter', 'melee:start', 'melee:flee'].includes(event.actionId))).toBe(false);

  const session = data(returned);
  const savedScene = session.scenes?.AA;
  if (!savedScene) throw new Error('Missing Cat scene.');
  const legacy = reload({ ...returned, state: { ...returned.state, moduleState: {
    ...session, scenes: { ...session.scenes, AA: { ...savedScene, encounterNotice: undefined,
      description: 'An animal stirs nearby.' } },
  } } });
  expect(module.gameViews?.encounter?.(legacy.state)).toMatchObject({ name: 'Cat', status: 'Defeated' });
  expect(legacy.events.flatMap((event) => event.type === 'textOutput' &&
    event.target === 'locationDescription' ? [event.text] : []).join(' ')).not.toContain('animal stirs');
});


test('an existing Road Gator encounter offers Attack and starts initiative after reload', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  vi.mocked(Math.random).mockReturnValueOnce(.65).mockReturnValueOnce(.45);
  const road = submitRoll(entered.state, [1], module);
  const old = road.state.moduleState as NeighborhoodWatchState;
  const scene = old.scenes!.AA!;
  const restored = reload({ ...road, state: { ...road.state, moduleState: { ...old, scenes: { AA: {
    ...scene, encounter: { kind: 'monster', id: 'road-gator', statBlockId: 'road-gator' },
  } } } } });
  const view = module.gameViews?.encounter?.(restored.state);
  expect(view).toMatchObject({ name: 'Sewer Gator',
    interaction: { item: { actions: expect.arrayContaining(['attack']) } } });
  const id = view?.interaction?.item.id;
  if (!id) throw new Error('Expected a Road Gator combat action.');
  const combat = performAction(restored.state, id, 'attack', module);
  expect(combat.state.pendingRoll?.actionId).toBe('melee:roll');
  expect(combat.state.moduleState).toMatchObject({ scenes: { AA: { melee: { phase: 'initiative',
    fighters: { enemy: { name: 'Sewer Gator', health: 6, weapon: { name: 'Bite' } } },
  } } } });
});
