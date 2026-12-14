import { withCreationPoints } from './creationTestFixtures';
import { expect, test } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';
import { beginAttack, defineAdversary, fists, hitTarget, macaronico, rollFight, scarecrow, startFight, type Fighter } from './melee';

const barry: Fighter = {
  name: 'Barry', health: 10, strength: 3, dexterity: 3, reaction: 3, toughness: 2,
  skills: { swords: 4 }, weapon: macaronico, roomToEvade: true,
};

test('Barry parries 11, and an attack of 12 meets his Parry TN', () => {
  const attack = beginAttack({ ...startFight(barry, scarecrow), acting: 'enemy' }, 'Parry');
  expect(hitTarget(barry, 'Parry')).toBe(12);
  expect(rollFight(attack, 6).fight.phase).toBe('turn');
  expect(rollFight(attack, 7).fight.phase).toBe('damage');
});

test('resistance and Toughness fully absorb seven slashing damage', () => {
  const damage = { ...startFight(barry, scarecrow), phase: 'damage' as const };
  const hit = rollFight(damage, 2);
  expect(hit.fight.remaining).toBe(3);
  const result = rollFight(hit.fight, 1);
  expect(result.fight.fighters.enemy.health).toBe(15);
  expect(result.lines.join(' ')).toContain('1 + 2 = 3 absorbed from 3 damage');
});

test('immunity ends resolution and Block replaces Toughness', () => {
  const blunt = { ...startFight({ ...barry, weapon: fists }, scarecrow), phase: 'damage' as const };
  const immune = rollFight(blunt, 4);
  expect(immune.fight.phase).toBe('defend');
  expect(immune.lines.join(' ')).toContain('immune to blunt');
  const block = { ...startFight(barry, scarecrow), phase: 'absorb' as const, acting: 'enemy' as const,
    defense: 'Block' as const, remaining: 9 };
  const result = rollFight(block, 1);
  expect(result.fight.fighters.player.health).toBe(9);
  expect(result.lines.join(' ')).toContain('Barry Block: 1 + 7 = 8');
});

test('initiative explodes, breaks a total tie by Reaction, and rerolls an exact tie', () => {
  const fight = startFight(barry, scarecrow);
  const first = rollFight(fight, 10);
  expect(first.continuation).toBe(true);
  expect(rollFight(first.fight, 3).fight.initiative.player).toBe(16);
  const equalTotal = rollFight(rollFight(fight, 3).fight, 4);
  expect(equalTotal.fight.order).toEqual(['player', 'enemy']);
  const tied = startFight(barry, { ...scarecrow, reaction: 3 });
  expect(rollFight(rollFight(tied, 3).fight, 3).fight.initiative).toEqual({});
});

test.each(['player', 'enemy'] as const)('only round one skips the surprised %s', (surprised) => {
  for (const playerWins of [true, false]) {
    const first = playerWins ? 'player' : 'enemy';
    const second = playerWins ? 'enemy' : 'player';
    const initial = startFight(barry, scarecrow, surprised);
    const opening = rollFight(rollFight(initial, playerWins ? 8 : 1).fight, playerWins ? 1 : 8);
    expect(opening.fight.order).toEqual([first, second]);
    expect(opening.fight.acting).not.toBe(surprised);
    expect(opening.fight.round).toBe(1);
    const miss = (fight: typeof opening.fight) => rollFight(beginAttack(fight, 'Parry'), 1);
    const roundTwo = miss(opening.fight).fight;
    expect(roundTwo).toMatchObject({ round: 2, acting: first });
    expect(miss(roundTwo).fight).toMatchObject({ round: 2, acting: second });
  }
});

test('piercing resistance subtracts four and fire vulnerability skips Toughness', () => {
  expect(scarecrow).toMatchObject({ health: 15, skills: { blades: 2 },
    weapon: { skill: 'blades', damage: 1 } });
  const piercing = { ...barry, weapon: { ...macaronico, type: 'piercing' as const } };
  const hit = rollFight({ ...startFight(piercing, scarecrow), phase: 'damage' }, 2);
  expect(hit.fight.remaining).toBe(3);
  const fire = { ...barry, weapon: { ...macaronico, type: 'fire' as const } };
  const burned = rollFight({ ...startFight(fire, scarecrow), phase: 'damage' }, 2);
  expect(burned.fight.fighters.enemy.health).toBe(8);
  expect(burned.fight.phase).not.toBe('absorb');
});

test('adversary definitions reject conflicting traits and overly long descriptions', () => {
  expect(() => defineAdversary({ ...scarecrow, vulnerability: ['slashing'] })).toThrow();
  expect(() => defineAdversary({ ...scarecrow, vulnerability: ['blunt'] })).toThrow();
  expect(() => defineAdversary({ ...scarecrow, description: 'x'.repeat(256) })).toThrow();
});

test('Spawn and session restore preserve Health and pending dice in a legacy fight', () => {
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const discovered = submitRoll(entered.state, [4], module);
  const spawned = selectAction(discovered.state, 'melee:spawn:AA:0:opponent', module);
  const pending = submitRoll(spawned.state, [10], module);
  const state = pending.state.moduleState as NeighborhoodWatchState;
  const scene = state.scenes?.AA;
  const fight = scene?.melee;
  expect(fight?.fighters.enemy.health).toBe(15);
  if (!fight) throw new Error('Expected a pending melee fight.');
  const legacy = { ...pending, state: { ...pending.state, moduleState: {
    ...state, scenes: { ...state.scenes, AA: { ...scene, melee: {
      ...fight, fighters: { ...fight.fighters, enemy: {
        ...fight.fighters.enemy, health: 6, resistances: undefined,
        skills: { blades: 2, 'resistance:slashing': 4 },
      } },
    } } },
  } } };
  const restored = restoreSession(JSON.parse(JSON.stringify(legacy)), module);
  expect(restored.state.pendingRoll).toEqual(pending.state.pendingRoll);
  const resumed = submitRoll(restored.state, [3], module);
  const resumedFight = (resumed.state.moduleState as NeighborhoodWatchState).scenes?.AA?.melee;
  expect(resumedFight?.fighters.enemy).toMatchObject({
    health: 6, resistances: { slashing: 4 }, skills: { blades: 2 },
  });
  expect(resumedFight?.fighters.enemy.skills).not.toHaveProperty('resistance:slashing');
  expect(resumedFight?.initiative.player).toBe(14);
});

test('the Scarecrow owns its initiative and every exploding continuation', () => {
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const discovered = submitRoll(entered.state, [4], module);
  const spawned = selectAction(discovered.state, 'melee:spawn:AA:0:opponent', module);
  expect(spawned.state.pendingRoll?.owner).toBeUndefined();
  const enemy = submitRoll(spawned.state, [3], module);
  expect(enemy.state.pendingRoll?.owner).toBe('adversary');
  const exploding = submitRoll(enemy.state, [10], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(exploding)), module);
  expect(restored.state.pendingRoll?.owner).toBe('adversary');
  const resolved = submitRoll(restored.state, [3], module);
  expect((resolved.state.moduleState as NeighborhoodWatchState).scenes?.AA?.melee?.initiative.enemy).toBe(15);
});
