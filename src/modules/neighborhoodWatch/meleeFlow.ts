import { requireSpace } from './capacity';
import { equippedWeapon, equipWeapon } from './weaponEquipment';
import { hasCreationTrait } from './creationTraits';
import type { ModuleRequest } from '../../engine/moduleRequests';
import { beginAttack, defenses, hitTarget, npcDefense, opponent,
  migrateFight, rollBonus, rollFight, scarecrow, startFight, type Fighter, type Fight, type Side } from './melee';
import { characterFields, type NeighborhoodWatchScene, type NeighborhoodWatchState } from './state';

/** Determines whether the current scene is in a melee fight. */
export function inMelee(scene?: NeighborhoodWatchScene): boolean {
  return Boolean(scene?.melee && scene.melee.phase !== 'finished');
}

/** Upgrades damage traits in saved fights while preserving pending rolls and turn state. */
export function migrateSavedMelee(session: NeighborhoodWatchState): NeighborhoodWatchState {
  let scenes = session.scenes;
  for (const scene of Object.values(session.scenes ?? {})) {
    if (!scene?.melee) continue;
    let melee = migrateFight(scene.melee);
    const enemy = melee.fighters.enemy;
    if (scene.encounter?.statBlockId === scarecrow.id && enemy.immunity?.includes('blunt')) {
      melee = { ...melee, fighters: { ...melee.fighters,
        enemy: { ...enemy, immunity: enemy.immunity.filter((type) => type !== 'blunt') } } };
    }
    if (melee !== scene.melee) scenes = { ...scenes, [scene.locationId]: { ...scene, melee } };
  }
  return scenes === session.scenes ? session : { ...session, scenes };
}

const spawnOptions = [
  { id: 'ambush-opponent', label: 'Ambush Opponent', surprised: 'enemy' },
  { id: 'ambush-character', label: 'Ambush Character', surprised: 'player' },
  { id: 'opponent', label: 'Spawn Opponent', surprised: undefined },
] as const satisfies readonly { id: string; label: string; surprised?: Side }[];

/** Offers a fresh set of Spawn choices for the current scene. */
function spawnMenu(scene: NeighborhoodWatchScene): ModuleRequest {
  const prefix = `melee:spawn:${scene.locationId}:${scene.spawnSequence ?? 0}`;
  return { type: 'offerAction', actionId: prefix, label: 'Spawn',
    choices: spawnOptions.map(({ id, label }) => ({ actionId: `${prefix}:${id}`, label })) };
}

/** Presents melee choices or asks the shared dice UI for the next die. */
export function meleeControls(session: NeighborhoodWatchState, scene?: NeighborhoodWatchScene,
  continuation = false): readonly ModuleRequest[] {
  if (!scene) return [];
  const fight = scene.melee;
  const offer = (actionId: string, label: string): ModuleRequest =>
    ({ type: 'offerAction', actionId: 'melee:' + actionId, label });
  if (!fight || fight.phase === 'finished') return session.character.fields.health > 0 ? [
    ...(fight?.escaped && fight.fighters.enemy.health > 0
      ? [offer('start', 'Attack ' + fight.fighters.enemy.name)]
      : scene.encounter?.statBlockId === 'scarecrow' && !fight ? [offer('start', 'Fight Scarecrow')] : []),
    ...(!fight?.escaped || fight.fighters.enemy.health <= 0 ? [spawnMenu(scene)] : []),
  ] : [];
  if (fight.phase === 'turn' && fight.fighters.player.weapon.ranged) {
    return [offer('attack', 'Firing unavailable: ' + fight.fighters.player.weapon.name)];
  }
  if (fight.phase === 'turn') return [offer('attack', `Attack with ${fight.fighters.player.weapon.name}`)];
  if (fight.phase === 'defend') {
    const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon);
    const preferred = available.find((defense) => defense === session.defaultDefense);
    if (!available.length) return [offer('defend', `Use base defense (TN ${hitTarget(fight.fighters.player)})`)];
    return [...(preferred ? [preferred, ...available.filter((defense) => defense !== preferred)] : available)]
      .map((defense) => offer(defense === preferred ? 'defend' : defense,
        `Use ${defense} (TN ${hitTarget(fight.fighters.player, defense)})`));
  }
  const side = fight.phase === 'absorb' ? opponent(fight.acting) : fight.acting;
  const stage = fight.phase === 'absorb' ? fight.defense === 'Block' ? 'Block' : 'Toughness' : fight.phase;
  return [{ type: 'requestRoll', actionId: 'melee:roll', diceExpression: '1d10', mode: 'required',
    ...(side === 'enemy' ? { owner: 'adversary' as const } : {}),
    continuation, label: `Roll ${continuation ? 'another d10' : '1d10'}: ${fight.fighters[side].name} ${stage} (${rollBonus(fight) >= 0 ? '+' : ''}${rollBonus(fight)})` }];
}

