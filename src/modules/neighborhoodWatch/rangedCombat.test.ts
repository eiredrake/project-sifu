import { expect, test, vi } from 'vitest';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { carryingCapacity } from './capacity';
import { withCreationPoints, withScarecrowEncounter } from './creationTestFixtures';
import { availableCover } from './cover';
import { cheapKatana, rollBonus } from './melee';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';
import { equippedWeapon } from './weaponEquipment';

/** Reads the test fight's saved module state. */
function state(result: EngineResult): NeighborhoodWatchState {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Reloads a serialized snapshot through the engine. */
function reload(result: EngineResult): EngineResult {
  return restoreSession(JSON.parse(JSON.stringify(result)), module);
}

/** Starts a real Police Officer's Scarecrow fight, optionally at the parking lot. */
function start(cover = false, rounds = 6, projectiles = 0): EngineResult {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const draft = startSession(module);
    const kit = selectAction(withCreationPoints(draft.state, 3), 'creation:kit:police-officer', module);
    const created = submitForm(kit.state, 'create-character', { name: 'Barry' }, module);
    const equipped = selectAction(created.state, 'inventory:weapon:small-pistol', module);
    const session = state(equipped);
    const player = { ...equipped.state, moduleState: { ...session,
      inventory: session.inventory.flatMap((stack) => stack.itemId !== 'pistol-ammunition' ? [stack]
        : rounds ? [{ ...stack, quantity: rounds }] : []),
      character: { ...session.character, fields: { ...session.character.fields,
        skills: [{ id: 'projectiles', rating: projectiles }],
      } },
    } };
    const entered = selectAction(selectAction(player, 'AA', module).state, 'begin', module);
    const discovered = submitRoll(entered.state, [cover ? 92 : 53], module);
    const spawned = selectAction(withScarecrowEncounter(discovered.state), 'melee:start', module);
    return submitRoll(submitRoll(spawned.state, [8], module).state, [1], module);
  } finally {
    random.mockRestore();
  }
}

/** Commits a shot through the same action used by the combat button. */
function shoot(turn: EngineResult): EngineResult {
  return selectAction(turn.state, 'melee:attack', module);
}

test('a pistol miss still uses exactly one round and reload does not charge again', () => {
  const turn = start();
  expect(state(turn).inventory).toContainEqual({ itemId: 'pistol-ammunition', quantity: 6 });
  expect(turn.events).toContainEqual(expect.objectContaining({ actionId: 'melee:attack', label: 'Attack with Small Pistol' }));
  const committed = shoot(turn);
  const announcement = 'Barry fires Small Pistol at Possessed Scarecrow.';
  expect(committed.events.findIndex((event) => event.type === 'textOutput' && event.text === announcement))
    .toBeLessThan(committed.events.findIndex(({ type }) => type === 'rollRequested'));
  const restored = reload(committed);
  const missed = submitRoll(restored.state, [1], module);
  expect(state(missed).inventory).toContainEqual({ itemId: 'pistol-ammunition', quantity: 5 });
  expect(carryingCapacity(state(missed)).used).toBe(carryingCapacity(state(turn)).used);
  expect(state(missed).scenes?.AA?.melee).toMatchObject({ phase: 'attack', acting: 'enemy',
    fighters: { enemy: { health: 15 } } });
  expect(module.gameLog?.(missed.state).filter(({ text }) => text === announcement)).toHaveLength(1);
});

test('pistol attack and damage use Projectiles and exploding dice, then piercing resistance and Toughness', () => {
  const committed = shoot(start(false, 1, 3));
  const emptyWarning = 'Your pistol is empty. Switch weapons!';
  expect(committed.events.filter(({ type }) => type === 'toastRequested')).toEqual([
    { type: 'toastRequested', toast: { kind: 'warning', message: emptyWarning } },
  ]);
  expect(committed.events).toContainEqual(expect.objectContaining({
    type: 'textOutput', text: emptyWarning, emphasis: 'highlight',
  }));
  expect(module.gameLog?.(committed.state).filter(({ text }) => text === emptyWarning)).toHaveLength(1);
  expect(state(committed).inventory.find(({ itemId }) => itemId === 'pistol-ammunition')).toBeUndefined();
  expect(rollBonus(state(committed).scenes!.AA!.melee!)).toBe(4);
  const continued = submitRoll(committed.state, [10], module);
  const hit = submitRoll(reload(continued).state, [2], module);
  expect(state(hit).scenes?.AA?.melee?.phase).toBe('damage');
  const damage = submitRoll(hit.state, [5], module);
  expect(state(damage).scenes?.AA?.melee).toMatchObject({ phase: 'absorb', remaining: 5 });
  const resolved = submitRoll(damage.state, [1], module);
  expect(state(resolved).scenes?.AA?.melee?.fighters.enemy.health).toBe(13);
  expect(module.gameLog?.(resolved.state)).toContainEqual(expect.objectContaining({
    text: 'Possessed Scarecrow takes 2 damage (reduced).',
  }));
});

