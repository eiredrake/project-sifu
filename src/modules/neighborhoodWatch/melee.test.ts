import { incomingAttackOutcome } from './melee';
import { withCreationPoints, withScarecrowEncounter } from './creationTestFixtures';
import { expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';
import { beginAttack, defineAdversary, encounterAdversary, fists, hitTarget, cheapKatana, rollFight, scarecrow, startFight, type Fighter } from './melee';

const barry: Fighter = {
  name: 'Barry', health: 10, strength: 3, dexterity: 3, reaction: 3, toughness: 2,
  skills: { swords: 4 }, weapon: cheapKatana, roomToEvade: true,
};

test('Barry parries 11, and an attack of 12 meets his Parry TN', () => {
  const attack = beginAttack({ ...startFight(barry, scarecrow), acting: 'enemy' }, 'Parry');
  expect(hitTarget(barry, 'Parry')).toBe(12);
  expect(rollFight(attack, 6).fight.phase).toBe('turn');
  expect(rollFight(attack, 7).fight).toMatchObject({ phase: 'absorb', remaining: 6 });
});

test('resistance and Toughness fully absorb seven slashing damage', () => {
  const damage = { ...startFight(barry, scarecrow), phase: 'damage' as const };
  const hit = rollFight(damage, 2);
  expect(hit.fight.remaining).toBe(3);
  const result = rollFight(hit.fight, 1);
  expect(result.fight.fighters.enemy.health).toBe(15);
  expect(result.lines).toContain('Possessed Scarecrow took no damage.');
});

test('blunt damage can hurt the Scarecrow, while immunity still protects other enemies', () => {
  const blunt = { ...startFight({ ...barry, weapon: fists }, scarecrow), phase: 'damage' as const };
  const hit = rollFight(blunt, 4);
  expect(hit.fight.phase).toBe('absorb');
  expect(rollFight(hit.fight, 1).fight.fighters.enemy.health).toBe(11);
  const immune = rollFight({ ...blunt, fighters: { ...blunt.fighters,
    enemy: { ...scarecrow, name: 'Other enemy', immunity: ['blunt'] },
  } }, 4);
  expect(immune.fight.phase).toBe('attack');
  expect(immune.lines.join(' ')).toContain('immune to blunt');
});

test('a hit against Block rolls Block absorption in place of Toughness', () => {
  const attack = beginAttack({ ...startFight(barry, scarecrow), acting: 'enemy' }, 'Block');
  expect(hitTarget(barry, 'Block')).toBe(8);
  const landed = rollFight(attack, 3);
  expect(landed.fight).toMatchObject({ phase: 'absorb', remaining: 6, defense: 'Block' });
  expect(landed.lines).toContain('Possessed Scarecrow deals 6 slashing damage before mitigation.');
  const result = rollFight(landed.fight, 1);
  expect(result.fight.fighters.player.health).toBe(10);
  expect(result.lines).toContain('You took no damage.');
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
    const initial = startFight({ ...barry, dexterity: 1, modifier: -2, skills: {} },
      { ...scarecrow, modifier: -2 }, surprised);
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
  const piercing = { ...barry, weapon: { ...cheapKatana, type: 'piercing' as const } };
  const hit = rollFight({ ...startFight(piercing, scarecrow), phase: 'damage' }, 2);
  expect(hit.fight.remaining).toBe(3);
  const fire = { ...barry, weapon: { ...cheapKatana, type: 'fire' as const } };
  const burned = rollFight({ ...startFight(fire, scarecrow), phase: 'damage' }, 2);
  expect(burned.fight.fighters.enemy.health).toBe(8);
  expect(burned.fight.phase).not.toBe('absorb');
});

test('adversary definitions reject conflicting traits and overly long descriptions', () => {
  expect(() => defineAdversary({ ...scarecrow, vulnerability: ['slashing'] })).toThrow();
  expect(() => defineAdversary({ ...scarecrow, immunity: ['blunt'], vulnerability: ['blunt'] })).toThrow();
  expect(() => defineAdversary({ ...scarecrow, description: 'x'.repeat(256) })).toThrow();
});

test('Spawn and session restore preserve Health and pending dice in a legacy fight', () => {
  const started = startSession(module);
  const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const discovered = submitRoll(entered.state, [53], module);
  const spawned = selectAction(withScarecrowEncounter(discovered.state), 'melee:start', module);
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
        weapon: { ...fight.fighters.enemy.weapon, fixedDamage: undefined },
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
  const discovered = submitRoll(entered.state, [53], module);
  const spawned = selectAction(withScarecrowEncounter(discovered.state), 'melee:start', module);
  expect(spawned.state.pendingRoll?.owner).toBeUndefined();
  const enemy = submitRoll(spawned.state, [3], module);
  expect(enemy.state.pendingRoll?.owner).toBe('adversary');
  const exploding = submitRoll(enemy.state, [10], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(exploding)), module);
  expect(restored.state.pendingRoll?.owner).toBe('adversary');
  const resolved = submitRoll(restored.state, [3], module);
  expect((resolved.state.moduleState as NeighborhoodWatchState).scenes?.AA?.melee?.initiative.enemy).toBe(15);
});