/** Builds the player combatant using the character sheet and carried melee gear. */
function playerFighter(session: NeighborhoodWatchState, unexpected = false): Fighter {
  const { character } = session;
  const fields = characterFields(character.fields);
  const weapon = equippedWeapon(session);
  return { name: character.name ?? 'Player', health: fields.health, reaction: fields.reaction,
    initiativeModifier: Number(hasCreationTrait(session, 'boons', 'quick-reaction')) -
      Number(unexpected && hasCreationTrait(session, 'banes', 'slow-starter')),
    dexterity: fields.dexterity, strength: fields.strength, toughness: fields.toughness, weapon,
    skills: Object.fromEntries(fields.skills.flatMap((entry) => typeof entry === 'string'
      ? [] : [[entry.id.toLowerCase(), entry.rating]])),
    roomToEvade: true };
}

/** Applies one valid combat choice or one completed die to the saved combat state. */
export function meleeStep(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  action: string, face?: number): { session: NeighborhoodWatchState; lines: readonly string[];
    continuation?: boolean; immunityMessage?: string } | undefined {
  let fight: Fight | undefined = scene.melee;
  let defaultDefense = session.defaultDefense;
  let lines: readonly string[] = [];
  let continuation: boolean | undefined;
  let immunityMessage: string | undefined;
  let nextScene = scene;
  if (action.startsWith('melee:spawn:')) {
    if (inMelee(scene) || (fight?.escaped && fight.fighters.enemy.health > 0) ||
        session.character.fields.health <= 0) return;
    const sequence = scene.spawnSequence ?? 0;
    const choice = spawnOptions.find(({ id }) =>
      action === `melee:spawn:${scene.locationId}:${sequence}:${id}`);
    if (!choice) return;
    fight = startFight(playerFighter(session, choice.surprised === 'player'), scarecrow, choice.surprised);
    nextScene = { ...scene, spawnSequence: sequence + 1, encounter: {
      id: scarecrow.id, statBlockId: scarecrow.id, kind: scarecrow.kind,
    } };
    lines = ['The Scarecrow appears. Roll initiative.'];
  } else if (!fight || fight.phase === 'finished') {
    const enemy = fight ? fight.escaped && fight.fighters.enemy.health > 0 ? fight.fighters.enemy : undefined
      : scene.encounter?.statBlockId === 'scarecrow' ? scarecrow : undefined;
    if (action !== 'melee:start' || !enemy || session.character.fields.health <= 0) return;
    fight = startFight(playerFighter(session), enemy);
    lines = ['Melee begins. Roll initiative.'];
  } else if (action === 'melee:roll' && face !== undefined &&
      ['initiative', 'attack', 'damage', 'absorb'].includes(fight.phase)) {
    ({ fight, lines, continuation, immunityMessage } = rollFight(fight, face));
  } else if (action.startsWith('melee:equip:')) {
    if (fight.phase !== 'turn' || fight.acting !== 'player') throw new Error('Equip weapons on your turn.');
    session = equipWeapon(session, action.slice('melee:equip:'.length));
    requireSpace(session);
    const weapon = equippedWeapon(session);
    fight = { ...fight, fighters: { ...fight.fighters, player: { ...fight.fighters.player, weapon } } };
    lines = ['Equipped ' + weapon.name + '.'];
  } else if (fight.phase === 'turn' && action === 'melee:attack') {
    if (fight.fighters.player.weapon.ranged) {
      throw new Error('Ranged combat is unavailable. Equip a melee weapon or switch to Unarmed.');
    }
    fight = beginAttack(fight, npcDefense(fight));
  } else if (fight.phase === 'defend') {
    const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon);
    const selected = action === 'melee:defend'
      ? available.find((defense) => defense === defaultDefense) ?? available[0]
      : available.find((defense) => action === 'melee:' + defense);
    if (!selected && action !== 'melee:defend') return;
    defaultDefense = selected ?? defaultDefense;
    fight = beginAttack(fight, selected);
  } else return;
  return { session: { ...session, defaultDefense,
    character: { ...session.character, fields: { ...session.character.fields,
      health: fight.fighters.player.health } },
    scenes: { ...session.scenes, [scene.locationId]: { ...nextScene, melee: fight,
      log: [...(scene.log ?? []), ...lines] } },
  }, lines, continuation, immunityMessage };
}
