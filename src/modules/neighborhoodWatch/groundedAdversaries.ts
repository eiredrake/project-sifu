import type { Tag } from '../../engine/tags';
import type { AdversaryStatBlock, Weapon } from './melee';
import { percentileValues } from './percentileTables';
import { brawlingSkill } from './skillIds';

type Loot = NonNullable<AdversaryStatBlock['drops']>;
type Stats = Pick<AdversaryStatBlock, 'health' | 'toughness' | 'reaction' | 'strength' | 'dexterity'>;
type Template = Omit<AdversaryStatBlock, 'id' | 'name'>;

/** Creates an authored attack using the existing combat damage and defense rules. */
function attack(name: string, skill: string, damage: number, type: Weapon['type'], ranged = false): Weapon {
  return { name, skill, damage, fixedDamage: damage, type, canBeParried: !ranged,
    ...(ranged ? { ranged: true } : {}) };
}

/** Creates a natural attack while preserving its authored damage type. */
function natural(name: string, damage: number, type: Weapon['type']): Weapon {
  return { ...attack(name, brawlingSkill, damage, type), unarmed: true };
}

/** Builds a grounded stat block with the distinguished primary attack. */
function template(kind: Template['kind'], description: string, stats: Stats,
  skills: Template['skills'], weapons: readonly [Weapon, ...Weapon[]], labels: readonly string[],
  personality: string, xp: number, drops: Loot = []): Template {
  const tags = labels.map((label): Tag => `neighborhood-watch:${label}`);
  return { kind, description, ...stats, skills, weapon: weapons[0], weapons, tags,
    personality, xp, drops, loot: drops.map(({ itemId }) => itemId), roomToEvade: true };
}

const fists = (damage: number) => natural('Fists', damage, 'blunt');
const bite = (damage: number) => natural('Bite', damage, 'piercing');
const claws = (damage: number) => natural('Claws', damage, 'slashing');
const pistol = attack('Pistol', 'projectiles', 4, 'piercing', true);
const baton = attack('Baton', 'clubs', 3, 'blunt');
const knife = attack('Knife', 'blades', 3, 'piercing');
const militaryGuns = {
  'small-pistol': pistol,
  'assault-rifle': attack('Assault Rifle', 'projectiles', 3, 'piercing', true),
  carbine: attack('Carbine', 'projectiles', 2, 'piercing', true),
  'sniper-rifle': attack('Sniper Rifle', 'projectiles', 2, 'piercing', true),
} as const;

/** Lists an ordinary randomized money drop. */
function money(max: number): Loot[number] {
  return { itemId: 'money', quantity: 1, maximum: max };
}

const civilian = template('npc', 'An everyday person.',
  { health: 3, toughness: 1, reaction: 2, strength: 1, dexterity: 2 },
  { unarmed: 2 }, [fists(2)], ['humanoid'], 'various', 0, [money(5)]);
const criminal = template('npc', 'A regular human up to no good.',
  { health: 5, toughness: 3, reaction: 3, strength: 2, dexterity: 3 },
  { unarmed: 3, projectiles: 3, clubs: 3, blades: 3 }, [fists(3), pistol, knife],
  ['humanoid'], 'various', 2, [money(10), { itemId: 'small-pistol', quantity: 1 },
    { itemId: 'pistol-ammunition', quantity: 10 }, { itemId: 'combat-knife', quantity: 1 }]);
const police = { ...template('npc', 'A uniformed and armed patrol person.',
  { health: 5, toughness: 3, reaction: 3, strength: 2, dexterity: 3 },
  { unarmed: 3, projectiles: 3, clubs: 3 }, [pistol, fists(3), baton],
  ['humanoid'], 'various', 2, [money(5), { itemId: 'handcuffs', quantity: 1 },
    { itemId: 'stun-gun', quantity: 1 }, { itemId: 'small-pistol', quantity: 1 },
    { itemId: 'pistol-ammunition', quantity: 10 }]), resistances: { piercing: 2 } } satisfies Template;

/** Selects the authored military weapon for the saved variant, with matching ammunition. */
function military(sniper: boolean, face: number): Template {
  const id = face <= 3 ? 'small-pistol' : face <= 6 ? 'carbine' : sniper ? 'sniper-rifle' : 'assault-rifle';
  const weapon = militaryGuns[id];
  return { ...template('npc', 'Uniformed and armed military personnel.',
    { health: 8, toughness: 4, reaction: 3, strength: 3, dexterity: sniper ? 4 : 3 },
    { unarmed: 3, projectiles: sniper ? 5 : 4, clubs: 3, blades: 3 }, [weapon, fists(3)],
    ['humanoid'], 'various', sniper ? 4 : 3, [money(5), { itemId: id, quantity: 1 },
      { itemId: id === 'small-pistol' ? 'pistol-ammunition' : 'rifle-ammunition', quantity: 20 }]),
    resistances: { piercing: 3 } };
}

