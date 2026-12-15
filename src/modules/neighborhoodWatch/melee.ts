import scarecrowImage from './scarecrow.webp';
import { explodingTotal } from './savingThrows';
import type { Adversary } from '../../engine/character';
import { neighborhoodTags as tags } from './tags';

export const defenseBaseline = 5;
export type DamageType = 'slashing' | 'piercing' | 'blunt' | 'fire';
export type Defense = 'Dodge' | 'Parry' | 'Block';
export type Side = 'player' | 'enemy';
export type Phase = 'initiative' | 'turn' | 'defend' | 'attack' | 'damage' | 'absorb' | 'finished';

export type Weapon = {
  readonly name: string;
  readonly skill: string;
  readonly damage: number;
  readonly type: DamageType;
  readonly ranged?: boolean;
  readonly parry?: boolean;
  readonly block?: boolean;
  readonly canBeParried: boolean;
};

export type Fighter = {
  readonly name: string;
  readonly health: number;
  readonly reaction: number;
  readonly initiativeModifier?: number;
  readonly dexterity: number;
  readonly strength: number;
  readonly toughness: number;
  readonly skills: Readonly<Record<string, number>>;
  readonly weapon: Weapon;
  readonly roomToEvade: boolean;
  readonly resistances?: Readonly<Partial<Record<DamageType, number>>>;
  readonly immunity?: readonly DamageType[];
  readonly vulnerability?: readonly DamageType[];
  readonly modifier?: number;
};

/** Neighborhood Watch's authored adversary combat data. */
export type AdversaryStatBlock = Adversary & Fighter & {
  readonly personality: string;
  readonly weapons: readonly Weapon[];
  readonly loot: readonly string[];
};

export type Fight = {
  readonly phase: Phase;
  readonly fighters: Readonly<Record<Side, Fighter>>;
  readonly initiative: Partial<Record<Side, number>>;
  readonly order?: readonly [Side, Side];
  readonly round?: number;
  readonly surprised?: Side;
  readonly acting: Side;
  readonly dice: readonly number[];
  readonly defense?: Defense;
  readonly incomingAttack?: { readonly total: number; readonly dice: readonly number[] };
  readonly remaining?: number;
  readonly escaped?: boolean;
};

export const fists: Weapon = { name: 'fists', skill: 'unarmed', damage: 0, type: 'blunt', canBeParried: true };
export const macaronico: Weapon = { name: 'Macaronico', skill: 'swords', damage: 2, type: 'slashing',
  parry: true, block: true, canBeParried: true };
export const kitchenKnife: Weapon = { name: 'kitchen knife', skill: 'knives', damage: 1, type: 'piercing',
  parry: true, canBeParried: true };
const scarecrowPortrait = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="180" viewBox="0 0 160 180">' +
  '<image width="160" height="180" href="' + scarecrowImage + '" /></svg>',
);

const sickle: Weapon = {
  name: 'Sickle', skill: 'blades', damage: 1, type: 'slashing', parry: true, canBeParried: true,
};

const damageTypes = ['slashing', 'piercing', 'blunt', 'fire'] as const;

/** Rejects damage traits that conflict with vulnerability or have invalid reduction values. */
function validateDamageTraits(fighter: Fighter): void {
  for (const [type, rating] of Object.entries(fighter.resistances ?? {})) {
    if (!damageTypes.some((known) => known === type) || !Number.isSafeInteger(rating) || rating < 0) {
      throw new TypeError(`Invalid resistance: ${type}.`);
    }
  }
  for (const type of fighter.vulnerability ?? []) {
    if (Object.hasOwn(fighter.resistances ?? {}, type) || fighter.immunity?.includes(type)) {
      throw new TypeError(`Vulnerability to ${type} conflicts with resistance or immunity.`);
    }
  }
}

/** Validates an authored adversary before it can be used in combat. */
export function defineAdversary(definition: AdversaryStatBlock): AdversaryStatBlock {
  if (typeof definition.description !== 'string' || Array.from(definition.description).length > 255) {
    throw new TypeError('Adversary description must be a string of at most 255 characters.');
  }
  validateDamageTraits(definition);
  return definition;
}

