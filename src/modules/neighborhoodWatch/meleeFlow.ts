import { activeTraumas, addTrauma, traumaDefinition, traumaFields, traumaTotal } from './traumas';
import { encounterEnded, isProtectedChild } from './encounterInteractions';
import { wornImmunities } from './wornProtection';
import { availableCover } from './cover';
import { changeInventory } from './capacity';
import { chamberShot, equippedWeapon, firingIssue, weaponEquipPrefix } from './weaponEquipment';
import { hasCreationTrait } from './creationTraits';
import { phobiaAgainst } from './phobias';
import type { ModuleRequest } from '../../engine/moduleRequests';
import { beginAttack, naturalTenDamageMessage, defenses, playerAttackPhrase, sceneAdversary, hitTarget, incomingAttackAnnouncement, incomingAttackOutcome, npcDefense, opponent,
  resolveIncomingAttack,
  migrateFight, mugger, rollFight, scarecrow, startFight, type CombatResult, type Fighter, type Fight, type Side } from './melee';
import { characterFields, type NeighborhoodWatchScene, type NeighborhoodWatchState, type SceneLogEntry } from './state';

/** Determines whether the current scene is in a melee fight. */
export function inMelee(scene?: NeighborhoodWatchScene): boolean {
  return Boolean(scene?.melee && scene.melee.phase !== 'finished' &&
    !isProtectedChild(scene) && !encounterEnded(scene));
}

/** Synchronizes older saves whose sheet and combat weapon differ, between attacks only. */
function syncPlayerWeapon(session: NeighborhoodWatchState, fight: Fight): Fight {
  if (fight.phase !== 'turn' || fight.acting !== 'player') return fight;
  const weapon = equippedWeapon(session);
  const player = fight.fighters.player;
  if (player.weapon.catalogId === weapon.catalogId && player.weapon.name === weapon.name &&
      player.weapon.ammunitionId === weapon.ammunitionId &&
      player.weapon.ranged === weapon.ranged) return fight;
  return { ...fight, fighters: { ...fight.fighters, player: { ...player, weapon } } };
}

/** Upgrades damage traits in saved fights while preserving pending rolls and turn state. */
export function migrateSavedMelee(session: NeighborhoodWatchState): NeighborhoodWatchState {
  let scenes = session.scenes;
  for (const scene of Object.values(session.scenes ?? {})) {
    if (!scene?.melee) continue;
    if (isProtectedChild(scene)) {
      scenes = { ...scenes, [scene.locationId]: { ...scene, melee: undefined,
        encounter: scene.encounter ?? { kind: 'npc', id: 'lost-child', statBlockId: 'lost-child' },
        fleeAttempt: undefined, openingStealth: undefined } };
      continue;
    }
    let melee = syncPlayerWeapon(session, migrateFight(scene.melee));
    const player = melee.fighters.player;
    if (inMelee(scene) && player.weapon.name === 'Macaronico' && session.equippedWeaponStack?.itemId === 'cheap-katana') {
      melee = { ...melee, fighters: { ...melee.fighters,
        player: { ...player, weapon: equippedWeapon(session) } } };
    }
    const enemy = melee.fighters.enemy;
    if (scene.encounter?.statBlockId === 'road-gator' && enemy.name === 'Road Gator') {
      melee = { ...melee, fighters: { ...melee.fighters, enemy: { ...enemy, name: 'Sewer Gator' } } };
    }
    if (scene.encounter?.statBlockId === scarecrow.id && enemy.immunity?.includes('blunt')) {
      melee = { ...melee, fighters: { ...melee.fighters,
        enemy: { ...enemy, immunity: enemy.immunity.filter((type) => type !== 'blunt') } } };
    }
    // Older saves could pause for a defense before the incoming attack was rolled.
    const needsAttack = melee.phase === 'defend' && !melee.incomingAttack;
    if (needsAttack) melee = beginAttack(melee);
    const encounter = scene.encounter?.statBlockId === 'mugger' && (scene.spawnSequence ?? 0) > 0
      ? { ...scene.encounter, statBlockId: 'test-mugger' } : scene.encounter;
    if (melee !== scene.melee || encounter !== scene.encounter) scenes = { ...scenes, [scene.locationId]: {
      ...scene, melee, encounter,
      ...(needsAttack ? { log: [...(scene.log ?? []), incomingAttackAnnouncement(melee)] } : {}),
    } };
  }
  return scenes === session.scenes ? session : { ...session, scenes };
}

const debugSpawn = import.meta.env.MODE === 'test' || import.meta.env.VITE_SIFU_DEBUG_SPAWN === '1';

