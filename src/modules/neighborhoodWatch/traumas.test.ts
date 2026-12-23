import { expect, test } from 'vitest';
import { submitRoll } from '../../engine/submitRoll';
import { restoreSession, selectAction } from '../../engine/session';
import { activeConditions } from './conditions';
import { rollFight, resolveIncomingAttack, mugger, scarecrow, startFight } from './melee';
import { meleeStep } from './meleeFlow';
import { neighborhoodWatchModule as module } from './module';
import { generateScene } from './sceneTables';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { activeTraumas, addTrauma, traumaRestricts } from './traumas';
import { enterBuilding, establishHome } from './world';

test('fixed-damage wounds require the first attack die and positive post-mitigation Health loss', () => {
  const initial = { ...startFight(mugger, scarecrow), phase: 'attack' as const, acting: 'enemy' as const };
  const incoming = rollFight(rollFight(initial, 10).fight, 2).fight;
  const absorb = resolveIncomingAttack(incoming, 'Dodge').fight;
  const blocked = rollFight(absorb, 8);
  expect(blocked.wound).toBeUndefined();
  expect(blocked.fight.woundInflicted).toBeUndefined();
  const hurt = rollFight(absorb, 1);
  expect(hurt.wound).toMatchObject({ kind: 'slash' });
  expect(hurt.fight.fighters.player.health).toBeLessThan(mugger.health);

  const reloaded = JSON.parse(JSON.stringify(hurt.fight));
  const again = rollFight({ ...reloaded, phase: 'absorb', acting: 'enemy',
    woundEligible: true, remaining: 4 }, 1);
  expect(again.wound).toBeUndefined();
  expect(again.fight.fighters.player.health).toBeLessThan(hurt.fight.fighters.player.health);

  const normal = rollFight(initial, 9).fight;
  expect(rollFight(resolveIncomingAttack(normal, 'Dodge').fight, 1).wound).toBeUndefined();
});

test('rolled damage uses its first die and the wound cap survives leaving and re-engaging', () => {
  const enemy = { ...scarecrow, weapon: { ...scarecrow.weapon, fixedDamage: undefined } };
  const player = { ...mugger, health: 30 };
  const initial = { ...startFight(player, enemy), phase: 'damage' as const, acting: 'enemy' as const };
  const afterTen = rollFight(initial, 10);
  expect(afterTen.fight.dice).toEqual([10]);
  const absorb = rollFight(JSON.parse(JSON.stringify(afterTen.fight)), 2).fight;
  const hit = rollFight(absorb, 1);
  expect(hit.wound?.kind).toBe('slash');
  const scene = { ...generateScene('AA', 'Road', () => 0),
    melee: { ...hit.fight, phase: 'finished' as const, escaped: true } };
  const session = { ...createInitialState('Barry'), scenes: { AA: scene } };
  const resumed = meleeStep(session, scene, 'melee:start');
  expect(resumed?.session.scenes?.AA?.melee?.woundInflicted).toBe(true);
});

test('trauma badges retain individual injuries and self-treatment clears a targeted wound only', () => {
  let session = { ...establishHome(createInitialState('Barry')), isCharacterCreated: true };
  session = { ...session, inventory: [{ itemId: 'first-aid-supplies', quantity: 1 }] };
  for (const [kind, source, part] of [
    ['slash', 'Sickle', 'arm'], ['slash', 'Glass', 'leg'], ['infection', 'Flooded Drain', undefined],
    ['poisoning', 'Snake', undefined],
  ] as const) session = { ...addTrauma(session, kind, source, part), isCharacterCreated: true };
  const state = { currentRoomId: 'AA', pendingRoll: null, moduleState: session };
  const badges = activeConditions(session.character.fields);
  expect(badges.map(({ label }) => label)).toEqual(['Wounded', 'Diseased', 'Poisoned']);
  expect(badges[0].details?.map(({ bodyPart }) => bodyPart)).toEqual(['arm', 'leg']);
  const treatment = selectAction(state, 'world:treat-trauma:1', module);
  const restored = restoreSession(JSON.parse(JSON.stringify(treatment)), module);
  const saved = restored.state.moduleState as NeighborhoodWatchState;
  expect(activeTraumas(saved.character.fields).map(({ id }) => id)).toEqual([2, 3, 4]);
  expect(saved.character.fields.health).toBe(session.character.fields.health);
  expect(saved.inventory).toEqual([]);
  expect(() => selectAction(restored.state, 'world:treat-trauma:1', module)).toThrow('no longer active');
});

