import { afterEach, expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints, withScarecrowEncounter } from './creationTestFixtures';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Enters AA and discovers a quiet store. */
function start(): EngineResult {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const draft = startSession(module);
  const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  const picked = selectAction(created.state, 'AA', module);
  return submitRoll(selectAction(picked.state, 'begin', module).state, [53], module);
}

/** Opens a fight and rolls initiative to reach the player turn. */
function fight(snapshot: EngineResult): EngineResult {
  const spawned = selectAction(snapshot.state, 'melee:spawn:' + snapshot.state.currentRoomId + ':0:opponent', module);
  const player = submitRoll(spawned.state, [8], module);
  return submitRoll(player.state, [1], module);
}

/** Reads saved Neighborhood Watch state. */
function stateOf(snapshot: EngineResult): NeighborhoodWatchState {
  return snapshot.state.moduleState as NeighborhoodWatchState;
}

/** Finds the module's actual Flee action and its popup choices. */
function menu(snapshot: EngineResult) {
  expect(snapshot.events).toContainEqual(expect.objectContaining({ type: 'actionOffered', actionId: 'melee:attack' }));
  expect(snapshot.events.some((event) => event.type === 'actionOffered' && event.actionId.startsWith('travel:'))).toBe(false);
  return snapshot.events.find((event) => event.type === 'actionOffered' && event.actionId === 'melee:flee');
}

test.each([[0, 'BA'], [0.99, 'AB']] as const)('AA chooses an open exit with RNG %s', (random, room) => {
  const inFight = fight(start());
  expect(menu(inFight)).toMatchObject({ description: 'Open exits: East, South.',
    choices: [{ actionId: 'melee:flee:BA', label: 'East' }, { actionId: 'melee:flee:AB', label: 'South' },
      { actionId: 'melee:flee:random', label: 'Random Direction' }] });
  expect(stateOf(inFight).blocksTraveled).toBe(0);
  vi.mocked(Math.random).mockReturnValue(random);
  const attempt = selectAction(inFight.state, 'melee:flee:random', module);
  expect(attempt.state.currentRoomId).toBe('AA');
  const fled = submitRoll(attempt.state, [9], module);
  expect(fled.state.currentRoomId).toBe(room);
  expect(stateOf(fled)).toMatchObject({ blocksTraveled: 1, previousLocationId: 'AA',
    scenes: { AA: { melee: { phase: 'finished' }, log: expect.arrayContaining([expect.stringContaining('You flee')]) } } });
});

test('a reload preserves the arrival exit, and fleeing revisits it with ordinary travel restored', () => {
  const arrived = selectAction(start().state, 'travel:BA', module);
  const atTurn = fight(submitRoll(arrived.state, [53], module));
  const resumed = restoreSession(JSON.parse(JSON.stringify(atTurn)), module);
  expect(menu(resumed)).toMatchObject({ choices: [{ actionId: 'melee:flee:return', label: 'West' }] });
  const fled = submitRoll(selectAction(resumed.state, 'melee:flee:return', module).state, [9], module);
  expect(fled.state.currentRoomId).toBe('AA');
  expect(stateOf(fled).blocksTraveled).toBe(2);
  expect(fled.events).toContainEqual(expect.objectContaining({ type: 'actionOffered', actionId: 'travel:BA' }));
});

test('blocked routes are excluded and no open exit leaves combat active', () => {
  const begun = start();
  const state = stateOf(begun);
  const obstacle = { kind: 'roadblock', reason: 'Debris', cleared: false } as const;
  const oneOpen = { ...begun, state: { ...begun.state, moduleState: {
    ...state, exits: { ...state.exits, 'AA:BA': obstacle },
  } } };
  const southOnly = fight(oneOpen);
  expect(menu(southOnly)).toMatchObject({ description: 'Open exits: South.',
    choices: [{ actionId: 'melee:flee:AB', label: 'South' },
      { actionId: 'melee:flee:random', label: 'Random Direction' }] });
  expect(() => selectAction(southOnly.state, 'melee:flee:BA', module)).toThrow('no longer available');
  const attempt = selectAction(southOnly.state, 'melee:flee:AB', module);
  expect(attempt.state.pendingRoll?.actionId).toBe('melee:flee:roll');
  expect(attempt.state.currentRoomId).toBe('AA');
  expect(submitRoll(attempt.state, [9], module).state.currentRoomId).toBe('AB');
  const sealed = { ...oneOpen, state: { ...oneOpen.state, moduleState: {
    ...stateOf(oneOpen), exits: { 'AA:BA': obstacle, 'AA:AB': obstacle },
  } } };
  const stillFighting = fight(sealed);
  expect(menu(stillFighting)).toMatchObject({ description: expect.stringContaining('Escape is blocked'), choices: [] });
  expect(() => selectAction(stillFighting.state, 'melee:flee:random', module)).toThrow('no longer available');
  expect(stateOf(stillFighting).scenes?.AA?.melee?.phase).toBe('turn');
});