const civilianRoles = [
  ['maintenance-worker', 'Maintenance Worker'], ['stranded-commuter', 'Stranded Commuter'],
  ['underground-scavenger', 'Scavenger'],
  ['child', 'Child'], ['teenager', 'Teenager'], ['doctor', 'Doctor'], ['nurse', 'Nurse'],
  ['lawyer', 'Lawyer'], ['police-officer', 'Police Officer'], ['fireman', 'Fireman'],
  ['regular-human', 'Average Adult'], ['dentist', 'Dentist'], ['emt', 'EMT'],
] as const;
const criminalRoles = [
  ['gang-member', 'Gang Member'], ['drug-dealer', 'Drug Dealer'], ['arsonist', 'Arsonist'],
  ['mugger', 'Mugger'], ['burglar', 'Burglar'], ['serial-killer', 'Serial Killer'], ['car-jacker', 'Car Jacker'],
  ['organized-crime-thug', 'Organized Crime Thug'], ['organized-crime-capo', 'Organized Crime Capo'],
  ['organized-crime-boss', 'Organized Crime Boss'], ['looters', 'Looter'],
] as const;
const militaryRoles = [
  ['soldier', 'Soldier'], ['squad-leader', 'Squad Leader'], ['specialist', 'Specialist'],
  ['military-police', 'Military Police'], ['military-medic', 'Military Medic'],
  ['low-level-officer', 'Low Level Officer'], ['high-level-officer', 'High Level Officer'],
  ['sniper', 'Sniper'], ['demolitions-expert', 'Demolitions Expert'], ['military-pilot', 'Military Pilot'],
] as const;

const fieldAnimals = {
  cat: ['Cat', template('monster', 'A regular house cat that looks indifferently at you.',
    { health: 5, toughness: 1, reaction: 3, strength: 1, dexterity: 6 },
    { blades: 2, unarmed: 1, dodge: 3, chase: 4 }, [claws(1), bite(1)],
    ['animal', 'pet'], 'indifferent, aloof, watchful', 0)],
  dog: ['Dog', template('monster', 'A pet dog of random breed wandering the streets.',
    { health: 5, toughness: 1, reaction: 3, strength: 1, dexterity: 6 },
    { unarmed: 1, dodge: 3, chase: 5 }, [bite(1)], ['animal', 'pet'], 'friendly', 0)],
  rat: ['Rat', template('monster', 'A large grey or brown rat with a long tail and beady eyes.',
    { health: 1, toughness: 1, reaction: 3, strength: 1, dexterity: 2 },
    { unarmed: 1, dodge: 0, chase: 5 }, [bite(1)], ['animal', 'wild'], 'suspicious', 0)],
  raven: ['Raven', template('monster', 'A large black raven with intelligent eyes.',
    { health: 3, toughness: 1, reaction: 3, strength: 1, dexterity: 4 },
    { unarmed: 1, dodge: 3, chase: 7 }, [bite(1), claws(1)],
    ['animal', 'wild'], 'suspicious, mischievous, vengeful', 0)],
  bear: ['Bear', template('monster', 'A large, dark-colored furry predator.',
    { health: 8, toughness: 4, reaction: 5, strength: 3, dexterity: 3 },
    { unarmed: 4, dodge: 3, chase: 7 }, [claws(5), bite(4)],
    ['animal', 'predator', 'wild', 'dangerous', 'tough', 'fast'], 'cautious', 2,
    [{ itemId: 'bear-skin', quantity: 1 }, { itemId: 'food', quantity: 5 }])],
  'road-gator': ['Sewer Gator', template('monster', 'A broad-snouted alligator with a muddy, armored back.',
    { health: 6, toughness: 2, reaction: 3, strength: 3, dexterity: 2 },
    { unarmed: 3 }, [bite(4)], ['animal', 'predator', 'wild', 'dangerous'], 'territorial', 1)],
  wolf: ['Wolf', template('monster', 'A large, dark-colored furry predator.',
    { health: 6, toughness: 2, reaction: 5, strength: 2, dexterity: 3 },
    { unarmed: 4, dodge: 3, chase: 7, track: 4 }, [bite(4)],
    ['animal', 'wild', 'dangerous', 'tough', 'fast'], 'cautious', 1,
    [{ itemId: 'wolf-skin', quantity: 1 }, { itemId: 'food', quantity: 5 }])],
  gorilla: ['Gorilla', template('monster', 'A large, dark-colored furry primate.',
    { health: 8, toughness: 4, reaction: 5, strength: 5, dexterity: 3 },
    { unarmed: 4, dodge: 3, chase: 7 }, [bite(4), fists(5)],
    ['animal', 'predator', 'wild', 'dangerous', 'tough', 'fast', 'primate'], 'cautious, angry', 2,
    [{ itemId: 'food', quantity: 5 }])],
  monkey: ['Monkey', template('monster', 'A small, dark-colored furry predator.',
    { health: 3, toughness: 3, reaction: 4, strength: 3, dexterity: 5 },
    { unarmed: 4, dodge: 3 }, [bite(4), fists(2)], ['animal', 'wild', 'dangerous', 'tough'],
    'mischievous, curious', 0)],
} as const;

export const animalTableIds = ['dog', 'cat', 'rat', 'raven', 'snake',
  'farm-animal', 'deer', 'bear', 'wolf', 'monkey'] as const;

