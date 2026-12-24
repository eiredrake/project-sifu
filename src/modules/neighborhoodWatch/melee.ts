import { traumaDefinition, type TraumaKind } from './traumas';
import { brawlingSkill, canonicalSkillId } from './skillIds';
import scarecrowImage from './scarecrow.webp';
import { groundedAdversary } from './groundedAdversaries';
import type { GearId } from './gear';
import { availableCover, type CoverObject } from './cover';
import { explodingTotal } from './savingThrows';
import type { Adversary, NPC } from '../../engine/character';
import { neighborhoodTags as tags } from './tags';

export const defenseBaseline = 5;
const adversaryDefenseBase = 4;
const naturalTenDamage = 2;
export const naturalTenDamageMessage = '+' + naturalTenDamage + ' damage from a natural 10.';
export type DamageType = 'slashing' | 'piercing' | 'blunt' | 'fire' | 'sound';
export type Defense = 'Dodge' | 'Parry' | 'Block' | 'Cover';
export type Side = 'player' | 'enemy';
export type Phase = 'initiative' | 'turn' | 'defend' | 'attack' | 'damage' | 'absorb' | 'finished';

export type Weapon = {
  readonly catalogId?: string;
  readonly name: string;
  readonly skill: string;
  readonly damage: number;
  readonly wound?: TraumaKind;
  readonly poisonOnWound?: boolean;
  readonly type: DamageType;
  readonly fixedDamage?: number;
  readonly ranged?: boolean;
  readonly unarmed?: boolean;
  readonly ammunitionId?: string;
  readonly parry?: boolean;
  readonly block?: boolean;
  readonly canBeParried: boolean;
};

export type Fighter = Pick<Adversary, 'tags'> & {
  readonly name: string;
  readonly health: number;
  readonly xp?: number;
  readonly reaction: number;
  readonly initiativeModifier?: number;
  readonly dexterity: number;
  readonly strength: number;
  readonly toughness: number;
  readonly skills: Readonly<Record<string, number>>;
  readonly weapon: Weapon;
  readonly roomToEvade: boolean;
  readonly traumaAttackPenalty?: number;
  readonly traumaDefensePenalty?: number;
  readonly stunned?: boolean;
  readonly martialArtist?: boolean;
  readonly masterMartialArtist?: boolean;
  readonly ammunition?: number;
  readonly resistances?: Readonly<Partial<Record<DamageType, number>>>;
  readonly immunity?: readonly DamageType[];
  readonly wornImmunities?: readonly DamageType[];
  readonly vulnerability?: readonly DamageType[];
  readonly modifier?: number;
  readonly phobiaAttackPenalty?: number;
};

/** Neighborhood Watch's authored adversary combat data. */
export type AdversaryStatBlock = (Adversary | NPC) & Fighter & {
  readonly unconsciousOutcome?: 'death' | 'hospital';
  readonly personality: string;
  readonly weapons: readonly Weapon[];
  readonly loot: readonly string[];
  readonly drops?: readonly { readonly itemId: GearId; readonly quantity: number; readonly maximum?: number }[];
  readonly venomous?: boolean;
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
  readonly coverId?: string;
  readonly incomingAttack?: { readonly total: number; readonly dice: readonly number[] };
  readonly naturalTenHit?: true;
  readonly woundInflicted?: true;
  readonly woundEligible?: boolean;
  readonly remaining?: number;
  readonly damageReduced?: boolean;
  readonly escaped?: boolean;
};

export const fists: Weapon = { name: 'fists', skill: brawlingSkill, damage: 0,
  type: 'blunt', canBeParried: true, unarmed: true };
export const cheapKatana: Weapon = { name: 'Cheap Katana', skill: 'swords', damage: 2, type: 'slashing',
  parry: true, block: true, canBeParried: true };
export const kitchenKnife: Weapon = { name: 'kitchen knife', skill: 'knives', damage: 1, type: 'piercing',
  parry: true, canBeParried: true };
const scarecrowPortrait = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="180" viewBox="0 0 160 180">' +
  '<image width="160" height="180" href="' + scarecrowImage + '" /></svg>',
);

const sickle: Weapon = {
  name: 'Sickle', skill: 'blades', damage: 1, fixedDamage: 6, type: 'slashing', parry: true, canBeParried: true,
};

