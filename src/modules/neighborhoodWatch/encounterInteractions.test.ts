import { afterEach, expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { performAction, restoreSession, selectAction } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { encounterAdversary, mugger, startFight } from './melee';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import { createInitialState, type NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Produces a real Road encounter with quiet locations immediately east and south. */
function roadEncounter(face: number): EngineResult {
  const rolls = [0.35, face];
  const road = generateScene('AA', 'Road', () => rolls.shift() ?? 0);
  const quiet = (id: 'BA' | 'AB') => generateScene(id, 'House', () => 0);
  const session: NeighborhoodWatchState = { ...createInitialState('Tester'), isCharacterCreated: true,
    discoveredLocations: { AA: 'Road', BA: 'House', AB: 'House' },
    exits: { 'AA:BA': null, 'AA:AB': null },
    scenes: { AA: road, BA: quiet('BA'), AB: quiet('AB') } };
  return restoreSession({ state: { currentRoomId: 'AA', pendingRoll: null, moduleState: session },
    events: [] }, module);
}

/** Reads the persisted module state from a transition. */
function saved(result: EngineResult): NeighborhoodWatchState {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Opens a JSON round trip through the actual session restore path. */
function reload(result: EngineResult): EngineResult {
  const snapshot = JSON.parse(JSON.stringify(result));
  module.gameViews?.validate(snapshot.state);
  return restoreSession(snapshot, module);
}

/** Finds this encounter's stable target ID from its current prompt. */
function target(result: EngineResult): string {
  const item = module.scenePrompt?.(result.state)?.actionableItem;
  if (!item) throw new Error('Expected an encounter prompt.');
  return item.id;
}

test('Help and Rescue save an escort, complete on arrival, and log each outcome once', () => {
  const initial = roadEncounter(0.24);
  const id = target(initial);
  expect(module.scenePrompt?.(initial.state)?.actionableItem?.actions).toEqual(['help', 'leave']);
  expect(() => performAction(initial.state, id, 'rescue', module)).toThrow();
  const helped = reload(performAction(initial.state, id, 'help', module));
  expect(module.scenePrompt?.(helped.state)?.actionableItem?.actions).toEqual(['rescue', 'leave']);
  expect(() => performAction(helped.state, id, 'help', module)).toThrow();
  const escort = reload(performAction(helped.state, id, 'rescue', module));
  expect(saved(escort).escort).toMatchObject({ origin: 'AA', destination: 'BA' });
  expect(escort.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('Escort the lost child to safety at B:A.'),
  }));
  const arrived = reload(selectAction(escort.state, 'travel:BA', module));
  expect(saved(arrived).escort).toBeUndefined();
  expect(saved(arrived).scenes?.AA?.interaction).toBe('rescued');
  expect(module.gameLog?.(arrived.state)?.filter(({ text }) => text === 'You escort the lost child to safety.'))
    .toEqual([{ text: 'You escort the lost child to safety.', location: 'BA' }]);
  const revisited = selectAction(arrived.state, 'travel:AA', module);
  expect(module.scenePrompt?.(revisited.state)).toBeUndefined();
  expect(() => performAction(revisited.state, id, 'rescue', module)).toThrow();
});

test('Leave restores travel and rejects stale combat actions against the child', () => {
  const initial = roadEncounter(0.24);
  const id = target(initial);
  const left = performAction(initial.state, id, 'leave', module);
  expect(left.events.some((event) => event.type === 'actionOffered' && event.actionId === 'travel:BA')).toBe(true);
  expect(selectAction(left.state, 'melee:start', module).state).toEqual(left.state);
  expect(selectAction(left.state, 'melee:spawn:AA:0:opponent', module).state).toEqual(left.state);
  expect(() => performAction(left.state, id, 'attack', module)).toThrow();
  expect(selectAction(left.state, 'travel:BA', module).state.currentRoomId).toBe('BA');
});

test('resuming a legacy child fight clears the pending dice and restores Help', () => {
  const initial = roadEncounter(0.24);
  const session = saved(initial);
  const scene = session.scenes?.AA;
  if (!scene) throw new Error('Expected the child scene.');
  const melee = startFight(mugger, encounterAdversary('lost-child')!);
  const resumed = reload({ state: { ...initial.state,
    pendingRoll: { actionId: 'melee:roll', diceExpression: '1d10' },
    moduleState: { ...session, scenes: { ...session.scenes, AA: { ...scene, melee } } },
  }, events: [] });
  expect(resumed.state.pendingRoll).toBeNull();
  expect(saved(resumed).scenes?.AA?.melee).toBeUndefined();
  expect(module.scenePrompt?.(resumed.state)?.actionableItem?.actions).toEqual(['help', 'leave']);
});

test('Arrest requires surrender or defeat and custody survives a reload and revisit', () => {
  const active = roadEncounter(0.39);
  const session = saved(active);
  const scene = session.scenes?.AA;
  if (!scene) throw new Error('Expected the mugger scene.');
  expect(module.scenePrompt?.(active.state)?.actionableItem).toBeUndefined();
  expect(() => performAction(active.state, 'encounter:AA:mugger:0', 'arrest', module)).toThrow();
  const fight = startFight(mugger, mugger);
  const subdued = { ...fight, phase: 'finished' as const,
    fighters: { ...fight.fighters, enemy: { ...fight.fighters.enemy, health: 0 } } };
  for (const status of [{ surrendered: true }, { melee: subdued }]) {
    const eligible = reload({ state: { ...active.state,
      moduleState: { ...session, scenes: { ...session.scenes, AA: { ...scene, ...status } } },
    }, events: [] });
    const id = target(eligible);
    expect(module.scenePrompt?.(eligible.state)?.actionableItem?.actions).toContain('arrest');
    const arrested = reload(performAction(eligible.state, id, 'arrest', module));
    expect(saved(arrested).scenes?.AA?.interaction).toBe('custody');
    expect(arrested.state.pendingRoll).toBeNull();
    const away = selectAction(arrested.state, 'travel:BA', module);
    const returned = reload(selectAction(away.state, 'travel:AA', module));
    expect(saved(returned).scenes?.AA?.interaction).toBe('custody');
    expect(module.scenePrompt?.(returned.state)).toBeUndefined();
    expect(() => performAction(returned.state, id, 'arrest', module)).toThrow();
    expect(module.gameLog?.(returned.state)?.filter(({ text }) => text === 'You take the mugger into custody.'))
      .toHaveLength(1);
  }
});

test('a destination needing discovery retains the escort until it is safe', () => {
  const initial = roadEncounter(0.24);
  const session = saved(initial);
  const isolated: EngineResult = { ...initial, state: { ...initial.state, moduleState: {
    ...session, scenes: { AA: session.scenes?.AA }, discoveredLocations: { AA: 'Road' },
  } } };
  const id = target(isolated);
  const helped = performAction(isolated.state, id, 'help', module);
  const escorted = performAction(helped.state, id, 'rescue', module);
  const arrived = reload(selectAction(escorted.state, 'travel:BA', module));
  expect(saved(arrived).escort?.destination).toBe('BA');
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const revealed = submitRoll(arrived.state, [33], module);
  expect(saved(revealed).escort).toBeUndefined();
  expect(saved(revealed).scenes?.AA?.interaction).toBe('rescued');
});

test('an obstruction preserves the escort and ending it leaves exploration available', () => {
  const initial = roadEncounter(0.24);
  const id = target(initial);
  const helped = performAction(initial.state, id, 'help', module);
  const escorted = performAction(helped.state, id, 'rescue', module);
  const session = saved(escorted);
  const blocked = reload({ ...escorted, state: { ...escorted.state, moduleState: {
    ...session, exits: { ...session.exits, 'AA:BA': {
      kind: 'roadblock', reason: 'Rubble', cleared: false,
    } },
  } } });
  const stopped = selectAction(blocked.state, 'travel:BA', module);
  expect(stopped.state.currentRoomId).toBe('AA');
  expect(saved(stopped).escort?.destination).toBe('BA');
  expect(stopped.events).toContainEqual(expect.objectContaining({
    target: 'locationDescription', text: expect.stringContaining('The direct exit is blocked.'),
  }));
  const escort = saved(stopped).escort!;
  const abandoned = reload(performAction(stopped.state, escort.itemId, 'leave', module));
  expect(saved(abandoned).escort).toBeUndefined();
  expect(saved(abandoned).scenes?.AA?.interaction).toBe('left');
  expect(selectAction(abandoned.state, 'travel:AB', module).state.currentRoomId).toBe('AB');
});