export const scarecrow = defineAdversary({
  id: 'scarecrow', kind: 'monster', name: 'Possessed Scarecrow',
  description: 'A vaguely humanoid figure wearing ragged but sturdy clothes. His head is a carved pumpkin with blazing eyes. It is stuffed with straw and armed with a sickle.',
  icon: '🌾', image: scarecrowPortrait,
  health: 15, strength: 2, dexterity: 3, reaction: 2, toughness: 2,
  skills: { blades: 2, dodge: 1 },
  weapon: sickle, weapons: [sickle], loot: [],
  tags: [tags.evil, tags.animated, tags.magical, tags.flammable],
  personality: 'joking, murderous, unafraid',
  roomToEvade: true, vulnerability: ['fire'],
  resistances: { slashing: 4, piercing: 4 },
});

/** Moves legacy resistance skill entries into the dedicated field, preserving explicit ratings. */
function migrateFighter(fighter: Fighter): Fighter {
  const legacy = damageTypes.filter((type) => Object.hasOwn(fighter.skills, 'resistance:' + type));
  if (!legacy.length) return fighter;
  const skills = { ...fighter.skills };
  const resistances = { ...fighter.resistances };
  for (const type of legacy) {
    const key = 'resistance:' + type;
    if (!Object.hasOwn(resistances, type)) resistances[type] = skills[key];
    delete skills[key];
  }
  return { ...fighter, skills, resistances };
}

/** Upgrades a saved fight's data without changing Health, turns or pending dice. */
export function migrateFight(fight: Fight): Fight {
  const savedPlayer = fight.fighters.player;
  const migratedPlayer = migrateFighter(savedPlayer);
  const player = migratedPlayer.immunity || migratedPlayer.resistances || migratedPlayer.vulnerability
    ? { ...migratedPlayer, immunity: undefined, resistances: undefined, vulnerability: undefined }
    : migratedPlayer;
  const enemy = migrateFighter(fight.fighters.enemy);
  validateDamageTraits(enemy);
  return player === fight.fighters.player && enemy === fight.fighters.enemy ? fight
    : { ...fight, fighters: { player, enemy } };
}

/** Returns the opposing side. */
export function opponent(side: Side): Side {
  return side === 'player' ? 'enemy' : 'player';
}

/** Returns the bonus for a named skill, with zero for untrained fighters. */
function skill(fighter: Fighter, id: string): number {
  return Object.hasOwn(fighter.skills, id) ? fighter.skills[id] : 0;
}

/** Returns defenses supported by the room, gear and incoming attack. */
export function defenses(defender: Fighter, attack: Weapon): Defense[] {
  const choices: Defense[] = [];
  if (defender.roomToEvade) choices.push('Dodge');
  if (defender.weapon.parry && attack.canBeParried) choices.push('Parry');
  if (defender.weapon.block) choices.push('Block');
  return choices;
}

/** Calculates the fixed hit threshold for the chosen defense. */
export function hitTarget(defender: Fighter, defense?: Defense): number {
  return defenseBaseline + defender.dexterity + (defense === 'Dodge' ? skill(defender, 'dodge')
    : defense === 'Parry' ? skill(defender, defender.weapon.skill) : 0);
}

/** Calculates the fixed part of the current roll. */
export function rollBonus(fight: Fight): number {
  const attacker = fight.fighters[fight.acting];
  const defender = fight.fighters[opponent(fight.acting)];
  switch (fight.phase) {
    case 'initiative': return attacker.reaction + (attacker.initiativeModifier ?? 0);
    case 'attack': return attacker.dexterity + skill(attacker, attacker.weapon.skill) + modifier(attacker);
    case 'damage': return attacker.strength + attacker.weapon.damage;
    case 'absorb': return fight.defense === 'Block' ? defender.strength + skill(defender, defender.weapon.skill)
      : defender.toughness + skill(defender, 'absorption:' + attacker.weapon.type) + modifier(defender);
    default: throw new Error('Combat is not awaiting a die.');
  }
}