const damageTypes = ['slashing', 'piercing', 'blunt', 'fire', 'sound'] as const;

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
  const xp = definition.xp ?? 0;
  if (!Number.isSafeInteger(xp) || xp < 0) throw new RangeError('Adversary XP must be a nonnegative integer.');
  return { ...definition, xp };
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

export const mugger = defineAdversary({
  id: 'mugger', kind: 'npc', name: 'Mugger',
  description: 'A mugger squares up with clenched fists.',
  health: 5, strength: 2, dexterity: 2, reaction: 2, toughness: 1,
  tags: [tags.humanoid], skills: { unarmed: 1 }, weapon: { ...fists, fixedDamage: 4 },
  weapons: [], loot: [], personality: 'threatening', roomToEvade: true,
});

/** Looks up a combat-ready adversary for a discovered encounter. */
export function encounterAdversary(id?: string, variant?: number, loadout?: number): AdversaryStatBlock | undefined {
  if (id === scarecrow.id) return scarecrow;
  if (id === 'test-mugger') return mugger;
  const grounded = id ? groundedAdversary(id, variant, loadout) : undefined;
  return grounded ? defineAdversary(grounded) : undefined;
}

/** Looks up an encounter's saved profile, including older generic humanoid references. */
export function sceneAdversary(encounter?: {
  id: string; statBlockId: string; variant?: number; loadout?: number;
}): AdversaryStatBlock | undefined {
  if (!encounter) return undefined;
  const id = encounter.statBlockId === 'regular-human' ? encounter.id : encounter.statBlockId;
  return encounterAdversary(id, encounter.variant, encounter.loadout) ??
    (id !== encounter.statBlockId ? encounterAdversary(encounter.statBlockId) : undefined);
}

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
  const canonical = canonicalSkillId(id);
  if (canonical !== brawlingSkill && canonical !== 'clubs') {
    return Object.hasOwn(fighter.skills, canonical) ? fighter.skills[canonical] : 0;
  }
  return Object.entries(fighter.skills).reduce((highest, [key, value]) =>
    canonicalSkillId(key) === canonical ? Math.max(highest, value) : highest, 0);
}

/** Checks whether the defender can use Martial Artist's unarmed techniques. */
function unarmedDefense(defender: Fighter): boolean {
  return Boolean(defender.martialArtist && (defender.weapon.unarmed ?? defender.weapon.name === fists.name));
}

/** Returns the skill used for a weapon-based defense or a Martial Artist's unarmed defense. */
function defenseSkill(defender: Fighter): number {
  return skill(defender, unarmedDefense(defender) ? brawlingSkill : defender.weapon.skill);
}

/** Returns defenses supported by the room, gear and incoming attack. */
export function defenses(defender: Fighter, attack: Weapon, cover?: CoverObject): Defense[] {
  const choices: Defense[] = [];
  if (defender.roomToEvade) choices.push('Dodge');
  if (attack.ranged) {
    if (cover) choices.push('Cover');
    return choices;
  }
  const canDefendUnarmed = unarmedDefense(defender) && attack.canBeParried;
  if ((defender.weapon.parry && attack.canBeParried) || canDefendUnarmed) choices.push('Parry');
  if (defender.weapon.block || canDefendUnarmed) choices.push('Block');
  return choices;
}

/** Calculates the fixed hit threshold for the chosen defense. */
export function hitTarget(defender: Fighter, defense?: Defense, side: Side = 'player'): number {
  if (side === 'enemy') return adversaryDefenseBase;
  return defenseBaseline + defender.dexterity - (defender.traumaDefensePenalty ?? 0) + (defense === 'Dodge' ? skill(defender, 'dodge')
    : defense === 'Parry' ? defenseSkill(defender) + (defender.masterMartialArtist ? 2 : 0) : 0);
}

/** Calculates the fixed part of the current roll. */
export function rollBonus(fight: Fight): number {
  const attacker = fight.fighters[fight.acting];
  const defender = fight.fighters[opponent(fight.acting)];
  switch (fight.phase) {
    case 'initiative': return attacker.reaction + (attacker.initiativeModifier ?? 0);
    case 'attack': return attacker.dexterity + skill(attacker, attacker.weapon.skill) + modifier(attacker) -
      (attacker.traumaAttackPenalty ?? 0) - (attacker.phobiaAttackPenalty ?? 0);
    case 'damage': return attacker.weapon.damage +
      (attacker.weapon.ranged ? skill(attacker, 'projectiles') : attacker.strength);
    case 'absorb': return fight.defense === 'Block' ? defender.strength + defenseSkill(defender) +
      (defender.masterMartialArtist ? 2 : 0)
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
    dice: [], naturalTenHit: undefined, woundEligible: undefined, remaining: undefined, damageReduced: undefined, defense: undefined, coverId: undefined, incomingAttack: undefined };
}

