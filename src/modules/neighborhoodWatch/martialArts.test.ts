import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints } from './creationTestFixtures';
import { customizationRatings } from './customization';
import { defenses, fists, hitTarget, mugger, rollBonus, rollFight, scarecrow, startFight } from './melee';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

test('old Martial Fighting ranks share one Brawling rating and a claw keeps slashing damage', () => {
  const initial = startSession(module).state.moduleState as NeighborhoodWatchState;
  const saved = { ...initial, character: { ...initial.character, fields: { ...initial.character.fields,
    skills: [{ id: 'unarmed', rating: 4 }, { id: 'martial-fighting', rating: 3 }],
  } } };
  const rows = customizationRatings(saved).filter(({ label }) => /Brawling|Martial Fighting/i.test(label));
  expect(rows).toMatchObject([{ label: 'Brawling', value: 4 }]);
  const oldFighter = { ...mugger, skills: { 'martial-fighting': 4 }, weapon: fists };
  const attack = { ...startFight(oldFighter, scarecrow), phase: 'attack' as const };
  expect(rollBonus(attack)).toBe(oldFighter.dexterity + 4);
  const claw = { ...oldFighter, weapon: { ...fists, name: 'claw', skill: 'brawling', type: 'slashing' as const } };
  expect(rollBonus({ ...startFight(claw, scarecrow), phase: 'attack' })).toBe(oldFighter.dexterity + 4);
  const damage = rollFight({ ...startFight(claw, scarecrow), phase: 'damage' }, 4);
  expect(damage.fight.remaining).toBe(2);
});

test('Martial Artist adds damage once and unlocks eligible unarmed defenses', () => {
  const ordinary = { ...mugger, weapon: fists };
  const trained = { ...ordinary, martialArtist: true, skills: { unarmed: 3 } };
  expect(defenses(ordinary, scarecrow.weapon)).toEqual(['Dodge']);
  expect(defenses(trained, scarecrow.weapon)).toEqual(['Dodge', 'Parry', 'Block']);
  expect(defenses(trained, { ...scarecrow.weapon, canBeParried: false })).toEqual(['Dodge']);
  expect(defenses(trained, { ...scarecrow.weapon, ranged: true })).toEqual(['Dodge']);
  expect(hitTarget(trained, 'Parry')).toBe(10);
  const damage = rollFight({ ...startFight(trained, scarecrow), phase: 'damage' }, 4);
  expect(damage.fight.remaining).toBe(8);
  expect(damage.lines.filter((line) => line.includes('Martial Artist'))).toHaveLength(1);
  const absorb = { ...startFight(trained, scarecrow), acting: 'enemy' as const,
    defense: 'Block' as const, phase: 'absorb' as const };
  expect(rollBonus(absorb)).toBe(5);
});

test('Master Martial Artist raises fixed Parry and Block absorption and bypasses blunt immunity at Resistance 5', () => {
  const trained = { ...mugger, weapon: fists, skills: { unarmed: 3 }, martialArtist: true };
  const master = { ...trained, masterMartialArtist: true };
  const immune = { ...scarecrow, immunity: ['blunt'] as const };
  expect(hitTarget(master, 'Parry')).toBe(12);
  expect(hitTarget(master, 'Block')).toBe(7);
  expect(rollBonus({ ...startFight(master, immune), acting: 'enemy', defense: 'Block', phase: 'absorb' })).toBe(7);
  const normal = rollFight({ ...startFight(trained, immune), phase: 'damage' }, 6);
  expect(normal.immunityMessage).toContain('immune to blunt');
  const hit = rollFight({ ...startFight(master, immune), phase: 'damage' }, 6);
  expect(hit.immunityMessage).toBeUndefined();
  expect(hit.fight.remaining).toBe(5);
  expect(rollFight(hit.fight, 1).fight.fighters.enemy.health).toBe(13);
});

test('Boons use the shared budget, survive reload, and Master Martial Artist changes an actual Avoid result', () => {
  const initial = startSession(module);
  const trained = selectAction(initial.state, 'creation:trait:add:martial-artist', module);
  const master = selectAction(trained.state, 'creation:trait:add:master-martial-artist', module);
  expect(master.state.moduleState).toMatchObject({ character: { fields: { unspentPoints: 42 } } });
  const refunded = selectAction(master.state, 'creation:trait:remove:master-martial-artist', module);
  expect(refunded.state.moduleState).toMatchObject({ character: { fields: { unspentPoints: 47 } } });
  for (const [draft, expectedHealth] of [[master, 10], [refunded, 9]] as const) {
    const ranked = selectAction(draft.state, 'customize:skill:unarmed:3', module);
    const created = submitForm(withCreationPoints(ranked.state), 'create-character', { name: 'Barry' }, module);
    const restored = restoreSession(JSON.parse(JSON.stringify(created)), module);
    expect(restored.state.moduleState).toMatchObject({ character: { fields: {
      boons: expectedHealth === 10 ? ['martial-artist', 'master-martial-artist'] : ['martial-artist'],
      skills: [{ id: 'unarmed', rating: 3 }],
    } } });
    const entering = selectAction(selectAction(restored.state, 'AA', module).state, 'begin', module);
    vi.spyOn(Math, 'random').mockReturnValue(0).mockReturnValueOnce(0.15).mockReturnValueOnce(0.05);
    const alley = submitRoll(entering.state, [21], module);
    const outcome = submitRoll(alley.state, [6], module);
    expect(outcome.state.moduleState).toMatchObject({ character: { fields: { health: expectedHealth } } });
  }
});