test('an announced incoming attack rolls before Dodge and restores its total without a reroll', () => {
  const initial = startSession(module);
  const created = submitForm(withCreationPoints(initial.state), 'create-character', { name: 'Barry' }, module);
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const discovered = submitRoll(entered.state, [53], module);
  const session = discovered.state.moduleState as NeighborhoodWatchState;
  const tuned: NeighborhoodWatchState = { ...session, defaultDefense: 'Parry',
    character: { ...session.character, fields: {
      ...session.character.fields, dexterity: 3, skills: [{ id: 'dodge', rating: 3 }],
    } },
  };
  const baseline = selectAction(withScarecrowEncounter(discovered.state), 'melee:start', module);
  expect(baseline.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', label: 'Roll for Initiative', diceExpression: '1d10',
  }));
  const baselineOpponent = submitRoll(baseline.state, [1], module);
  const baselineAttack = submitRoll(baselineOpponent.state, [8], module);
  expect(submitRoll(baselineAttack.state, [3], module).events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'melee:Dodge', label: 'Dodge (TN 6)',
  }));

  const spawned = selectAction(withScarecrowEncounter({ ...discovered.state, moduleState: tuned }), 'melee:start', module);
  const first = submitRoll(spawned.state, [1], module);
  const incoming = submitRoll(first.state, [8], module);
  const warning = 'The Possessed Scarecrow attacks you with its sickle.';
  expect(incoming.state.pendingRoll).toMatchObject({ actionId: 'melee:roll', owner: 'adversary' });
  const announcementIndex = incoming.events.findIndex((event) =>
    event.type === 'textOutput' && event.text === warning);
  expect(announcementIndex).toBeGreaterThanOrEqual(0);
  expect(announcementIndex).toBeLessThan(incoming.events.findIndex(({ type }) => type === 'rollRequested'));
  expect(incoming.events.some(({ type }) => type === 'actionOffered')).toBe(false);

  const fight = (result: ReturnType<typeof submitRoll>) =>
    (result.state.moduleState as NeighborhoodWatchState).scenes?.AA?.melee;
  const exploding = submitRoll(incoming.state, [10], module);
  expect(exploding.state.pendingRoll?.owner).toBe('adversary');
  expect(exploding.events.some(({ type }) => type === 'actionOffered')).toBe(false);
  expect(fight(submitRoll(exploding.state, [2], module))?.incomingAttack).toEqual({ total: 17, dice: [10, 2] });

  const below = submitRoll(incoming.state, [5], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(below)), module);
  expect(restored.state.pendingRoll).toBeNull();
  expect(fight(restored)?.incomingAttack).toEqual({ total: 10, dice: [5] });
  expect(module.gameLog?.(restored.state).filter(({ text }) => text === warning)).toHaveLength(1);
  expect(restored.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'melee:Dodge', label: 'Dodge (TN 11)',
  }));
  expect(module.scenePrompt?.(restored.state)?.title).toBe(warning);
  const miss = selectAction(restored.state, 'melee:Dodge', module);
  expect(miss.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ presentation: 'scene-result', message: 'Miss!',
      detail: 'The Possessed Scarecrow attacks with its sickle and misses.' }) }));
  expect(fight(miss)?.phase).toBe('turn');
  expect(miss.state.pendingRoll).toBeNull();
  expect(fight(miss)?.incomingAttack).toBeUndefined();
  expect(miss.state.moduleState).toMatchObject({ defaultDefense: 'Dodge' });

  const exact = submitRoll(incoming.state, [6], module);
  const hit = selectAction(exact.state, 'melee:Dodge', module);
  const damage = hit;
  expect(module.scenePrompt?.(damage.state)).toMatchObject({ title: 'Hit!',
    detail: 'The Possessed Scarecrow attacks with its sickle and hits you!' });
  expect(damage.events).toContainEqual(expect.objectContaining({ type: 'rollRequested', label: 'Roll Toughness' }));
  expect(fight(damage)).toMatchObject({ phase: 'absorb', remaining: 6 });
  expect(damage.state.pendingRoll?.owner).toBeUndefined();
  const absorbed = submitRoll(damage.state, [3], module);
  expect(fight(absorbed)).toMatchObject({ phase: 'turn', fighters: { player: { health: 8 } } });
  expect(module.gameLog?.(absorbed.state).filter(({ text }) => text === 'You take 2 damage (reduced).')).toHaveLength(1);
  const fullyAbsorbed = submitRoll(damage.state, [8], module);
  expect(fight(fullyAbsorbed)?.fighters.player.health).toBe(10);
  expect(fullyAbsorbed.events.flatMap((event) =>
    event.type === 'textOutput' && event.target === 'sceneLog' ? [event.text] : []))
    .toEqual(['You took no damage.', 'Your turn!']);

  expect(fullyAbsorbed.events.flatMap((event) => event.type === 'toastRequested' &&
    event.toast.presentation === 'scene-result' ? [event.toast.message] : []))
    .toEqual(['You took no damage.']);
  expect(module.scenePrompt?.(fullyAbsorbed.state)?.title).toBe('It’s your turn!');
  const preferred = submitRoll({ ...incoming.state, moduleState: {
    ...(incoming.state.moduleState as NeighborhoodWatchState), defaultDefense: 'Dodge',
  } }, [6], module);
  expect(fight(preferred)?.phase).toBe('absorb');
  expect(preferred.events.some(({ type }) => type === 'actionOffered')).toBe(false);

  const legacy = restoreSession({ ...below, state: { ...below.state, moduleState: {
    ...(below.state.moduleState as NeighborhoodWatchState),
    scenes: { AA: { ...(below.state.moduleState as NeighborhoodWatchState).scenes?.AA,
      melee: { ...fight(below), incomingAttack: undefined }, log: [] } },
  } } }, module);
  expect(legacy.state.pendingRoll?.owner).toBe('adversary');
  expect(module.gameLog?.(legacy.state).map(({ text }) => text)).toEqual([warning]);
});