/** Announces the committed enemy attack before the dice UI receives its prompt. */
export function incomingAttackAnnouncement(fight: Fight): string {
  const { name, weapon } = fight.fighters.enemy;
  return 'The ' + name + (weapon.ranged ? ' fires its ' : ' attacks you with its ') +
    weapon.name.toLowerCase() + (weapon.ranged ? ' at you.' : '.');
}

/** Describes the committed enemy attack after its hit check resolves. */
export function incomingAttackOutcome(fight: Fight, hit: boolean): string {
  const { name, weapon } = fight.fighters.enemy;
  const attacker = 'The ' + name;
  const attack = weapon.name.toLowerCase();
  if (attack === 'bite') return attacker + (hit ? ' bites you!' : ' tries to bite you and misses.');
  if (weapon.ranged) return attacker + ' fires its ' + attack + (hit ? ' and hits you!' : ' and misses.');
  return attacker + ' attacks with its ' + attack + (hit ? ' and hits you!' : ' and misses.');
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
  if (acting === 'player') {
    const player = next.fighters.player;
    if (player.stunned) {
      return enterTurn({ ...next, fighters: { ...next.fighters, player: { ...player, stunned: false } } },
        1 - index, index === 1 ? round + 1 : round, [...roundLines, 'Stun costs you your turn.']);
    }
    return { fight: next, lines: [...roundLines, 'Your turn!'] };
  }
  const enemy = next.fighters.enemy;
  const announcement = [...roundLines, incomingAttackAnnouncement(next)];
  if (!enemy.weapon.ranged) return { fight: next, lines: announcement };
  if (!enemy.weapon.ammunitionId || !enemy.ammunition) {
    return enterTurn(next, 1 - index, index === 1 ? round + 1 : round,
      [...roundLines, enemy.name + ' cannot fire ' + enemy.weapon.name + ' and loses the turn.']);
  }
  return { fight: { ...next, fighters: { ...next.fighters, enemy: {
    ...enemy, ammunition: enemy.ammunition - 1,
  } } }, lines: announcement };
}

/** Advances after a completed attack in the original initiative order. */
export function advanceTurn(fight: Fight, lines: readonly string[]): Step {
  const order = fight.order ?? ['player', 'enemy'];
  const last = fight.acting === order[1];
  return enterTurn(fight, last ? 0 : 1, (fight.round ?? 1) + (last ? 1 : 0), lines);
}

/** Starts the chosen attack with an available defense fixed before rolling. */
export function beginAttack(fight: Fight, defense?: Defense, cover?: CoverObject): Fight {
  return { ...fight, phase: 'attack', defense, dice: [], naturalTenHit: undefined,
    coverId: defense === 'Cover' ? cover?.id : undefined };
}

/** Chooses an available NPC defense, favoring cover against ranged attacks. */
export function npcDefense(fight: Fight, cover?: CoverObject): Defense | undefined {
  const enemy = fight.fighters.enemy;
  if (fight.fighters.player.weapon.ranged && cover) return 'Cover';
  return defenses(enemy, fight.fighters.player.weapon)[0];
}

export type CombatResult = { readonly title: string; readonly detail?: string };

/** Describes an attack using the equipped weapon's display name. */
export function playerAttackPhrase(weapon: Weapon): string {
  return (weapon.ranged ? 'You fire your ' : 'You swing with your ') + weapon.name;
}

export type Step = { readonly fight: Fight; readonly lines: readonly string[]; readonly continuation?: boolean;
  readonly immunityMessage?: string; readonly coverWear?: string; readonly result?: CombatResult;
  readonly wound?: { readonly kind: TraumaKind; readonly source: string; readonly poison?: boolean } };

