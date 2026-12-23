import { withCreationPoints } from './creationTestFixtures';
import { afterEach, expect, test, vi } from 'vitest';
import { selectAction, startSession, submitForm, restoreSession } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';
import { generateScene } from './sceneTables';

afterEach(() => vi.restoreAllMocks());

test('each percentile band reaches its authored Alley event through Alley Discovery', () => {
  const ids = ['falling-fire-escape', 'flooded-drain', 'fresh-trail', 'gate-slams-shut', 'no-event',
    'dumpster-fire', 'giveaway-noise', 'wrong-shadow', 'motion-light', 'something-in-the-drain'];
  expect(ids.map((_, index) => {
    const rolls = [0.15, (index + 0.5) / 10];
    return generateScene('AA', 'Alley', () => rolls.shift() ?? 0).alleyEvent?.id;
  })).toEqual(ids);
});

/** Creates a playthrough and forces its first Alley event. */
function discover(face: number) {
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Tester' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  vi.spyOn(Math, 'random').mockReturnValue(0.99)
    .mockReturnValueOnce(0.15).mockReturnValueOnce((face - 0.5) / 10);
  return submitRoll(entered.state, [21], module);
}

test.each([
  [1, undefined, 'Health Pool', '9/10', '10/10'],
  [2, 'alley:wade', 'Conditions', 'Diseased', undefined],
  [8, undefined, 'Sanity', '9 / 10', '10 / 10'],
] as const)('Alley event %i applies its failed save effect once and success leaves it alone',
  (face, choice, label, failed, passed) => {
    const entry = discover(face);
    const pending = choice ? selectAction(entry.state, choice, module) : entry;
    const snapshot = restoreSession(JSON.parse(JSON.stringify(pending)), module);
    module.gameViews?.validate(snapshot.state);
    const lost = submitRoll(snapshot.state, [1], module);
    const restored = restoreSession(JSON.parse(JSON.stringify(lost)), module);
    expect(module.gameViews?.character(restored.state)?.fields.find((field) => field.label === label)?.value)
      .toBe(failed);
    expect(restored.state).toEqual(lost.state);
    const continued = submitRoll(snapshot.state, [10], module);
    expect(continued.events).toContainEqual(expect.objectContaining({ continuation: true }));
    const won = submitRoll(continued.state, [7], module);
    expect(module.gameViews?.character(won.state)?.fields.find((field) => field.label === label)?.value)
      .toBe(passed);
    expect(selectAction(restored.state, 'travel:AB', module).state.currentRoomId).toBe('AB');
  });

test('a service gate leaves another route and can be reopened from the other side', () => {
  const alley = discover(4);
  const attempted = selectAction(alley.state, 'alley:lockpick', module);
  const failed = submitRoll(attempted.state, [1], module);
  expect(selectAction(failed.state, 'travel:BA', module).state.currentRoomId).toBe('AA');
  const south = selectAction(failed.state, 'travel:AB', module);
  expect(south.state.currentRoomId).toBe('AB');
  const store = submitRoll(south.state, [53], module);
  const east = submitRoll(selectAction(store.state, 'travel:BB', module).state, [53], module);
  const otherSide = submitRoll(selectAction(east.state, 'travel:BA', module).state, [53], module);
  const opened = selectAction(otherSide.state, 'travel:AA', module);
  expect(opened.state.moduleState).toMatchObject({ exits: { 'AA:BA': { cleared: true } } });
  expect(selectAction(opened.state, 'travel:AA', module).state.currentRoomId).toBe('AA');
});

test('drain encounter appears only after investigation', () => {
  const alley = discover(10);
  expect(alley.state.moduleState).not.toMatchObject({ scenes: { AA: { encounter: expect.anything() } } });
  const walked = selectAction(alley.state, 'alley:walk-away', module);
  expect(selectAction(walked.state, 'alley:listen', module).events).toEqual([]);
  const listened = selectAction(alley.state, 'alley:listen', module);
  expect(listened.state.moduleState).toMatchObject({ scenes: {
    AA: { encounter: { id: 'drain-voice' }, alleyEvent: { resolved: true } },
  } });
});

