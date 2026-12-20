import { afterEach, expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { performAction, restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Starts a new road scene and generates its looter through the regular tables. */
function looter() {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
  const picked = selectAction(created.state, 'AA', module);
  const entered = selectAction(picked.state, 'begin', module);
  vi.mocked(Math.random).mockReturnValueOnce(0.35).mockReturnValueOnce(0.65);
  return submitRoll(entered.state, [1], module);
}

/** Reads the active module save. */
function saved(result: EngineResult) {
  return result.state.moduleState as NeighborhoodWatchState;
}

test('natural looter offers only opening actions and initiative enters the existing fight flow', () => {
  const opened = looter();
  expect(module.scenePrompt?.(opened.state)?.title).toBe('A looter steps out of an alley.');
  expect(opened.events.flatMap((event) => event.type === 'actionOffered' ? [event.label] : [])).toEqual([
    'Roll Initiative', 'Flee', 'Stealth',
  ]);
  expect(opened.events).toContainEqual(expect.objectContaining({ actionId: 'melee:start', startsRoll: true }));
  expect(module.gameLog?.(opened.state)?.filter(({ text }) => text === 'A looter steps out of an alley.')).toHaveLength(1);
  const initiative = selectAction(opened.state, 'melee:start', module);
  expect(initiative.state.pendingRoll).toMatchObject({ actionId: 'melee:roll', diceExpression: '1d10' });
  const turn = submitRoll(submitRoll(initiative.state, [8], module).state, [1], module);
  expect(module.scenePrompt?.(turn.state)?.title).toBe('It’s your turn!');
});

test('Stealth at the exact TN hides for one visit and the same living opponent returns', () => {
  const opened = looter();
  const initiative = selectAction(opened.state, 'melee:start', module);
  const original = saved(initiative);
  const scene = original.scenes?.AA;
  if (!scene?.melee) throw new Error('Expected a looter fight.');
  const fight = scene.melee;
  const opening = { ...opened.state, moduleState: { ...original, scenes: { AA: { ...scene,
    melee: { ...fight, phase: 'finished', escaped: true,
      fighters: { ...fight.fighters, enemy: { ...fight.fighters.enemy, health: 2 } } },
  } } } };
  const pending = selectAction(opening, 'melee:opening-stealth', module);
  const resumed = restoreSession(JSON.parse(JSON.stringify(pending)), module);
  module.gameViews?.validate(resumed.state);
  const failure = submitRoll(resumed.state, [4], module);
  expect(failure.state.pendingRoll?.actionId).toBe('melee:roll');
  const success = submitRoll(resumed.state, [5], module);
  expect(module.scenePrompt?.(success.state)).toBeUndefined();
  expect(saved(success).scenes?.AA?.hiddenFromEncounter).toBe(true);
  expect(success.events).toContainEqual(expect.objectContaining({ actionId: 'travel:BA' }));
  const departed = selectAction(success.state, 'travel:BA', module);
  const visited = submitRoll(departed.state, [53], module);
  const returned = selectAction(visited.state, 'travel:AA', module);
  expect(module.scenePrompt?.(returned.state)?.title).toBe('A looter steps out of an alley.');
  expect(saved(returned).scenes?.AA?.melee?.fighters.enemy.health).toBe(2);
});

test('opening Flee uses the saved escape check and failure leads to initiative', () => {
  const opened = looter();
  const attempt = selectAction(opened.state, 'melee:flee:BA', module);
  expect(attempt.events).toContainEqual(expect.objectContaining({ label: 'Flee (TN 8)' }));
  expect(submitRoll(attempt.state, [1], module).state.pendingRoll?.actionId).toBe('melee:roll');
  const escaped = submitRoll(attempt.state, [7], module);
  expect(escaped.state.currentRoomId).toBe('BA');
  expect(saved(escaped).blocksTraveled).toBe(1);
});

test('an ambush keeps the existing surprise initiative and offers no opening choices', () => {
  const opened = looter();
  // Use a quiet starting tile to exercise the existing forced-ambush test spawn.
  const state = saved(opened);
  const scene = state.scenes?.AA;
  if (!scene) throw new Error('Expected a scene.');
  const quiet = { ...opened.state, moduleState: { ...state, scenes: { AA: { ...scene, encounter: undefined } } } };
  const ambush = selectAction(quiet, 'melee:spawn:AA:0:ambush-character', module);
  expect(module.scenePrompt?.(ambush.state)?.title).toBe('You are ambushed by Mugger!');
  expect(ambush.events.filter(({ type }) => type === 'actionOffered')).toEqual([]);
  const enemy = submitRoll(submitRoll(ambush.state, [8], module).state, [1], module);
  expect(saved(enemy).scenes?.AA?.melee).toMatchObject({ phase: 'attack', acting: 'enemy' });
  expect(module.scenePrompt?.(enemy.state)?.title).toContain('Mugger attacks');
});

test('actionable looter shares valid encounter choices and reaches player and defense prompts', () => {
  const opened = looter();
  const view = module.gameViews?.encounter?.(opened.state)?.interaction;
  expect(view).toMatchObject({ before: 'A ', after: ' is here.',
    item: { phrase: 'looter', actions: ['examine', 'attack', 'flee', 'stealth'] } });
  if (!view) throw new Error('Missing looter interaction.');
  const { id } = view.item;
  const examined = performAction(opened.state, id, 'examine', module);
  expect(examined.state).toBe(opened.state);
  expect(examined.events).toContainEqual(expect.objectContaining({
    type: 'formRequested', form: expect.objectContaining({
      title: 'Looter', fields: [expect.objectContaining({ kind: 'display', value: expect.any(String) })],
    }),
  }));
  const fleeing = performAction(opened.state, id, 'flee', module);
  expect(fleeing.state).toBe(opened.state);
  expect(fleeing.events).toContainEqual(expect.objectContaining({
    type: 'formRequested', form: expect.objectContaining({ title: 'Flee' }),
  }));
  expect(performAction(opened.state, id, 'stealth', module).state.pendingRoll?.actionId)
    .toBe('melee:opening-stealth:roll');
  const initiative = performAction(opened.state, id, 'attack', module);
  expect(initiative.state.pendingRoll?.actionId).toBe('melee:roll');
  const turn = submitRoll(submitRoll(initiative.state, [8], module).state, [1], module);
  expect(module.scenePrompt?.(turn.state)).toMatchObject({
    title: 'It’s your turn!', facts: ['Health: 10', 'Weapon: Fists', 'Hit TN 4'],
    unavailableActions: ['Stealth'],
  });
  expect(turn.events.filter(({ type }) => type === 'actionOffered')).toEqual(
    expect.arrayContaining(['Attack!', 'Equip Weapon', 'Inventory', 'Flee'].map((label) =>
      expect.objectContaining({ label }))),
  );
  expect(() => performAction(turn.state, id, 'stealth', module)).toThrow();
  const attack = selectAction(turn.state, 'melee:attack', module);
  const miss = submitRoll(attack.state, [1], module);
  expect(miss.state.pendingRoll?.owner).toBe('adversary');
  const incoming = submitRoll(miss.state, [5], module);
  expect(incoming.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'melee:Dodge',
  }));
  expect(incoming.events.some((event) => event.type === 'actionOffered' &&
    event.actionId.startsWith('travel:'))).toBe(false);
});