/** Reads a persisted defeat both in current and older snapshots. */
export function isDefeated(scene?: NeighborhoodWatchScene): boolean {
  return scene?.melee?.phase === 'finished' && scene.melee.fighters.enemy.health === 0;
}

/** Reads only saved, unclaimed drops belonging to the present adversary. */
export function encounterLoot(scene: NeighborhoodWatchScene) {
  const prefix = scene.locationId + ':defeat:' + (scene.spawnSequence ?? 0) + ':';
  return isDefeated(scene) ? (scene.visibleGear ?? []).filter(({ id }) => id.startsWith(prefix)) : [];
}

const spawnOptions = [
  { id: 'ambush-opponent', label: 'Ambush Opponent', surprised: 'enemy' },
  { id: 'ambush-character', label: 'Ambush Character', surprised: 'player' },
  { id: 'opponent', label: 'Spawn Opponent', surprised: undefined },
] as const satisfies readonly { id: string; label: string; surprised?: Side }[];

/** Offers a fresh set of Spawn choices for the current scene. */
function spawnMenu(scene: NeighborhoodWatchScene): ModuleRequest {
  const prefix = `melee:spawn:${scene.locationId}:${scene.spawnSequence ?? 0}`;
  return { type: 'offerAction', actionId: prefix, label: 'Spawn', dashboardIcon: '⚗',
    choices: spawnOptions.map(({ id, label }) => ({ actionId: `${prefix}:${id}`, label })) };
}

/** Presents melee choices or asks the shared dice UI for the next die. */
export function meleeControls(session: NeighborhoodWatchState, scene?: NeighborhoodWatchScene,
  continuation = false): readonly ModuleRequest[] {
  if (!scene || isProtectedChild(scene) || encounterEnded(scene)) return [];
  const fight = scene.melee;
  const offer = (actionId: string, label: string): ModuleRequest =>
    ({ type: 'offerAction', actionId: 'melee:' + actionId, label,
      ...(actionId === 'start' ? { placement: 'encounter', actionSymbol: 'combat' } : {}) });
  const adversary = sceneAdversary(scene.encounter);
  if (!fight || fight.phase === 'finished') return session.character.fields.health > 0 ? [
    ...(fight?.escaped && fight.fighters.enemy.health > 0
      ? [offer('start', 'Attack ' + fight.fighters.enemy.name)]
      : adversary && !fight ? [offer('start', 'Fight ' + (adversary === scarecrow ? 'Scarecrow' : adversary.name))] : []),
    ...(debugSpawn && (!fight?.escaped || fight.fighters.enemy.health <= 0) ? [spawnMenu(scene)] : []),
  ] : [];
  if (fight.phase === 'turn') {
    const weapon = fight.fighters.player.weapon;
    const issue = firingIssue(session, weapon);
    return [{ type: 'offerAction', actionId: 'melee:attack', startsRoll: !issue,
      label: !issue ? 'Attack!'
        : weapon.ammunitionId ? (session.equippedWeaponStack?.customName ?? 'Pistol') + ' — Out of Ammo'
          : 'Firing Unavailable' }];
  }
  if (fight.phase === 'defend') {
    const cover = availableCover(scene.cover, 'player');
    return defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover).map((defense) => {
      const label = defense === 'Cover' && cover
        ? 'Take Cover: ' + cover.name + ' (resistance ' + cover.resistance + ')'
        : defense === 'Dodge' ? 'Dodge' : 'Use ' + defense;
      return offer(defense, label + ' (TN ' + hitTarget(fight.fighters.player, defense) + ')');
    });
  }
  const side = fight.phase === 'absorb' ? opponent(fight.acting) : fight.acting;
  const label = fight.phase === 'absorb' ? fight.defense === 'Block' ? 'Roll Block' : 'Roll Toughness'
    : fight.phase === 'initiative' ? 'Roll for Initiative'
      : fight.phase === 'damage' ? 'Roll Damage' : 'Roll to Attack';
  return [{ type: 'requestRoll', actionId: 'melee:roll', diceExpression: '1d10', mode: 'required',
    ...(side === 'enemy' ? { owner: 'adversary' as const } : {}),
    continuation, label }];
}

/** Reads the announcement for a hostile opponent the player can still avoid. */
export function openingAnnouncement(scene?: NeighborhoodWatchScene): string | undefined {
  if (!scene?.encounter?.opening || scene.hiddenFromEncounter || isProtectedChild(scene) || encounterEnded(scene)) return undefined;
  const fight = scene.melee;
  if (fight && (fight.phase !== 'finished' || !fight.escaped || fight.fighters.enemy.health <= 0)) return undefined;
  return scene.encounter.opening;
}