test('pushing through the dumpster fire wounds on failure and crosses on success', () => {
  const fire = discover(6);
  const pending = selectAction(fire.state, 'alley:push', module);
  const failed = submitRoll(pending.state, [1], module);
  expect(failed.state.currentRoomId).toBe('AA');
  expect(failed.state.moduleState).toMatchObject({ character: { fields: { health: 9, wounds: 1 } } });
  expect(selectAction(failed.state, 'alley:push', module).events).toEqual([]);
  const exploding = submitRoll(pending.state, [10], module);
  const passed = submitRoll(exploding.state, [1], module);
  expect(passed.state.currentRoomId).toBe('BA');
  expect(passed.state.moduleState).toMatchObject({ character: { fields: { health: 10 } } });
});

test('the motion light exposes a usable service door', () => {
  const lit = discover(9);
  expect(lit.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'travel:BA', label: 'East', description: 'Service door',
  }));
  expect(selectAction(lit.state, 'travel:BA', module).state.currentRoomId).toBe('BA');
});

test('Wrong Shadow restores its pending narration and records exactly one outcome', () => {
  const narration = 'Your shadow stops under a fire escape. You take another step. ' +
    'It stays there, then turns its head to look at you.';
  const outcome = 'The wrong shadow rattles you. You lose 1 Sanity.';
  const pending = discover(8);
  const restored = restoreSession(JSON.parse(JSON.stringify(pending)), module);
  expect(restored.state.pendingRoll).toMatchObject({ actionId: 'alley:sanity', diceExpression: '1d10' });
  expect(module.scenePrompt?.(restored.state)).toMatchObject({ title: narration });
  const failed = submitRoll(restored.state, [1], module);
  expect(failed.state.pendingRoll).toBeNull();
  expect(failed.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: { kind: 'error', message: outcome, presentation: 'scene-result' } }));
  const resumed = restoreSession(JSON.parse(JSON.stringify(failed)), module);
  expect(module.scenePrompt?.(resumed.state)).toBeUndefined();
  expect(resumed.events.flatMap((event) =>
    event.type === 'textOutput' && event.target === 'sceneLog' && !event.logDivider ? [event.text] : [])).toEqual([narration, outcome]);
  expect(resumed.events.some((event) => event.type === 'toastRequested')).toBe(false);
});


test('the Dashboard shows active conditions immediately and restores them from the save', () => {
  const alley = discover(2);
  const pending = selectAction(alley.state, 'alley:wade', module);
  const failed = submitRoll(pending.state, [1], module);
  const badges = module.gameViews?.condition;
  expect(badges?.(failed.state)?.badges?.map(({ label }) => label)).toEqual(['Diseased']);
  expect(failed.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ presentation: 'scene-result', message: expect.stringContaining('diseased'),
      detail: expect.stringContaining('Minor Disease') }),
  }));
  expect(module.gameLog?.(failed.state)).toContainEqual(expect.objectContaining({
    text: expect.stringContaining('diseased'),
  }));
  const restored = restoreSession(JSON.parse(JSON.stringify(failed)), module);
  expect(badges?.(restored.state)?.badges).toEqual(badges?.(failed.state)?.badges);
  const session = restored.state.moduleState as NeighborhoodWatchState;
  const withFields = (fields: Partial<NeighborhoodWatchState['character']['fields']>) => ({
    ...restored.state, moduleState: { ...session, character: {
      ...session.character, fields: { ...session.character.fields, traumas: undefined, ...fields },
    } },
  });
  expect(badges?.(withFields({ wounds: 1, conditions: ['Diseased', 'Poisoned'] }))?.badges?.map(({ label }) => label))
    .toEqual(['Wounded', 'Diseased', 'Poisoned']);
  expect(badges?.(withFields({ health: 8, wounds: 0, conditions: [] }))?.badges).toEqual([]);
});
