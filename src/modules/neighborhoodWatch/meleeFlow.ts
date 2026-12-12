import type { ModuleRequest } from '../../engine/moduleRequests';
import { beginAttack, defenses, fists, hitTarget, kitchenKnife, macaronico, npcDefense, opponent,
  rollBonus, rollFight, scarecrow, startFight, type Fighter, type Fight } from './melee';
import { characterFields, type NeighborhoodWatchScene, type NeighborhoodWatchState } from './state';

/** Determines whether the current scene is in a melee fight. */
export function inMelee(scene?: NeighborhoodWatchScene): boolean {
  return Boolean(scene?.melee && scene.melee.phase !== 'finished');
}

/** Presents melee choices or asks the shared dice UI for the next die. */
export function meleeControls(session: NeighborhoodWatchState, scene?: NeighborhoodWatchScene,
  continuation = false): readonly ModuleRequest[] {
  if (!scene) return [];
  const fight = scene.melee;
  const offer = (actionId: string, label: string): ModuleRequest =>
    ({ type: 'offerAction', actionId: 'melee:' + actionId, label });
  if (!fight) return scene.encounter?.statBlockId === 'scarecrow' && session.character.fields.health > 0
    ? [offer('start', 'Fight Scarecrow')] : [];
  if (fight.phase === 'finished') return [];
  if (fight.phase === 'turn') return [offer('attack', `Attack with ${fight.fighters.player.weapon.name}`)];
  if (fight.phase === 'defend') {
    const available = defenses(fight.fighters.player, fight.fighters.enemy.weapon);
    const preferred = available.find((defense) => defense === session.defaultDefense) ?? available[0];
    return [
      offer('defend', preferred ? `Use ${preferred} (TN ${hitTarget(fight.fighters.player, preferred)})` : 'Use base defense'),
      ...available.filter((defense) => defense !== preferred).map((defense) =>
        offer(defense, `Switch to ${defense} (TN ${hitTarget(fight.fighters.player, defense)})`)),
    ];
  }
  const side = fight.phase === 'absorb' ? opponent(fight.acting) : fight.acting;
  const stage = fight.phase === 'absorb' ? fight.defense === 'Block' ? 'Block' : 'Toughness' : fight.phase;
  return [{ type: 'requestRoll', actionId: 'melee:roll', diceExpression: '1d10', mode: 'required',
    continuation, label: `Roll ${continuation ? 'another d10' : '1d10'}: ${fight.fighters[side].name} ${stage} (${rollBonus(fight) >= 0 ? '+' : ''}${rollBonus(fight)})` }];
}

/** Builds the player combatant using the character sheet and carried melee gear. */
function playerFighter(session: NeighborhoodWatchState): Fighter {
  const { character, inventory } = session;
  const fields = characterFields(character.fields);
  const weapon = inventory.some(({ itemId }) => itemId === 'macaronico') ? macaronico
    : inventory.some(({ itemId }) => itemId === 'kitchen-knife') ? kitchenKnife : fists;
  const immunity = (['slashing', 'piercing', 'blunt', 'fire'] as const).filter((type) =>
    fields.boons.some((boon) => (typeof boon === 'string' ? boon : boon.id) === 'immunity:' + type));
  const vulnerability = (['slashing', 'piercing', 'blunt', 'fire'] as const).filter((type) =>
    fields.banes.some((bane) => (typeof bane === 'string' ? bane : bane.id) === 'vulnerability:' + type));
  return { name: character.name ?? 'Player', health: fields.health, reaction: fields.reaction,
    dexterity: fields.dexterity, strength: fields.strength, toughness: fields.toughness, weapon,
    skills: Object.fromEntries(fields.skills.flatMap((entry) => typeof entry === 'string'
      ? [] : [[entry.id.toLowerCase(), entry.rating]])),
    roomToEvade: true, immunity, vulnerability };
}

/** Applies one valid combat choice or one completed die to the saved combat state. */
export function meleeStep(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  action: string, face?: number): { session: NeighborhoodWatchState; lines: readonly string[];
    continuation?: boolean } | undefined {
  let fight: Fight | undefined = scene.melee;
  let defaultDefense = session.defaultDefense;
  let lines: readonly string[] = [];
  let continuation: boolean | undefined;
  if (!fight) {
    if (action !== 'melee:start' || scene.encounter?.statBlockId !== 'scarecrow' ||
        session.character.fields.health <= 0) return;
    fight = startFight(playerFighter(session), scarecrow);
    lines = ['Melee begins. Roll initiative.'];
  } else if (action === 'melee:roll' && face !== undefined &&
      ['initiative', 'attack', 'damage', 'absorb'].includes(fight.phase)) {
    ({ fight, lines, continuation } = rollFight(fight, face));
  } else if (fight.phase === 'turn' && action === 'melee:attack') {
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
    scenes: { ...session.scenes, [scene.locationId]: { ...scene, melee: fight,
      log: [...(scene.log ?? []), ...lines] } },
  }, lines, continuation };
}