/** Supplies stage text without introducing a second set of combat actions. */
export function meleeScenePrompt(scene?: NeighborhoodWatchScene) {
  const fight = scene?.melee;
  if (!fight || !inMelee(scene)) return undefined;
  const target = hitTarget(fight.fighters.enemy, fight.defense, 'enemy');
  if (fight.phase === 'turn') {
    const player = fight.fighters.player;
    return { title: 'It’s your turn!', unavailableActions: ['Stealth'],
      facts: ['Health: ' + player.health, 'Weapon: ' + (player.weapon.catalogId ? player.weapon.name : 'Fists'), 'Hit TN ' + target],
      actionRows: [['melee:attack', 'melee:equip', 'melee:inventory'], ['melee:flee', 'Stealth']] };
  }
  if (fight.phase === 'initiative') return { title: fight.surprised === 'player'
    ? 'You are ambushed by ' + fight.fighters.enemy.name + '!' : 'Roll for Initiative' };
  if (fight.acting === 'player') {
    const attack = playerAttackPhrase(fight.fighters.player.weapon);
    return fight.phase === 'attack' ? { title: attack + '…', detail: 'Hit TN ' + target }
      : { title: attack + '… hit!', ...(fight.naturalTenHit ? { detail: naturalTenDamageMessage } : {}) };
  }
  const announcement = incomingAttackAnnouncement(fight);
  if (fight.defense === 'Block' && (fight.phase === 'damage' || fight.phase === 'absorb')) {
    return { title: announcement, detail: 'Resolving your block…', backgroundRoll: true };
  }
  if (fight.phase === 'damage' || fight.phase === 'absorb') {
    return { title: 'Hit!', detail: incomingAttackOutcome(fight, true) };
  }
  return { title: announcement };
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
    martialArtist: hasCreationTrait(session, 'boons', 'martial-artist') || undefined,
    masterMartialArtist: hasCreationTrait(session, 'boons', 'master-martial-artist') || undefined,
    skills: Object.fromEntries(fields.skills.flatMap((entry) => typeof entry === 'string'
      ? [] : [[entry.id.toLowerCase(), entry.rating]])),
    wornImmunities: session.capacityGear?.ears ? wornImmunities(session) : undefined,
    traumaAttackPenalty: traumaTotal(fields, 'attackPenalty'),
    traumaDefensePenalty: traumaTotal(fields, 'defensePenalty'),
    stunned: activeTraumas(fields).some((entry) => !entry.stunSpent && traumaDefinition(entry.kind).stun),
    roomToEvade: true };
}