/** Validates a fighter's situational modifier. */
function modifier(fighter: Fighter): number {
  const value = fighter.modifier ?? 0;
  if (!Number.isInteger(value) || value < -2 || value > 2) throw new RangeError('Invalid melee modifier.');
  return value;
}

/** Creates a melee fight awaiting the first initiative die. */
export function startFight(player: Fighter, enemy: Fighter, surprised?: Side): Fight {
  return migrateFight({ phase: 'initiative', fighters: { player, enemy }, initiative: {},
    acting: 'player', dice: [], round: 1, ...(surprised ? { surprised } : {}) });
}

/** Clears the previous attack and starts the next combatant’s turn. */
function turn(fight: Fight, acting: Side): Fight {
  return { ...fight, acting, phase: acting === 'player' ? 'turn' : 'attack',
    dice: [], remaining: undefined, defense: undefined, incomingAttack: undefined };
}

/** Announces the committed enemy attack before the dice UI receives its prompt. */
export function incomingAttackAnnouncement(fight: Fight): string {
  const { name, weapon } = fight.fighters.enemy;
  return 'The ' + name + ' attacks you with its ' + weapon.name.toLowerCase() + '.';
}

/** Enters the next initiative slot, skipping only the surprised side's first-round turn. */
function enterTurn(fight: Fight, index: number, round: number, lines: readonly string[]): Step {
  const roundLines = fight.phase === 'initiative' || round !== fight.round
    ? [...lines, 'Round: ' + round] : lines;
  const order = fight.order ?? ['player', 'enemy'];
  const acting = order[index];
  if (round === 1 && acting === fight.surprised) {
    const message = `${fight.fighters[acting].name} is surprised and skips the round one turn.`;
    return enterTurn(turn({ ...fight, round }, acting), 1 - index, index === 1 ? 2 : 1,
      [...roundLines, message]);
  }
  const next = turn({ ...fight, round }, acting);
  return { fight: next, lines: acting === 'enemy'
    ? [...roundLines, incomingAttackAnnouncement(next)] : roundLines };
}

/** Advances after a completed attack in the original initiative order. */
export function advanceTurn(fight: Fight, lines: readonly string[]): Step {
  const order = fight.order ?? ['player', 'enemy'];
  const last = fight.acting === order[1];
  return enterTurn(fight, last ? 0 : 1, (fight.round ?? 1) + (last ? 1 : 0), lines);
}

/** Starts the chosen attack with an available defense fixed before rolling. */
export function beginAttack(fight: Fight, defense?: Defense): Fight {
  return { ...fight, phase: 'attack', defense, dice: [] };
}

/** Chooses an NPC's most difficult available defense to hit. */
export function npcDefense(fight: Fight): Defense | undefined {
  const enemy = fight.fighters.enemy;
  return defenses(enemy, fight.fighters.player.weapon)
    .sort((first, second) => hitTarget(enemy, second) - hitTarget(enemy, first))[0];
}

export type Step = { readonly fight: Fight; readonly lines: readonly string[]; readonly continuation?: boolean;
  readonly immunityMessage?: string };

/** Applies a single completed attack's damage and advances the saved turn. */
function finishAttack(fight: Fight, damage: number, lines: readonly string[]): Step {
  const side = opponent(fight.acting);
  const target = fight.fighters[side];
  const health = Math.max(0, target.health - damage);
  const updated = { ...fight, fighters: { ...fight.fighters, [side]: { ...target, health } } };
  const outcome = [...lines, `${target.name} loses ${target.health - health} Health (${health} remaining).`];
  return health === 0 ? { fight: { ...updated, phase: 'finished', dice: [] },
    lines: [...outcome, `${target.name} can no longer fight.`] } : advanceTurn(updated, outcome);
}

/** Compares a completed attack to its fixed defense target. */
function resolveHit(fight: Fight, total: number, math: string): Step {
  const attacker = fight.fighters[fight.acting];
  const defender = fight.fighters[opponent(fight.acting)];
  const tn = hitTarget(defender, fight.defense);
  const hit = total >= tn;
  const lines = [attacker.name + ' attacks with ' + attacker.weapon.name + ': ' + math +
    ' vs ' + (fight.defense ?? 'base defense') + ' TN ' + tn + '. ' + (hit ? 'Hit.' : 'Miss.')];
  return hit ? { fight: { ...fight, phase: 'damage' }, lines } : advanceTurn(fight, lines);
}

