import { expect, test } from 'vitest';
import { performAction, restoreSession, selectAction } from '../../engine/session';
import { generateScene } from './sceneTables';
import { neighborhoodWatchModule as module } from './module';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { addTrauma, activeTraumas } from './traumas';
import { rollBonus, startFight, sceneAdversary } from './melee';
import { phobiaAgainst } from './phobias';

/** Sets up an abandoned interior for field treatment and sleeping checks. */
function interior(itemId: string) {
  const base = createInitialState('Barry');
  return { currentRoomId: 'AA-i', pendingRoll: null, moduleState: {
    ...base, isCharacterCreated: true, currentLocationId: 'AA-i',
    discoveredLocations: { AA: 'House', 'AA-i': 'House' },
    inventory: [{ itemId, quantity: 1 }],
    scenes: { 'AA-i': generateScene('AA-i', 'House', () => 0) },
    world: { missions: {}, locations: { 'AA-i': { type: 'House', name: 'Shelter', condition: 'abandoned' } } },
    character: { ...base.character, fields: { ...base.character.fields, health: 5 } },
  } satisfies NeighborhoodWatchState };
}

test.each(['bedroll', 'sleeping-bag'])('%s enables Rest in an abandoned interior with the same time and healing', (item) => {
  const state = interior(item);
  const opened = restoreSession({ state, events: [] }, module);
  expect(opened.events).toContainEqual(expect.objectContaining({ actionId: 'world:rest' }));
  const slept = selectAction(opened.state, 'world:rest', module);
  expect(slept.state.moduleState).toMatchObject({ survival: { elapsed: 4 },
    character: { fields: { health: 7 } }, inventory: [{ itemId: item, quantity: 1 }],
  });
});

test('field healing spends a kit use and treating a trauma consumes the remaining kit', () => {
  const state = interior('first-aid-kit');
  const injured = { ...state, moduleState: addTrauma(state.moduleState, 'slash', 'test') };
  const action = module.gameViews?.character(injured)?.inventoryRows?.[0]?.commands.find(({ kind }) => kind === 'Use');
  expect(action).toBeDefined();
  const patched = selectAction(injured, action!.id, module);
  expect(patched.state.moduleState).toMatchObject({ inventory: [{ itemId: 'first-aid-kit', firstAidUses: 4 }],
    character: { fields: { health: 6 } },
  });
  const loaded = restoreSession(JSON.parse(JSON.stringify(patched)), module);
  const trauma = activeTraumas((loaded.state.moduleState as NeighborhoodWatchState).character.fields)[0];
  const treated = selectAction(loaded.state, 'world:treat-trauma:' + trauma.id, module);
  expect(treated.state.moduleState).toMatchObject({ inventory: [], character: { fields: { health: 6, traumas: [] } } });
});

test.each(['rope', 'climbing-gear'])('%s can restrain a surrendered mugger only once', (item) => {
  const state = interior(item);
  const scene = state.moduleState.scenes['AA-i'];
  const surrendered = { ...state, moduleState: { ...state.moduleState,
    scenes: { 'AA-i': { ...scene, surrendered: true,
      encounter: { id: 'mugger', statBlockId: 'mugger', kind: 'npc' as const } } },
  } };
  const target = 'encounter:AA-i:mugger:0';
  const caught = performAction(surrendered, target, 'restrain', module);
  expect(caught.state.moduleState).toMatchObject({ inventory: [], scenes: { 'AA-i': { interaction: 'custody' } } });
  expect(caught.events).toContainEqual(expect.objectContaining({ type: 'achievementUnlocked' }));
  expect(() => performAction(caught.state, target, 'restrain', module)).toThrow();
});

test('Gorilla has the authored profile, and phobias match only the chosen tag', () => {
  const gorilla = sceneAdversary({ id: 'gorilla', statBlockId: 'gorilla' });
  expect(gorilla).toMatchObject({ health: 8, strength: 5, xp: 2, skills: { unarmed: 4, chase: 7 } });
  const state = createInitialState('Barry');
  const scared = { ...state, character: { ...state.character, fields: { ...state.character.fields,
    banes: ['minor-phobia-animal', 'major-phobia-predator'],
  } } };
  expect(phobiaAgainst(scared, gorilla)).toBe('Major');
  expect(phobiaAgainst(scared, { tags: ['neighborhood-watch:animal'] })).toBe('Minor');
  expect(phobiaAgainst(scared, { tags: ['neighborhood-watch:humanoid'] })).toBeUndefined();
});

test('Major Phobia starts the normal flee check and applies −2 to attacks if exits are blocked', () => {
  const base = createInitialState('Barry');
  const scene = generateScene('AA', 'Road', () => 0);
  const enemy = sceneAdversary({ id: 'gorilla', statBlockId: 'gorilla' })!;
  const fight = { ...startFight(enemy, enemy), phase: 'turn' as const, acting: 'player' as const };
  const ready = { currentRoomId: 'AA', pendingRoll: null, moduleState: {
    ...base, isCharacterCreated: true,
    scenes: { AA: { ...scene, melee: fight } }, discoveredLocations: { AA: 'Road' },
    character: { ...base.character, fields: { ...base.character.fields, banes: ['major-phobia-animal'] } },
  } satisfies NeighborhoodWatchState };
  const fleeing = selectAction(ready, 'melee:attack', module);
  expect(fleeing.state.pendingRoll?.actionId).toBe('melee:flee:roll');
  const obstruction = { cleared: false, reason: 'Blocked by debris', kind: 'roadblock' as const };
  const blocked = { ...ready, moduleState: { ...ready.moduleState, exits: {
    'AA:AB': obstruction, 'AA:BA': obstruction,
  } } };
  const attack = selectAction(blocked, 'melee:attack', module);
  const pending = (attack.state.moduleState as NeighborhoodWatchState).scenes?.AA?.melee;
  expect(pending?.phase).toBe('attack');
  expect(rollBonus(pending!)).toBe(5);
});

test('a safehouse offers one Rest action even when the player carries a sleeping bag', () => {
  const state = interior('sleeping-bag');
  const { moduleState } = state;
  const place = moduleState.world.locations['AA-i']!;
  const opened = restoreSession({ events: [], state: { ...state, moduleState: { ...moduleState,
    world: { ...moduleState.world, locations: { 'AA-i': { ...place, safehouse: 'open' } } },
  } } }, module);
  expect(opened.events.filter((event) => event.type === 'actionOffered' &&
    ['Rest', 'Sleep'].includes(event.label))).toEqual([expect.objectContaining({
    actionId: 'world:rest', label: 'Rest',
  })]);
});