// Results use the existing saved variant codes so older scenes keep the same interpretation.
const snakeVariants = percentileValues('snake-variant', [[40, 'venomous', 1], [60, 'nonvenomous', 5]]);
const deerVariants = percentileValues('deer-variant', [[50, 'doe', 1], [50, 'buck', 6]]);
const farmVariants = percentileValues('farm-variant', [
  [20, 'donkey', 1], [20, 'cow', 3], [20, 'horse', 5], [20, 'goat', 7], [20, 'bull', 9],
]);
const petVariants = percentileValues('pet-variant', [[50, 'dog', 1], [50, 'cat', 6]]);
const militaryVariants = percentileValues('military-role', militaryRoles.map(([id], index) =>
  [10, id, index + 1]));
export const militaryLoadoutTable = percentileValues('military-loadout', [
  [30, 'pistol', 1], [30, 'carbine', 4], [40, 'long-gun', 7],
]);
export const groundedVariantTables = [
  snakeVariants, deerVariants, farmVariants, petVariants, militaryVariants, militaryLoadoutTable,
].map(({ table }) => table);

/** Selects the encounter's variant once, returning its stable saved code. */
export function rollGroundedVariant(id: string, random: () => number): number | undefined {
  switch (id) {
    case 'snake': return snakeVariants.roll(random);
    case 'deer': return deerVariants.roll(random);
    case 'farm-animal': return farmVariants.roll(random);
    case 'stray-pets':
    case 'feral-pets': return petVariants.roll(random);
    case 'military-checkpoint':
    case 'militia-patrol': return militaryVariants.roll(random);
    default: return militaryRoles.some(([role]) => role === id) ? militaryLoadoutTable.roll(random) : undefined;
  }
}

/** Resolves a grounded role or animal using only its persisted variant. */
export function groundedAdversary(id: string, variant = 5, loadout = variant): AdversaryStatBlock | undefined {
  if (id === 'policeman' || id === 'police-officer') return { ...police, id, name: 'Police Officer' };
  if (id === 'military-checkpoint' || id === 'militia-patrol') {
    const [role, name] = militaryRoles[variant - 1] ?? militaryRoles[0];
    return { ...military(role === 'sniper', loadout), id: role, name };
  }
  const militaryRole = militaryRoles.find(([key]) => key === id);
  if (militaryRole) return { ...military(id === 'sniper', loadout), id, name: militaryRole[1] };
  const criminalRole = criminalRoles.find(([key]) => key === id);
  if (criminalRole) return { ...criminal, id, name: criminalRole[1] };
  const civilianRole = civilianRoles.find(([key]) => key === id);
  if (civilianRole || id === 'lost-child' || id === 'rioters') {
    return { ...civilian, id, name: civilianRole?.[1] ?? (id === 'lost-child' ? 'Lost Child' : 'Rioter') };
  }
  if (id === 'stray-pets' || id === 'feral-pets') return groundedAdversary(variant <= 5 ? 'dog' : 'cat');
  if (Object.hasOwn(fieldAnimals, id)) {
    const [name, stats] = fieldAnimals[id as keyof typeof fieldAnimals];
    return { ...stats, id, name };
  }
  if (id === 'snake') return { ...template('monster', 'A long black snake with beady eyes.',
    { health: 2, toughness: 1, reaction: 5, strength: 1, dexterity: 4 },
    { unarmed: 2, dodge: 2, chase: 1 }, [{ ...bite(1), poisonOnWound: variant <= 4 }], ['animal', 'wild'],
    'suspicious, mischievous, vengeful', 0), id, name: 'Snake', venomous: variant <= 4 };
  if (id === 'farm-animal') {
    const name = ['Donkey', 'Cow', 'Horse', 'Goat', 'Bull'][Math.floor((variant - 1) / 2)] ?? 'Cow';
    const headbutt = { ...natural('Headbutt', 3, 'blunt'),
      ...(name === 'Bull' ? { wound: 'jaw' as const } : {}) };
    const attacks = variant >= 7 ? [headbutt, bite(2)] as const : [bite(2)] as const;
    return { ...template('monster', 'A domesticated farm animal peers at you.',
      { health: 7, toughness: 3, reaction: 5, strength: 4, dexterity: 3 },
      { unarmed: 4, dodge: 3, chase: 3 }, attacks, ['animal', 'farm'], 'curious, cautious', 0), id, name };
  }
  if (id === 'deer') {
    const buck = variant >= 6;
    const attacks = buck ? [natural('Gore', 2, 'piercing'), bite(1)] as const : [bite(1)] as const;
    return { ...template('monster', 'A decent-sized deer looks at you with dark, soft eyes.',
      { health: 4, toughness: 2, reaction: 5, strength: 1, dexterity: 3 },
      { unarmed: 2, dodge: 3, chase: 7 }, attacks, ['animal', 'wild'], 'suspicious, cautious', 0,
      [{ itemId: 'deer-skin', quantity: 1 }, { itemId: 'food', quantity: 3 },
        ...(buck ? [{ itemId: 'antlers', quantity: 1 }] as const : [])]), id, name: buck ? 'Buck' : 'Doe' };
  }
}
