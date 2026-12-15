import { availableCover } from './cover';
import { changeInventory } from './capacity';
import { chamberShot, equippedWeapon, firingIssue, weaponEquipPrefix } from './weaponEquipment';
import { hasCreationTrait } from './creationTraits';
import type { ModuleRequest } from '../../engine/moduleRequests';
import { beginAttack, defenses, hitTarget, incomingAttackAnnouncement, npcDefense, opponent,
  resolveIncomingAttack,
  migrateFight, rollBonus, rollFight, scarecrow, startFight, type Fighter, type Fight, type Side } from './melee';
import { characterFields, type NeighborhoodWatchScene, type NeighborhoodWatchState, type SceneLogEntry } from './state';

/** Determines whether the current scene is in a melee fight. */
export function inMelee(scene?: NeighborhoodWatchScene): boolean {
  return Boolean(scene?.melee && scene.melee.phase !== 'finished');
}

/** Synchronizes older saves whose sheet and combat weapon differ, between attacks only. */
function syncPlayerWeapon(session: NeighborhoodWatchState, fight: Fight): Fight {
  if (fight.phase !== 'turn' || fight.acting !== 'player') return fight;
  const weapon = equippedWeapon(session);
  const player = fight.fighters.player;
  if (player.weapon.name === weapon.name && player.weapon.ammunitionId === weapon.ammunitionId &&
      player.weapon.ranged === weapon.ranged) return fight;
  return { ...fight, fighters: { ...fight.fighters, player: { ...player, weapon } } };
}

/** Upgrades damage traits in saved fights while preserving pending rolls and turn state. */
export function migrateSavedMelee(session: NeighborhoodWatchState): NeighborhoodWatchState {
  let scenes = session.scenes;
  for (const scene of Object.values(session.scenes ?? {})) {
    if (!scene?.melee) continue;
    let melee = syncPlayerWeapon(session, migrateFight(scene.melee));
    const enemy = melee.fighters.enemy;
    if (scene.encounter?.statBlockId === scarecrow.id && enemy.immunity?.includes('blunt')) {
      melee = { ...melee, fighters: { ...melee.fighters,
        enemy: { ...enemy, immunity: enemy.immunity.filter((type) => type !== 'blunt') } } };
    }
    // Older saves could pause for a defense before the incoming attack was rolled.
    const needsAttack = melee.phase === 'defend' && !melee.incomingAttack;
    if (needsAttack) melee = beginAttack(melee);
    if (melee !== scene.melee) scenes = { ...scenes, [scene.locationId]: {
      ...scene, melee,
      ...(needsAttack ? { log: [...(scene.log ?? []), incomingAttackAnnouncement(melee)] } : {}),
    } };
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
  if (fight.phase === 'turn') {
    const weapon = fight.fighters.player.weapon;
    const issue = firingIssue(session, weapon);
    return [{ type: 'offerAction', actionId: 'melee:attack', startsRoll: !issue,
      label: !issue ? 'Attack with ' + weapon.name
        : weapon.ammunitionId ? 'Pistol — Out of Ammo' : 'Firing unavailable: ' + weapon.name }];
  }
  if (fight.phase === 'defend') {
    const cover = availableCover(scene.cover, 'player');
    return defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover).map((defense) => {
      const label = defense === 'Cover' && cover
        ? 'Take Cover: ' + cover.name + ' (resistance ' + cover.resistance + ')'
        : 'Use ' + defense;
      return offer(defense, label + ' (TN ' + hitTarget(fight.fighters.player, defense) + ')');
    });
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
    continuation?: boolean; immunityMessage?: string; feedback?: string; highlight?: SceneLogEntry } | undefined {
  let fight: Fight | undefined = scene.melee;
  let defaultDefense = session.defaultDefense;
  let lines: readonly string[] = [];
  let continuation: boolean | undefined;
  let immunityMessage: string | undefined;
  let feedback: string | undefined;
  let highlight: SceneLogEntry | undefined;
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
    const result = rollFight(fight, face, scene.cover);
    ({ fight, lines, continuation, immunityMessage } = result);
    if (result.coverWear && scene.cover) {
      nextScene = { ...scene, cover: scene.cover.map((object) => object.id === result.coverWear
        ? { ...object, resistance: object.resistance - 1 } : object) };
    }
    if (fight.phase === 'defend') {
      const cover = availableCover(scene.cover, 'player');
      const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover);
      // Offer the situational cover choice even when a normal defense is preferred.
      const preferred = !available.includes('Cover') &&
        available.find((defense) => defense === session.defaultDefense);
      if (preferred || available.length === 0) {
        const resolved = resolveIncomingAttack(fight, preferred || undefined, cover);
        fight = resolved.fight;
        lines = [...lines, ...resolved.lines];
      }
    }
  } else if (action.startsWith(weaponEquipPrefix) || action.startsWith('melee:equip:')) {
    if (fight.phase !== 'turn' || fight.acting !== 'player') {
      throw new Error('You can switch weapons when it is your turn to choose an action.');
    }
    // Accept action IDs from snapshots made before both views shared the same command.
    const equipAction = action.startsWith(weaponEquipPrefix) ? action
      : weaponEquipPrefix + action.slice('melee:equip:'.length);
    session = changeInventory(session, equipAction);
    lines = ['Equipped ' + equippedWeapon(session).name + '.'];
  } else if (fight.phase === 'turn' && action === 'melee:attack') {
    const { name, weapon } = fight.fighters.player;
    const issue = firingIssue(session, weapon);
    if (issue) return { session, lines: [], feedback: weapon.ammunitionId
      ? 'Your pistol clicks empty. Switch weapons!' : issue };
    session = chamberShot(session, weapon);
    if (weapon.ammunitionId && firingIssue(session, weapon)) {
      feedback = 'Your pistol is empty. Switch weapons!';
      highlight = { text: feedback, emphasis: 'highlight' };
    }
    const cover = availableCover(scene.cover, 'enemy');
    fight = beginAttack(fight, npcDefense(fight, cover), cover);
    if (weapon.ranged) lines = [name + ' fires ' + weapon.name + ' at ' + fight.fighters.enemy.name + '.'];
  } else if (fight.phase === 'defend') {
    const cover = availableCover(scene.cover, 'player');
    const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover);
    const selected = available.find((defense) => action === 'melee:' + defense);
    if (!selected) return;
    if (selected !== 'Cover') defaultDefense = selected;
    ({ fight, lines } = resolveIncomingAttack(fight, selected, cover));
  } else return;
  fight = syncPlayerWeapon(session, fight);
  return { session: { ...session, defaultDefense,
    character: { ...session.character, fields: { ...session.character.fields,
      health: fight.fighters.player.health } },
    scenes: { ...session.scenes, [scene.locationId]: { ...nextScene, melee: fight,
      log: [...(scene.log ?? []), ...lines,
        ...(highlight ? [highlight] : [])] } },
  }, lines, continuation, immunityMessage, feedback, highlight };
}