test('combat records one immunity notice and ordered rounds through restore and travel', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const started = startSession(module);
    const created = submitForm(withCreationPoints(started.state), 'create-character', { name: 'Barry' }, module);
    const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
    const discovered = submitRoll(entered.state, [53], module);
    const spawned = selectAction(withScarecrowEncounter(discovered.state), 'melee:start', module);
    const opening = submitRoll(submitRoll(spawned.state, [8], module).state, [1], module);
    const session = opening.state.moduleState as NeighborhoodWatchState;
    const scene = session.scenes?.AA;
    const fight = scene?.melee;
    if (!scene || !fight) throw new Error('Expected a fight.');
    const immune = { ...opening.state, moduleState: { ...session, scenes: {
      ...session.scenes, AA: { ...scene, melee: { ...fight, fighters: {
        ...fight.fighters, enemy: { ...fight.fighters.enemy, name: 'Immune fixture', immunity: ['blunt'] },
      } } },
    } } };
    const attack = selectAction(immune, 'melee:attack', module);
    const hit = submitRoll(submitRoll(attack.state, [10], module).state, [5], module);
    const negated = submitRoll(hit.state, [4], module);
    const message = 'Immune fixture is immune to blunt.';
    expect(negated.events.filter((event) => event.type === 'toastRequested' &&
      event.toast.presentation === undefined)).toEqual([
      { type: 'toastRequested', toast: { kind: 'error', message } },
    ]);
    const snapshot = { ...negated, events: negated.events.filter(({ type }) => type !== 'toastRequested') };
    const restored = restoreSession(JSON.parse(JSON.stringify(snapshot)), module);
    expect(restored.events.filter(({ type }) => type === 'toastRequested')).toHaveLength(0);
    expect(restored.events.filter((event) => event.type === 'textOutput' &&
      event.target === 'sceneLog' && event.text === message)).toHaveLength(1);
    // At default Dexterity and Dodge, the enemy's minimum attack meets Dodge TN.
    const incoming = submitRoll(restored.state, [1], module);
    const enemyHit = selectAction(incoming.state, 'melee:Dodge', module);
    const roundTwo = submitRoll(enemyHit.state, [5], module);
    const roundLog = module.gameLog?.(roundTwo.state).map(({ text }) => text);
    expect(roundLog?.filter((entry) => entry.startsWith('Round:'))).toEqual(['Round: 1', 'Round: 2']);
    expect(roundLog?.filter((entry) => entry === message)).toHaveLength(1);
    const flee = selectAction(roundTwo.state, 'melee:flee:BA', module);
    const escaped = submitRoll(submitRoll(flee.state, [10], module).state, [5], module);
    const nextScene = submitRoll(escaped.state, [53], module);
    expect(nextScene.state.currentRoomId).toBe('BA');
    expect(nextScene.events.some((event) => event.type === 'textOutput' &&
      event.target === 'sceneLog' && event.text === message)).toBe(false);
    expect(module.gameLog?.(nextScene.state).at(-1)).toMatchObject({
      location: 'AA', text: 'You flee east from combat.',
    });
    const returned = selectAction(nextScene.state, 'travel:AA', module);
    expect(returned.events.filter((event) => event.type === 'textOutput' &&
      event.target === 'sceneLog' && event.text === message)).toHaveLength(1);
    expect(module.gameLog?.(returned.state)).toEqual(module.gameLog?.(nextScene.state));
  } finally {
    random.mockRestore();
  }
});

