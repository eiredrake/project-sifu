import { afterEach, expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { mugger, scarecrow, startFight } from './melee';
import { neighborhoodWatchModule as module } from './module';
import { canUsePower } from './poolOutcomes';
import { generateScene } from './sceneTables';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Creates a finalized character and enters the first square. */
function revealStart() {
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Barry' }, module);
  return selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
}

/** Reads module state from a gameplay snapshot. */
function stateOf(result: EngineResult): NeighborhoodWatchState {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Saves and restores a gameplay transition through the same lifecycle used by the app. */
function reload(result: EngineResult): EngineResult {
  const snapshot = JSON.parse(JSON.stringify(result)) as EngineResult;
  module.gameViews?.validate(snapshot.state);
  return restoreSession(snapshot, module);
}

/** Starts at the absorbing roll of an incoming hit against a character with 1 Health. */
function lethalHit(enemy: typeof mugger | typeof scarecrow, hasHospital = false): EngineResult {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const started = submitRoll(revealStart().state, [53], module);
  const state = stateOf(started);
  const fight = startFight({ ...mugger, name: 'Barry', health: 1, toughness: 1 }, enemy);
  return { ...started, state: { ...started.state,
    pendingRoll: { actionId: 'melee:roll', diceExpression: '1d10' },
    moduleState: { ...state, character: { ...state.character, fields: {
      ...state.character.fields, health: 1, healthMax: 11,
    } }, discoveredLocations: { AA: 'Store', ...(hasHospital ? { CA: 'Hospital' } : {}) },
    scenes: { AA: { ...state.scenes?.AA, encounter: { id: enemy.id, statBlockId: enemy.id, kind: enemy.kind },
      melee: { ...fight, phase: 'absorb', acting: 'enemy', remaining: 6 } },
      ...(hasHospital ? { CA: generateScene('CA', 'Hospital', () => 0) } : {}) } },
  } };
}

test('an evil adversary kills and respawn restores the kit and purchased pools once', () => {
  const dead = submitRoll(lethalHit(scarecrow, true).state, [1], module);
  expect(module.gameOver?.(dead.state)).toMatchObject({ message: expect.stringContaining('Scarecrow kills') });
  expect(reload(dead).state).toEqual(dead.state);
  const state = stateOf(dead);
  const depleted = { ...dead.state, moduleState: { ...state, inventory: [{ itemId: 'ax', quantity: 1 }],
    equippedWeaponId: 'ax', character: { ...state.character, fields: { ...state.character.fields,
      power: 0, sanity: 1, sanityMax: 9, purchasedSanityMax: 11, banes: ['Uncouth'],
      insanityBanes: ['Phobia: Shadows'],
    } },
  } };
  const revived = selectAction(depleted, 'recovery:respawn', module);
  expect(revived.state.currentRoomId).toBe('CA');
  expect(stateOf(revived)).toMatchObject({ discoveredLocations: { AA: 'Store', CA: 'Hospital' },
    character: { fields: { health: 11, power: 10, sanity: 11, sanityMax: 11,
      banes: ['Uncouth'], insanityBanes: [] } } });
  expect(stateOf(revived).equippedWeaponId).toBeUndefined();
  expect(stateOf(revived).inventory.filter(({ itemId }) => itemId === 'food'))
    .toEqual([{ itemId: 'food', quantity: 3 }]);
  expect(stateOf(revived).inventory.some(({ itemId }) => itemId === 'ax')).toBe(false);
  expect(reload(revived).state).toEqual(revived.state);
});

test.each([[0.49, 'BA'], [0.49, 'CA'], [0.5, 'AA']] as const)(
  'humanoid recovery roll with RNG %s resolves at %s', (random, room) => {
    const hit = lethalHit(mugger, room === 'CA');
    vi.mocked(Math.random).mockReturnValue(random);
    const result = submitRoll(reload(hit).state, [1], module);
    expect(result.state.currentRoomId).toBe(room);
    if (room === 'AA') {
      expect(module.gameOver?.(result.state)?.message).toContain('die');
    } else {
      expect(stateOf(result)).toMatchObject({ discoveredLocations: { AA: 'Store', [room]: 'Hospital' },
        character: { fields: { health: 6 } } });
      expect(result.state.pendingRoll).toBeNull();
    }
    expect(reload(result).state).toEqual(result.state);
  },
);

test('repeated Wrong Shadow breakdowns save earned Banes and stop play at zero Max Sanity', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0).mockReturnValueOnce(0.15).mockReturnValueOnce(0.75);
  let current = submitRoll(revealStart().state, [21], module);
  for (const max of [8, 6, 4, 2, 0]) {
    const state = stateOf(current);
    const scene = state.scenes?.AA;
    if (!scene) throw new Error('Missing Alley.');
    const next = { ...current.state, pendingRoll: { actionId: 'alley:sanity', diceExpression: '1d10' },
      moduleState: { ...state, character: { ...state.character, fields: { ...state.character.fields, sanity: 1 } },
        scenes: { AA: { ...scene, alleyEvent: { id: 'wrong-shadow', resolved: false, choice: 'sanity' } } } },
    };
    current = submitRoll(next, [1], module);
    expect(stateOf(current).character.fields).toMatchObject({
      sanityMax: max, sanity: max, purchasedSanityMax: 10, insanityBanes: ['Minor Phobia (spectral)'],
    });
    expect(reload(current).state).toEqual(current.state);
  }
  expect(module.gameOver?.(current.state)?.message).toContain('Max Sanity reached 0');
  expect(selectAction(current.state, 'travel:BA', module).state).toEqual(current.state);
});

test('zero Power leaves ordinary travel available', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const started = submitRoll(revealStart().state, [53], module);
  const current = stateOf(started);
  const depleted = { ...started.state, moduleState: { ...current, character: { ...current.character,
    fields: { ...current.character.fields, power: 0 },
  } } };
  expect(canUsePower(current, 1)).toBe(true);
  expect(canUsePower(depleted.moduleState, 1)).toBe(false);
  expect(selectAction(depleted, 'travel:BA', module).state.currentRoomId).toBe('BA');
});