test('waiting and resting advance poison, and a fatal tick interrupts rest', () => {
  const home = { ...establishHome(createInitialState('Barry')), isCharacterCreated: true };
  const poisoned = addTrauma(enterBuilding(home)!, 'poisoning', 'Snake');
  const state = { currentRoomId: 'AA-i', pendingRoll: null, moduleState: poisoned };
  const waited = selectAction(state, 'world:wait', module);
  expect(waited.state.moduleState).toMatchObject({ survival: { elapsed: 1 }, character: { fields: { health: 9 } } });
  const rested = selectAction(waited.state, 'world:rest', module);
  expect(rested.state.moduleState).toMatchObject({ survival: { elapsed: 5 },
    character: { fields: { health: 7, traumas: [] } } });
  const fragile = { ...poisoned, character: { ...poisoned.character, fields: { ...poisoned.character.fields, health: 1 } } };
  const over = selectAction({ ...state, moduleState: fragile }, 'world:rest', module);
  expect(over.state.moduleState).toMatchObject({ survival: { elapsed: 1 },
    gameOver: { reason: expect.stringContaining('Dangerous Poison') } });
});

test('Stun costs one combat turn and hospital treatment clears the authored jaw restriction', () => {
  const player = { ...mugger, stunned: true };
  const fight = { ...startFight(player, scarecrow), phase: 'absorb' as const, acting: 'enemy' as const, remaining: 1 };
  const result = rollFight(fight, 2);
  expect(result.lines).toContain('Stun costs you your turn.');
  expect(result.fight.fighters.player.stunned).toBe(false);
  const injured = addTrauma({ ...createInitialState('Barry'), isCharacterCreated: true }, 'jaw', 'Bull', 'jaw');
  expect(traumaRestricts(injured.character.fields, 'drink')).toBe(true);
  const atHospital = { ...injured, discoveredLocations: { AA: 'Hospital' as const },
    scenes: { AA: generateScene('AA', 'Hospital', () => 0) } };
  const state = { currentRoomId: 'AA', pendingRoll: null, moduleState: atHospital };
  const treated = selectAction(state, 'world:treat-trauma:1', module).state.moduleState as NeighborhoodWatchState;
  expect(traumaRestricts(treated.character.fields, 'drink')).toBe(false);
  expect(activeConditions(treated.character.fields)).toEqual([]);
});

test('a resumed fixed-damage hit persists its wound and shows the same details in the prompt and log', () => {
  const home = { ...establishHome(createInitialState('Barry')), isCharacterCreated: true };
  const fight = { ...startFight({ ...mugger, health: 10 }, scarecrow), phase: 'attack' as const, acting: 'enemy' as const };
  const attack = rollFight(rollFight(fight, 10).fight, 2).fight;
  const absorb = resolveIncomingAttack(attack, 'Dodge').fight;
  const scene = { ...home.scenes!.AA!, melee: absorb,
    encounter: { id: 'scarecrow', statBlockId: scarecrow.id, kind: 'monster' as const } };
  const snapshot = restoreSession({ state: { currentRoomId: 'AA', pendingRoll: null,
    moduleState: { ...home, scenes: { AA: scene } } }, events: [] }, module);
  const hit = submitRoll(snapshot.state, [1], module);
  const saved = hit.state.moduleState as NeighborhoodWatchState;
  expect(activeTraumas(saved.character.fields)).toMatchObject([{ kind: 'slash', source: expect.stringContaining('Sickle') }]);
  expect(hit.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ detail: expect.stringContaining('Slash Wound —') }) }));
  expect(module.gameLog?.(hit.state)?.filter(({ text }) => text.startsWith('Slash Wound —'))).toHaveLength(1);
  const loaded = restoreSession(JSON.parse(JSON.stringify(hit)), module);
  expect(loaded.state.moduleState).toMatchObject({ scenes: { AA: { melee: { woundInflicted: true } } } });
  expect(loaded.events.some(({ type }) => type === 'toastRequested')).toBe(false);
});