test.each([['opponent', undefined], ['ambush-opponent', 'enemy'], ['ambush-character', 'player']])(
  'test spawn %s uses the same Mugger and preserves surprise', (option, surprised) => {
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
    const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
    const place = submitRoll(entered.state, [53], module);
    const spawn = selectAction(place.state, 'melee:spawn:AA:0:' + option, module);
    const state = spawn.state.moduleState as NeighborhoodWatchState;
    const fight = state.scenes?.AA?.melee;
    expect(fight?.surprised).toBe(surprised);
    expect(fight?.fighters.enemy).toMatchObject({
      name: 'Mugger', health: 5, strength: 2, dexterity: 2, reaction: 2, toughness: 1,
      skills: { unarmed: 1 }, weapon: { fixedDamage: 4, type: 'blunt' },
    });
    expect(fight?.fighters.enemy.resistances).toBeUndefined();
    expect(fight?.fighters.enemy.immunity).toBeUndefined();
    const opening = submitRoll(submitRoll(spawn.state, [8], module).state, [1], module);
    const combat = (opening.state.moduleState as NeighborhoodWatchState).scenes?.AA?.melee;
    expect(combat?.acting).toBe(surprised === 'player' ? 'enemy' : 'player');
    if (surprised === 'player') {
      expect(module.gameLog?.(opening.state)).toContainEqual(expect.objectContaining({
        text: 'Barry is surprised and skips the round one turn.',
      }));
    }
  },
);

test('combat results distinguish a parry and full and partial blocks using actual Health lost', () => {
  const parry = beginAttack({ ...startFight(barry, scarecrow), acting: 'enemy' }, 'Parry');
  expect(rollFight(parry, 6).result?.title).toBe('Parried!');

  const defender = { ...barry, strength: 1, skills: {} };
  const block = beginAttack({ ...startFight(defender, scarecrow), acting: 'enemy' }, 'Block');
  const landed = rollFight(block, 8).fight;
  expect(landed).toMatchObject({ phase: 'absorb', remaining: 6 });
  for (const [roll, lost, detail] of [
    [5, 0, 'You successfully block the damage.'], [2, 3, 'You reduce the damage to 3.'],
  ] as const) {
    const outcome = rollFight(landed, roll);
    expect(outcome.result).toEqual({ title: 'Blocked!', detail });
    expect(landed.fighters.player.health - outcome.fight.fighters.player.health).toBe(lost);
    expect(outcome.lines).toContain('Blocked! ' + detail);
  }
});