test('failure spends the player turn and leaves the character in the square', () => {
  const turn = fight(start());
  const attempt = selectAction(turn.state, 'melee:flee:random', module);
  const failed = submitRoll(attempt.state, [1], module);
  expect(failed.state.currentRoomId).toBe('AA');
  expect(stateOf(failed)).toMatchObject({
    blocksTraveled: 0, scenes: { AA: { melee: { phase: 'attack', acting: 'enemy' },
      log: expect.arrayContaining(['You fail to escape and lose your turn.']) } },
  });
});

test('Avoid and Dodge stack, and returning after a saved exploding roll reaches the wounded opponent', () => {
  const started = start();
  const engaged = selectAction(withScarecrowEncounter(started.state), 'melee:start', module);
  const initiative = submitRoll(engaged.state, [8], module);
  const turn = submitRoll(initiative.state, [1], module);
  const state = stateOf(turn);
  const scene = state.scenes?.AA;
  const combat = scene?.melee;
  if (!combat) throw new Error('Expected an active fight.');
  const injury = { ...combat.fighters.enemy, health: 6, conditions: ['Wounded'] };
  const wounded = { ...turn.state, moduleState: { ...state,
    character: { ...state.character, fields: { ...state.character.fields, skills: [{ id: 'dodge', rating: 2 }] } },
    scenes: { AA: { ...scene, melee: { ...combat, fighters: { ...combat.fighters, enemy: injury } } } },
  } };
  const attempt = selectAction(wounded, 'melee:flee:random', module);
  expect(attempt.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', label: 'Flee (TN 8)',
  }));
  expect(submitRoll(attempt.state, [5], module).state.currentRoomId).toBe('BA');
  const exploding = submitRoll(attempt.state, [10], module);
  const resumed = restoreSession(JSON.parse(JSON.stringify(exploding)), module);
  module.gameViews?.validate(resumed.state);
  expect(stateOf(resumed).scenes?.AA?.fleeAttempt).toEqual({ target: 'BA', tn: 8, dice: [10] });
  const escaped = submitRoll(resumed.state, [1], module);
  expect(stateOf(escaped).blocksTraveled).toBe(1);
  const discovered = submitRoll(escaped.state, [53], module);
  const returned = selectAction(discovered.state, 'travel:AA', module);
  expect(returned.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'melee:start', label: 'Attack Possessed Scarecrow',
  }));
  const restarted = selectAction(returned.state, 'melee:start', module);
  expect(stateOf(restarted).scenes?.AA?.encounter).toEqual(stateOf(turn).scenes?.AA?.encounter);
  expect(stateOf(restarted).scenes?.AA?.melee).toMatchObject({
    phase: 'initiative', fighters: { enemy: { health: 6, conditions: ['Wounded'] } },
  });
});

test('Dexterity and Chase set TN 11, which remains fixed after committing the escape', () => {
  const turn = fight(start());
  const state = stateOf(turn);
  const scene = state.scenes?.AA;
  const combat = scene?.melee;
  if (!combat) throw new Error('Expected an active fight.');
  const enemy = { ...combat.fighters.enemy, dexterity: 4, skills: { chase: 2 } };
  const setup = { ...turn.state, moduleState: { ...state,
    character: { ...state.character, fields: { ...state.character.fields,
      skills: [{ id: 'dodge', rating: 2 }] } },
    scenes: { AA: { ...scene, melee: { ...combat, fighters: { ...combat.fighters, enemy } } } },
  } };
  const attempt = selectAction(setup, 'melee:flee:random', module);
  expect(attempt.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', label: 'Flee (TN 11)',
  }));
  const restored = restoreSession(JSON.parse(JSON.stringify(attempt)), module);
  expect(stateOf(restored).scenes?.AA?.fleeAttempt).toEqual({ target: 'BA', tn: 11, dice: [] });
  const failed = submitRoll(restored.state, [7], module);
  expect(stateOf(failed).scenes?.AA?.melee).toMatchObject({ phase: 'attack', acting: 'enemy' });
  expect(submitRoll(restored.state, [8], module).state.currentRoomId).toBe('BA');
});