/** Applies one valid combat choice or one completed die to the saved combat state. */
export function meleeStep(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  action: string, face?: number): { session: NeighborhoodWatchState; lines: readonly string[];
    continuation?: boolean; result?: CombatResult; immunityMessage?: string; feedback?: string; highlight?: SceneLogEntry } | undefined {
  if (isProtectedChild(scene) || encounterEnded(scene)) return undefined;
  let fight: Fight | undefined = scene.melee;
  let defaultDefense = session.defaultDefense;
  let lines: readonly string[];
  let continuation: boolean | undefined;
  let result: CombatResult | undefined;
  let immunityMessage: string | undefined;
  let feedback: string | undefined;
  let highlight: SceneLogEntry | undefined;
  let nextScene = scene;
  let coverWear: string | undefined;
  let wound: ReturnType<typeof rollFight>['wound'];
  if (action.startsWith('melee:spawn:')) {
    if (!debugSpawn || inMelee(scene) || (fight?.escaped && fight.fighters.enemy.health > 0) ||
        session.character.fields.health <= 0) return;
    const sequence = scene.spawnSequence ?? 0;
    const choice = spawnOptions.find(({ id }) =>
      action === `melee:spawn:${scene.locationId}:${sequence}:${id}`);
    if (!choice) return;
    fight = startFight(playerFighter(session, choice.surprised === 'player'), mugger, choice.surprised);
    nextScene = { ...scene, spawnSequence: sequence + 1, encounter: {
      id: mugger.id, statBlockId: 'test-mugger', kind: mugger.kind,
    } };
    lines = [choice.surprised === 'player' ? 'You are ambushed by ' + mugger.name + '!'
      : mugger.name + ' appears. Roll initiative.'];
  } else if (!fight || fight.phase === 'finished') {
    const enemy = fight ? fight.escaped && fight.fighters.enemy.health > 0 ? fight.fighters.enemy : undefined
      : sceneAdversary(scene.encounter);
    if (action !== 'melee:start' || !enemy || session.character.fields.health <= 0) return;
    fight = startFight(playerFighter(session), enemy);
    if (scene.melee?.woundInflicted) fight = { ...fight, woundInflicted: true };
    lines = [enemy.name + ' is ready to fight. Roll initiative.'];
  } else if (action === 'melee:roll' && face !== undefined &&
      ['initiative', 'attack', 'damage', 'absorb'].includes(fight.phase)) {
    const rolled = rollFight(fight, face, scene.cover);
    ({ fight, lines, continuation, immunityMessage, coverWear, result, wound } = rolled);
    if (fight.phase === 'defend') {
      const cover = availableCover(scene.cover, 'player');
      const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover);
      // Offer the situational cover choice even when a normal defense is preferred.
      const preferred = !available.includes('Cover') &&
        available.find((defense) => defense === session.defaultDefense);
      if (preferred || available.length === 0) {
        const resolved = resolveIncomingAttack(fight, preferred || undefined, cover);
        ({ fight, immunityMessage, coverWear, result, wound } = resolved);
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
    fight = beginAttack({ ...fight, fighters: { ...fight.fighters,
      player: { ...fight.fighters.player,
        phobiaAttackPenalty: phobiaAgainst(session, fight.fighters.enemy) ? 2 : undefined },
    } }, npcDefense(fight, cover), cover);
    lines = [weapon.ranged ? name + ' fires ' + weapon.name + ' at ' + fight.fighters.enemy.name + '.'
      : playerAttackPhrase(weapon) + '.'];
  } else if (fight.phase === 'defend') {
    const cover = availableCover(scene.cover, 'player');
    const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover);
    const selected = available.find((defense) => action === 'melee:' + defense);
    if (!selected) return;
    if (selected !== 'Cover') defaultDefense = selected;
    ({ fight, lines, immunityMessage, coverWear, result, wound } = resolveIncomingAttack(fight, selected, cover));
  } else return;
  if (coverWear && nextScene.cover) {
    nextScene = { ...nextScene, cover: nextScene.cover.map((object) => object.id === coverWear
      ? { ...object, resistance: object.resistance - 1 } : object) };
  }
  const defeated = scene.melee && scene.melee.phase !== 'finished' && scene.melee.fighters.enemy.health > 0 &&
    fight.phase === 'finished' && fight.fighters.enemy.health === 0;
  const profile = defeated ? sceneAdversary(scene.encounter) : undefined;
  const xp = defeated ? (fight.fighters.enemy.xp ?? profile?.xp ?? 0) : 0;
  if (xp > 0) lines = [...lines, 'You gained ' + xp + ' XP.'];
  if (defeated && !profile?.drops?.length) {
    lines = [...lines, 'There is no loot.'];
    if (result) result = { ...result, detail: [result.detail, 'There is no loot.'].filter(Boolean).join(' ') };
  }
  if (profile?.drops?.length) {
    const loot = profile.drops.map(({ itemId, quantity, maximum }, index) => ({
      id: scene.locationId + ':defeat:' + (scene.spawnSequence ?? 0) + ':' + index,
      gearId: itemId, quantity: maximum ? quantity + Math.floor(Math.random() * (maximum - quantity + 1)) : quantity,
    }));
    nextScene = { ...nextScene, visibleGear: [...(nextScene.visibleGear ?? []), ...loot] };
  }
  if (wound) {
    session = addTrauma(session, wound.kind, wound.source, wound.kind === 'jaw' ? 'jaw' : undefined);
    if (wound.poison) session = addTrauma(session, 'poisoning', wound.source);
  }
  const fields = session.character.fields;
  const spentStun = lines.includes('Stun costs you your turn.');
  const updatedFields = spentStun ? traumaFields(fields, activeTraumas(fields).map((entry) =>
    traumaDefinition(entry.kind).stun ? { ...entry, stunSpent: true } : entry)) : fields;
  const player = fight.fighters.player;
  fight = syncPlayerWeapon(session, { ...fight, fighters: { ...fight.fighters, player: { ...player,
    traumaAttackPenalty: traumaTotal(updatedFields, 'attackPenalty'),
    traumaDefensePenalty: traumaTotal(updatedFields, 'defensePenalty'),
  } } });
  return { session: { ...session, defaultDefense,
    character: { ...session.character, fields: { ...updatedFields,
      health: fight.fighters.player.health, ...(xp > 0 ? { xp: (session.character.fields.xp ?? 0) + xp } : {}) } },
    scenes: { ...session.scenes, [scene.locationId]: { ...nextScene, melee: fight,
      log: [...(scene.log ?? []), ...lines,
        ...(highlight ? [highlight] : [])] } },
  }, lines, continuation, result, immunityMessage, feedback, highlight };
}