/** Applies a single completed attack's damage and advances the saved turn. */
function finishAttack(fight: Fight, damage: number, lines: readonly string[], reduced = false): Step {
  const side = opponent(fight.acting);
  const target = fight.fighters[side];
  const health = Math.max(0, target.health - damage);
  const loss = target.health - health;
  const attacker = fight.fighters.enemy;
  const wounds = { slashing: 'slash', piercing: 'puncture', blunt: 'bruise', fire: 'burn' } as const;
  const damageType = attacker.weapon.type;
  const kind = side === 'player' && loss > 0 && fight.woundEligible && !fight.woundInflicted
    ? attacker.weapon.wound ?? (damageType === 'sound' ? undefined : wounds[damageType]) : undefined;
  const wound = kind ? { kind, source: attacker.name + ' · ' + attacker.weapon.name,
    poison: attacker.weapon.poisonOnWound } : undefined;
  const updated = { ...fight, woundInflicted: wound ? true as const : fight.woundInflicted,
    fighters: { ...fight.fighters, [side]: { ...target, health,
      stunned: target.stunned || (kind ? traumaDefinition(kind).stun : undefined) } } };
  const subject = side === 'player' ? 'You' : target.name;
  const verb = side === 'player' ? ' take ' : ' takes ';
  const outcome = [...lines, loss === 0 ? subject + ' took no damage.'
    : subject + verb + loss + ' damage' + (reduced ? ' (reduced).' : '.')];
  const baseResult = side === 'player'
    ? fight.defense === 'Block'
      ? { title: 'Blocked!', detail: loss === 0 ? 'You successfully block the damage.'
        : 'You reduce the damage to ' + loss + '.' }
      : { title: loss === 0 ? 'You took no damage.' : 'You take ' + loss + ' damage.',
          detail: incomingAttackOutcome(fight, true) }
    : { title: 'Hit!', detail: loss === 0 ? target.name + ' takes no damage.'
      : target.name + ' takes ' + loss + ' damage.' };
  const result = fight.naturalTenHit && side === 'enemy'
    ? { ...baseResult, detail: [baseResult.detail, naturalTenDamageMessage].filter(Boolean).join(' ') }
    : baseResult;
  const logged = fight.defense === 'Block' && side === 'player'
    ? [...outcome, result.title + ' ' + result.detail] : outcome;
  const next = health === 0 ? { fight: { ...updated, phase: 'finished' as const, dice: [], naturalTenHit: undefined },
    lines: [...logged, `${target.name} can no longer fight.`] } : advanceTurn(updated, logged);
  return { ...next, result, wound };
}

/** Applies cover and damage traits to either rolled or authored damage. */
function resolveDamage(fight: Fight, total: number, lines: string[],
  objects?: readonly CoverObject[]): Step {
  const attacker = fight.fighters[fight.acting];
  const defender = fight.fighters[opponent(fight.acting)];
  const type = attacker.weapon.type;
  if (fight.acting === 'player' && fight.naturalTenHit) {
    total += naturalTenDamage;
    lines.push(naturalTenDamageMessage);
  }
  const attackSkill = canonicalSkillId(attacker.weapon.skill);
  if (attacker.martialArtist && [brawlingSkill, 'blades', 'clubs'].includes(attackSkill)) {
    total += 2;
    lines.push(attacker.name + ' adds 2 damage from Martial Artist.');
  }
  const cover = attacker.weapon.ranged && fight.defense === 'Cover'
    ? availableCover(objects?.filter(({ id }) => id === fight.coverId), opponent(fight.acting))
    : undefined;
  const absorbed = cover ? Math.min(cover.resistance, total) : 0;
  const incoming = total - absorbed;
  const coverWear = cover && incoming > 0 ? cover.id : undefined;
  if (cover) {
    lines.push(cover.name + ' absorbs ' + absorbed + ' damage.');
    if (coverWear) lines.push(cover.name + ' loses 1 resistance (' + (cover.resistance - 1) + ' left).');
    if (incoming === 0) return finishAttack(fight, 0, lines);
  }
  const immune = defender.immunity?.includes(type) || defender.wornImmunities?.includes(type);
  const bypass = immune && fight.acting === 'player' && attacker.masterMartialArtist &&
    (type === 'blunt' || (!attacker.weapon.ranged && (type === 'slashing' || type === 'piercing')));
  if (immune && !bypass) {
    const immunityMessage = defender.name + ' is immune to ' + type + '.';
    return { ...finishAttack(fight, 0, [...lines, immunityMessage]), immunityMessage, coverWear };
  }
  if (bypass) lines.push('Master Martial Artist treats ' + defender.name + '’s ' + type +
    ' immunity as Resistance 5 for this hit.');
  const resistance = bypass ? 5 : defender.resistances?.[type] ?? 0;
  const remaining = Math.max(0, incoming - resistance);
  if (!remaining) return { ...finishAttack(fight, 0, lines), coverWear };
  if (fight.defense !== 'Block' && defender.vulnerability?.includes(type)) {
    return { ...finishAttack(fight, remaining, [...lines, `${type} vulnerability skips Toughness.`], remaining < total), coverWear };
  }
  return { fight: { ...fight, phase: 'absorb', remaining, damageReduced: remaining < total }, lines, coverWear };
}