test('an empty pistol explains the missing compatible ammo and leaves Equip Weapon available', () => {
  const empty = start(false, 0);
  const rejected = shoot(empty);
  expect(rejected.state).toEqual(empty.state);
  expect(rejected.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'warning', message: 'Your pistol clicks empty. Switch weapons!' } });
  expect(rejected.events).toContainEqual(expect.objectContaining({ label: 'Pistol — Out of Ammo' }));
  expect(empty.state.pendingRoll).toBeNull();
  expect(empty.events).toContainEqual(expect.objectContaining({ label: 'Equip Weapon' }));
});

test.each([[1, 5], [10, 4]] as const)(
  'damage %i leaves a resistance-5 barrier at %i after a shot and reload', (damage, expected) => {
    const shot = shoot(start(true));
    const hit = submitRoll(submitRoll(shot.state, [10], module).state, [1], module);
    expect(state(hit).scenes?.AA?.melee).toMatchObject({ phase: 'damage', defense: 'Cover' });
    // A die of 9 plus the pistol's base damage yields 10. A direct zero-bonus fixture yields 1.
    const session = state(hit);
    const scene = session.scenes!.AA!;
    const fight = scene.melee!;
    const prepared = damage === 10 ? hit.state : { ...hit.state, moduleState: {
      ...session, scenes: { AA: { ...scene, melee: { ...fight, fighters: { ...fight.fighters,
        player: { ...fight.fighters.player, weapon: { ...fight.fighters.player.weapon, damage: 0 } },
      } } } },
    } };
    const impact = submitRoll(prepared, [damage === 10 ? 9 : 1], module);
    const restored = reload(impact);
    expect(state(restored).scenes?.AA?.cover?.[0].resistance).toBe(expected);
    if (damage === 10) {
      expect(state(restored).scenes?.AA?.melee).toMatchObject({ phase: 'absorb', remaining: 1 });
      expect(state(submitRoll(restored.state, [1], module)).scenes?.AA?.cover?.[0].resistance).toBe(4);
    } else expect(state(restored).scenes?.AA?.melee?.fighters.enemy.health).toBe(15);
  },
);

test('an incoming pistol attack offers Dodge or reachable cover after the roll, with no Parry or Block', () => {
  const turn = start(true);
  const session = state(turn);
  const scene = session.scenes!.AA!;
  const fight = scene.melee!;
  const committed = shoot({ ...turn, state: { ...turn.state, moduleState: { ...session, scenes: {
    AA: { ...scene, melee: { ...fight, fighters: { ...fight.fighters,
      enemy: { ...fight.fighters.enemy, weapon: equippedWeapon(session), ammunition: 2 },
    } } },
  } } } });
  const incoming = submitRoll(committed.state, [1], module);
  expect(incoming.state.pendingRoll?.owner).toBe('adversary');
  expect(state(incoming).scenes?.AA?.melee?.fighters.enemy.ammunition).toBe(1);
  const pending = state(incoming);
  const shot = pending.scenes!.AA!;
  const rolled = submitRoll({ ...incoming.state, moduleState: { ...pending, scenes: {
    AA: { ...shot, melee: { ...shot.melee!, fighters: { ...shot.melee!.fighters,
      player: { ...shot.melee!.fighters.player, weapon: cheapKatana },
    } } },
  } } }, [8], module);
  expect(rolled.state.pendingRoll).toBeNull();
  expect(rolled.events.flatMap((event) => event.type === 'actionOffered' ? [event.actionId] : []))
    .toEqual(['melee:Dodge', 'melee:Cover']);
  const covered = selectAction(reload(rolled).state, 'melee:Cover', module);
  expect(covered.state.pendingRoll?.owner).toBe('adversary');
  expect(state(covered).scenes?.AA?.melee).toMatchObject({
    phase: 'damage', defense: 'Cover', coverId: 'concrete-barrier',
  });
  const cover = state(covered).scenes!.AA!.cover![0];
  expect(availableCover([{ ...cover, resistance: 0 }], 'player')).toBeUndefined();
  expect(availableCover([{ ...cover, betweenCombatants: false }], 'player')).toBeUndefined();
  expect(availableCover([{ ...cover, reachableBy: ['enemy'] }], 'player')).toBeUndefined();
  expect(availableCover([{ ...cover, tags: [] }], 'player')).toBeUndefined();
});