/** Resolves an incoming attack using its saved roll and a currently valid defense. */
export function resolveIncomingAttack(fight: Fight, defense?: Defense): Step {
  const attack = fight.incomingAttack;
  if (fight.phase !== 'defend' || fight.acting !== 'enemy' || !attack) {
    throw new Error('There is no completed incoming attack to defend against.');
  }
  const options = defenses(fight.fighters.player, fight.fighters.enemy.weapon);
  if (defense ? !options.includes(defense) : options.length > 0) {
    throw new Error('That defense is unavailable against this attack.');
  }
  const bonus = rollBonus({ ...fight, phase: 'attack' });
  return resolveHit({ ...fight, incomingAttack: undefined, defense }, attack.total,
    attack.dice.join(' + ') + ' + ' + bonus + ' = ' + attack.total);
}

/** Advances one die without resolving a stage until all exploding dice are in. */
export function rollFight(fight: Fight, face: number): Step {
  const dice = [...fight.dice, face];
  const bonus = rollBonus(fight);
  const total = explodingTotal(dice, bonus);
  if (total === null) return { fight: { ...fight, dice }, lines: [], continuation: true };
  const next = { ...fight, dice: [] };
  const attacker = fight.fighters[fight.acting];
  const defender = fight.fighters[opponent(fight.acting)];
  const math = `${dice.join(' + ')} + ${bonus} = ${total}`;
  switch (fight.phase) {
    case 'initiative': {
      const initiative = { ...fight.initiative, [fight.acting]: total };
      const lines = [`${attacker.name} initiative: ${math}.`];
      if (initiative.player === undefined || initiative.enemy === undefined) {
        return { fight: { ...next, initiative, acting: opponent(fight.acting) }, lines };
      }
      const difference = initiative.player - initiative.enemy ||
        fight.fighters.player.reaction - fight.fighters.enemy.reaction;
      if (!difference) return { fight: { ...next, initiative: {}, acting: 'player' },
        lines: [...lines, 'Initiative and Reaction tie. Both combatants reroll initiative.'] };
      const first = difference > 0 ? 'player' : 'enemy';
      return enterTurn({ ...next, initiative, order: [first, opponent(first)] }, 0, 1,
        [...lines, `${fight.fighters[first].name} wins initiative.`]);
    }
    case 'attack':
      if (fight.acting === 'enemy' && !fight.defense) {
        return { fight: { ...next, phase: 'defend', incomingAttack: { total, dice } },
          lines: [attacker.name + ' attack roll: ' + math + '.'] };
      }
      return resolveHit(next, total, math);
    case 'damage': {
      const type = attacker.weapon.type;
      const lines = [`${attacker.name} rolls ${type} damage: ${math}.`];
      if (defender.immunity?.includes(type)) {
        const immunityMessage = defender.name + ' is immune to ' + type + '.';
        return { ...finishAttack(next, 0, [...lines, immunityMessage]), immunityMessage };
      }
      const resistance = defender.resistances?.[type] ?? 0;
      const remaining = Math.max(0, total - resistance);
      lines.push(`Resistance ${resistance} leaves ${remaining} damage.`);
      if (!remaining) return finishAttack(next, 0, lines);
      if (fight.defense !== 'Block' && defender.vulnerability?.includes(type)) {
        return finishAttack(next, remaining, [...lines, `${type} vulnerability skips Toughness.`]);
      }
      return { fight: { ...next, phase: 'absorb', remaining }, lines };
    }
    case 'absorb': {
      const remaining = fight.remaining ?? 0;
      return finishAttack(next, Math.max(0, remaining - total), [
        `${defender.name} ${fight.defense === 'Block' ? 'Block' : 'Toughness'}: ${math} absorbed from ${remaining} damage.`,
      ]);
    }
    default: throw new Error('Combat is not awaiting a die.');
  }
}
