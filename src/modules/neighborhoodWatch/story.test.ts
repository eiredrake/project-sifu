import { expect, test } from 'vitest';
import { restoreSession, selectAction } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import type { GameState } from '../../engine/gameState';
import { locationIds } from './map';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import { availableClue, clueAction, emptyStory, recoverClue, reportAction, storyBalance,
  surfaceExploration } from './story';
import { createInitialState, type NeighborhoodWatchState } from './state';

/** Builds a quiet street snapshot at a given count of distinct revealed surface tiles. */
function exploration(count: number, prior = createInitialState('Tester'), index = count - 1): GameState {
  const currentLocationId = locationIds[index];
  return { currentRoomId: currentLocationId, pendingRoll: null, moduleState: {
    ...prior, isCharacterCreated: true, currentLocationId,
    discoveredLocations: { ...prior.discoveredLocations,
      ...Object.fromEntries(locationIds.slice(0, count).map((id) => [id, 'Road'])),
    }, scenes: { ...prior.scenes, [currentLocationId]: generateScene(currentLocationId, 'Road', () => 0) },
  } satisfies NeighborhoodWatchState };
}

/** Reads Neighborhood Watch's typed snapshot in assertions. */
function session(state: GameState): NeighborhoodWatchState {
  return state.moduleState as NeighborhoodWatchState;
}

test('four distinct blocks deliver the clues by 45% with a noncombat path to Escalation', () => {
  let state = exploration(14);
  expect(session(state).story).toEqual(emptyStory);
  for (const count of [15, 25, 35, 45]) {
    state = exploration(count, session(state));
    const found = selectAction(state, clueAction, module);
    const sameSpot = selectAction(found.state, clueAction, module);
    expect(sameSpot.state).toEqual(found.state);
    expect(found.events.some(({ type }) => type === 'toastRequested')).toBe(true);
    state = restoreSession(JSON.parse(JSON.stringify(found)), module).state;
  }
  expect(session(state).story?.stage).toBe('Discovery');
  expect(module.missions?.(state)?.find(({ id }) => id === 'story:crisis')?.objectives).toHaveLength(4);
  expect(session(state).character.fields.xp).toBe(0);
  for (let index = 0; index < 6; index += 1) {
    const onBlock = exploration(50, session(state), index);
    const reported = selectAction(onBlock, reportAction, module);
    state = reported.state;
    expect(selectAction(state, reportAction, module).state).toEqual(state);
  }
  expect(session(state).character.fields.xp).toBe(storyBalance.escalationXpSpent);
  state = selectAction(state, 'customize:skill:notice:4', module).state;
  const escalated = selectAction(state, 'customize:skill:dodge:1', module);
  const final = selectAction(escalated.state, 'customize:skill:stealth:1', module);
  expect(final.state.currentRoomId).toBe(state.currentRoomId);
  expect(session(final.state).story?.stage).toBe('Escalation');
  expect(final.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ message: expect.stringContaining('Escalation.') }),
  }));
  const saved = restoreSession(JSON.parse(JSON.stringify(final)), module);
  expect(session(saved.state).story).toEqual(session(final.state).story);
  expect(saved.events.some(({ type }) => type === 'toastRequested')).toBe(false);
});

test('a completely revealed surface lets one clear block recover all missing clues', () => {
  let state = exploration(100);
  for (let count = 1; count <= 4; count += 1) {
    state = selectAction(state, clueAction, module).state;
    expect(Object.keys(session(state).story!.found)).toHaveLength(count);
  }
  expect(session(state).story?.stage).toBe('Discovery');
});

test('extra floors do not count, alternate sources vary, and future encounters honor the stage', () => {
  const state = session(exploration(15));
  expect(surfaceExploration({ ...state, discoveredLocations: {
    ...state.discoveredLocations, 'AA-i': 'House', 'AA-u': 'Sewer Tunnel',
  } })).toBe(.15);
  const candidates = locationIds.slice(0, 15).map((id) => ({ ...state, currentLocationId: id }));
  for (const source of ['npc', 'search'] as const) {
    const candidate = candidates.find((entry) => availableClue(entry, source));
    expect(candidate && recoverClue(candidate, source)).toBeDefined();
  }
  const roll = (stage: 'Initial Crisis' | 'Escalation') => {
    const draws = [.65, .15];
    return generateScene('AA', 'Road', () => draws.shift() ?? 0, stage);
  };
  expect(roll('Initial Crisis').encounter).toBeUndefined();
  expect(roll('Escalation').encounter?.statBlockId).toBe('scarecrow');
});

test('a failed Search spends the local attempt without consuming its story clue', () => {
  const initial = exploration(15);
  const index = locationIds.slice(0, 15).findIndex((id) =>
    availableClue({ ...session(initial), currentLocationId: id }, 'search'));
  expect(index).toBeGreaterThanOrEqual(0);
  const searchable = exploration(15, session(initial), index);
  const pending = selectAction(searchable, 'search-scene', module);
  const missed = submitRoll(pending.state, [1], module);
  expect(session(missed.state).story?.found).toEqual({});
  expect(session(missed.state).scenes?.[locationIds[index]]?.searched).toBe(true);
  const other = exploration(16, session(missed.state), 15);
  const recovered = selectAction(other, clueAction, module);
  expect(session(recovered.state).story?.found).toEqual({ 'boundary-sketch': locationIds[15] });
});