test('a player attack updates the same stage prompt to hit or miss', () => {
  const initial = startSession(module);
  const kit = selectAction(initial.state, 'creation:kit:street-fighter', module);
  const created = submitForm(withCreationPoints(kit.state), 'create-character', { name: 'Barry' }, module);
  const equipped = selectAction(created.state, 'inventory:weapon:baseball-bat', module);
  const entered = selectAction(selectAction(equipped.state, 'AA', module).state, 'begin', module);
  const discovered = submitRoll(entered.state, [53], module);
  const spawned = selectAction(discovered.state, 'melee:spawn:AA:0:opponent', module);
  const turn = submitRoll(submitRoll(spawned.state, [8], module).state, [1], module);
  expect(module.scenePrompt?.(turn.state)).toMatchObject({
    title: 'It’s your turn!', facts: ['Health: 10', 'Weapon: Baseball Bat', 'Hit TN 4'],
    actionRows: [['melee:attack', 'melee:equip', 'melee:inventory'], ['melee:flee', 'Stealth']],
  });
  expect(turn.events).toContainEqual(expect.objectContaining({ actionId: 'melee:attack', startsRoll: true }));
  const attack = selectAction(turn.state, 'melee:attack', module);
  expect(module.scenePrompt?.(attack.state)).toMatchObject({
    title: 'You swing with your Baseball Bat…', detail: 'Hit TN 4',
  });
  const resumed = restoreSession(JSON.parse(JSON.stringify(attack)), module);
  expect(module.scenePrompt?.(resumed.state)?.detail).toBe('Hit TN 4');
  const firstTen = submitRoll(resumed.state, [10], module);
  const secondTen = submitRoll(firstTen.state, [10], module);
  const critical = submitRoll(secondTen.state, [2], module);
  const beforeDamage = restoreSession(JSON.parse(JSON.stringify(critical)), module);
  expect(module.scenePrompt?.(beforeDamage.state)?.detail).toBe('+2 damage from a natural 10.');
  const damaged = submitRoll(beforeDamage.state, [1], module);
  expect(module.gameLog?.(damaged.state)?.filter(({ text }) => text.includes('+2 damage from a natural 10')))
    .toHaveLength(1);
  const hit = submitRoll(attack.state, [9], module);
  expect(module.scenePrompt?.(hit.state)?.title).toBe('You swing with your Baseball Bat… hit!');
  expect(hit.events).toContainEqual(expect.objectContaining({ type: 'rollRequested', label: 'Roll Damage' }));
  const miss = submitRoll(attack.state, [1], module);
  expect(miss.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ presentation: 'scene-result',
      message: 'You swing with your Baseball Bat… miss!' }) }));
});

test('all adversaries have hit TN 4, including the five-Health Cat', () => {
  const cat = encounterAdversary('cat')!;
  const player = { ...barry, weapon: fists, dexterity: 1, skills: {} };
  expect(cat.health).toBe(5);
  for (const enemy of [cat, scarecrow, { ...cat, dexterity: 10, skills: { dodge: 5 } }]) {
    const attack = beginAttack(startFight(player, enemy), 'Dodge');
    expect(hitTarget(enemy, 'Dodge', 'enemy')).toBe(4);
    expect(rollFight(attack, 2).lines[0]).toContain('TN 4. Miss.');
    expect(rollFight(attack, 3).lines[0]).toContain('TN 4. Hit.');
  }
});

test('only the first attack die grants +2 before mitigation, and damage dice still explode', () => {
  const player = { ...barry, strength: 1, weapon: fists };
  const enemy = { ...scarecrow, resistances: { blunt: 1 } };
  const attack = beginAttack(startFight(player, enemy), 'Dodge');
  const critical = rollFight(rollFight(rollFight(attack, 10).fight, 10).fight, 2);
  expect(critical.lines[0]).toContain('10 + 10 + 2');
  const damage = rollFight(critical.fight, 2);
  expect(damage.fight.remaining).toBe(4); // Strength 1 + die 2 + natural 10 bonus 2 − resistance 1.
  expect(damage.lines).toEqual(['+2 damage from a natural 10.']);
  const absorption = rollFight(damage.fight, 1);
  expect(absorption.fight.fighters.enemy.health).toBe(14);
  expect(absorption.lines).not.toContain('+2 damage from a natural 10.');

  const ordinary = rollFight(attack, 2).fight;
  const exploding = rollFight(ordinary, 10);
  expect(exploding.continuation).toBe(true);
  const normalDamage = rollFight(exploding.fight, 2);
  expect(normalDamage.fight.remaining).toBe(12);
  expect(normalDamage.lines).not.toContain('+2 damage from a natural 10.');
});

test('incoming bite results name the Rat and say whether it hit or missed', () => {
  const rat = { ...scarecrow, name: 'Rat', weapon: { ...scarecrow.weapon, name: 'Bite' } };
  const fight = startFight(scarecrow, rat);
  expect(incomingAttackOutcome(fight, true)).toBe('The Rat bites you!');
  expect(incomingAttackOutcome(fight, false)).toBe('The Rat tries to bite you and misses.');
});