/** Compares a completed attack to its fixed defense target. */
function resolveHit(fight: Fight, total: number, math: string, objects?: readonly CoverObject[],
  firstFace?: number): Step {
  const attacker = fight.fighters[fight.acting];
  const defender = fight.fighters[opponent(fight.acting)];
  const tn = hitTarget(defender, fight.defense, opponent(fight.acting));
  const hit = total >= tn;
  const lines = [attacker.name + (attacker.weapon.ranged ? ' fires ' : ' attacks with ') +
    attacker.weapon.name + ': ' + math +
    ' vs ' + (fight.defense === 'Cover' ? 'Take Cover' : fight.defense ?? 'base defense') + ' TN ' + tn + '. ' + (hit ? 'Hit.' : 'Miss.')];
  if (hit) {
    if (fight.acting === 'enemy') lines.push(incomingAttackOutcome(fight, true));
    const damage = attacker.weapon.fixedDamage;
    if (fight.acting === 'enemy' && damage !== undefined) {
      lines.push(attacker.name + ' deals ' + damage + ' ' + attacker.weapon.type + ' damage before mitigation.');
      return resolveDamage({ ...fight, woundEligible: firstFace === 10 }, damage, lines, objects);
    }
    return { fight: { ...fight, phase: 'damage',
      naturalTenHit: fight.acting === 'player' && firstFace === 10 ? true : undefined }, lines };
  }
  if (fight.acting === 'enemy' && fight.defense === 'Dodge') lines.push('You dodge the attack.');
  if (fight.acting === 'enemy' && fight.defense === 'Parry') lines.push('You parry the attack.');
  const result = fight.acting === 'player' ? { title: playerAttackPhrase(attacker.weapon) + '… miss!' }
    : { title: fight.defense === 'Parry' ? 'Parried!' : 'Miss!',
      detail: incomingAttackOutcome(fight, false) };
  if (result.detail) lines.push(result.detail);
  return { ...advanceTurn(fight, lines), result };
}

/** Resolves an incoming attack using its saved roll and a currently valid defense. */
export function resolveIncomingAttack(fight: Fight, defense?: Defense, cover?: CoverObject): Step {
  const attack = fight.incomingAttack;
  if (fight.phase !== 'defend' || fight.acting !== 'enemy' || !attack) {
    throw new Error('There is no completed incoming attack to defend against.');
  }
  const options = defenses(fight.fighters.player, fight.fighters.enemy.weapon, cover);
  if (defense ? !options.includes(defense) : options.length > 0) {
    throw new Error('That defense is unavailable against this attack.');
  }
  const bonus = rollBonus({ ...fight, phase: 'attack' });
  return resolveHit({ ...fight, incomingAttack: undefined, defense,
    coverId: defense === 'Cover' ? cover?.id : undefined }, attack.total,
    attack.dice.join(' + ') + ' + ' + bonus + ' = ' + attack.total, cover ? [cover] : undefined, attack.dice[0]);
}

/** Advances one die without resolving a stage until all exploding dice are in. */
export function rollFight(fight: Fight, face: number, objects?: readonly CoverObject[]): Step {
  const dice = [...fight.dice, face];
  const bonus = rollBonus(fight);
  const total = explodingTotal(dice, bonus);
  if (total === null) return { fight: { ...fight, dice }, lines: [], continuation: true };
  const next = { ...fight, dice: [] };
  const attacker = fight.fighters[fight.acting];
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
      return resolveHit(next, total, math, objects, dice[0]);
    case 'damage': return resolveDamage({ ...next, woundEligible: fight.acting === 'enemy' && dice[0] === 10 }, total, [], objects);
    case 'absorb': {
      const remaining = fight.remaining ?? 0;
      const absorbed = Math.max(0, total);
      return finishAttack(next, Math.max(0, remaining - absorbed), [],
        fight.damageReduced || absorbed > 0);
    }
    default: throw new Error('Combat is not awaiting a die.');
  }
}
