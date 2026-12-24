import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import { withCreationPoints } from './creationTestFixtures';
import { traitCatalog } from './traitCatalog';
import type { NeighborhoodWatchState } from './state';
import type { EngineResult } from '../../engine/applyModuleRequests';

afterEach(() => vi.restoreAllMocks());

test('the exported catalog has the Boons and Banes at their listed prices', () => {
  expect(traitCatalog.filter(({ id }) => !id.includes('-phobia-')).map(({ name, points }) => [name, points])).toEqual([
    ['Likable', 1], ['Quick Reaction', 1], ['Always Watchful', 3], ['Light Eater', 2],
    ['Camelback', 2], ['Eagle Eyes', 2], ['Seen Worse', 2], ['Makeshift Mechanic', 2],
    ['Surefooted', 1], ['Iron Stomach', 1], ['Martial Artist', 3], ['Master Martial Artist', 5],
    ['Uncouth', 1], ['Poor Eyesight', 2],
    ['Butterfingers', 1], ['Heavy Footed', 1], ['Squeamish', 1], ['Weak Stomach', 1],
    ['Claustrophobic', 2], ['Slow Starter', 2], ['Always Thirsty', 2], ['White-Knuckle Driver', 1],
  ]);
  expect(traitCatalog.filter(({ kind }) => kind === 'boons')).toHaveLength(12);
  const initial = startSession(module);
  expect(selectAction(initial.state, 'creation:trait:add:likable', module).events)
    .toContainEqual(expect.objectContaining({ type: 'toastRequested',
      toast: expect.objectContaining({ message: expect.stringContaining('NPC reaction') }) }));
  expect(initial.state.moduleState).toMatchObject({ character: { fields: { unspentPoints: 50 } } });
});

/** Enters a starting tile with selected traits and an unresolved discovery die. */
function enter(...traits: string[]): EngineResult {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const initial = traits.reduce((result, id) =>
    selectAction(result.state, 'creation:trait:add:' + id, module), startSession(module));
  const created = submitForm(withCreationPoints(initial.state), 'create-character', { name: 'Barry' }, module);
  return selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
}

/** Returns the persistent module state for assertions. */
function stateOf(result: EngineResult): NeighborhoodWatchState {
  return result.state.moduleState as NeighborhoodWatchState;
}

test.each([['opponent', 7], ['ambush-character', 6]] as const)(
  'Quick Reaction adds to actual initiative and Slow Starter applies only in %s when unexpected',
  (option, total) => {
    const location = submitRoll(enter('quick-reaction', 'slow-starter').state, [53], module);
    const started = selectAction(location.state, 'melee:spawn:AA:0:' + option, module);
    const rolled = submitRoll(started.state, [5], module);
    expect(stateOf(rolled).scenes?.AA?.melee?.initiative.player).toBe(total);
    expect(stateOf(rolled).scenes?.AA?.melee?.fighters.player.reaction).toBe(1);
  },
);

test.each([
  ['light-eater', 'food', 26],
  ['camelback', 'water', 18],
  ['always-thirsty', 'water', 15],
] as const)(
  '%s applies its ration interval through the travel action',
  (trait, ration, due) => {
    const arrived = submitRoll(enter(trait).state, [53], module);
    const state = stateOf(arrived);

    // Helper to get the current quantity (assuming a quantity/count property)
    const getAmount = (s: typeof state) =>
      s.inventory.find(({ itemId }) => itemId === ration)?.quantity ?? 0;

    const startingAmount = getAmount(state); // Now 3

    for (const count of [due - 2, due - 1]) {
      const step = selectAction(
        { ...arrived.state, moduleState: { ...state, blocksTraveled: count } },
        'travel:BA',
        module
      );

      const newAmount = getAmount(stateOf(step));

      if (count === due - 2) {
        // Not due yet: quantity should stay at 3
        expect(newAmount).toBe(startingAmount);
      } else {
        // Due on this step: quantity should change (e.g., startingAmount - 1 if consumed, or + 1 if gained)
        expect(newAmount).toBe(startingAmount - 1);
      }
    }
  }
);


/** Forces a named Alley event at a location awaiting its discovery roll. */
function alley(entry: EngineResult, face: number): EngineResult {
  vi.mocked(Math.random).mockReturnValueOnce(0.15).mockReturnValueOnce((face - 0.5) / 10);
  return submitRoll(entry.state, [21], module);
}

test('Iron Stomach helps against dirty water without helping against fire', () => {
  const flooded = alley(enter('iron-stomach'), 2);
  const wade = selectAction(flooded.state, 'alley:wade', module);
  expect(stateOf(submitRoll(wade.state, [5], module)).character.fields.conditions).toBeUndefined();

  const fire = alley(enter('iron-stomach'), 6);
  const push = selectAction(fire.state, 'alley:push', module);
  expect(stateOf(submitRoll(push.state, [8], module)).character.fields.health).toBe(9);
});

test('Seen Worse survives a reload and applies again only on a new day', () => {
  const first = alley(enter('seen-worse'), 8);
  const passed = submitRoll(first.state, [6], module);
  expect(stateOf(passed)).toMatchObject({ seenWorseDay: 1, character: { fields: { sanity: 10 } } });
  const restored = restoreSession(JSON.parse(JSON.stringify(passed)), module);
  const neighbor = selectAction(restored.state, 'travel:BA', module);
  const second = alley(neighbor, 8);
  const missed = submitRoll(second.state, [6], module);
  expect(stateOf(missed)).toMatchObject({ seenWorseDay: 1, character: { fields: { sanity: 9 } } });

  const next = selectAction(missed.state, 'travel:CA', module);
  const state = stateOf(next);
  if (!state.time) throw new Error('Expected current-day weather.');
  const nextDay = { ...next, state: { ...next.state, moduleState: {
    ...state, time: { ...state.time, day: 2 },
  } } };
  const third = submitRoll(alley(nextDay, 8).state, [6], module);
  expect(stateOf(third)).toMatchObject({ seenWorseDay: 2, character: { fields: { sanity: 9 } } });
});
