import type { InventoryStack } from '../../engine/character';
import type { Tag, Taggable } from '../../engine/tags';
import type { DamageType } from './melee';
import { neighborhoodTags as tags } from './tags';

export type CapacitySlot = 'bag' | 'outerLayer' | 'belt';
export type EquipmentSlot = CapacitySlot | 'top' | 'pants' | 'footwear' | 'head' |
  'hands' | 'knees' | 'elbows' | 'bodyArmor' | 'ears';

/** Resolves the worn slot for an item, including clothing that grants no storage. */
export function equipmentSlot(id: string): EquipmentSlot | undefined {
  const gear = findGear(id);
  if (gear?.capacity) return gear.capacity.slot;
  const slots: Partial<Record<string, EquipmentSlot>> = {
    top: 'top', clothing: 'top', pants: 'pants', footwear: 'footwear',
    'warm-hat': 'head', 'civilian-helmet': 'head', 'military-helmet': 'head',
    'shooters-earmuffs': 'ears', gloves: 'hands', 'work-gloves': 'hands', 'knee-pads': 'knees', 'elbow-pads': 'elbows',
    'military-vest': 'bodyArmor', 'leather-jacket': 'outerLayer', raincoat: 'outerLayer',
    'heavy-jacket': 'outerLayer',
  };
  return Object.hasOwn(slots, id) ? slots[id] : undefined;
}
type ItemSize = 'small' | 'medium' | 'large';
type Category = 'consumable' | 'equipment' | 'armor' | 'clothing' | 'tool' | 'vehicle' | 'weapon';

export type GearDefinition = Taggable & {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly description: string;
  readonly examination: string;
  readonly isPortable: boolean;
  readonly size?: ItemSize;
  readonly stackRule?: 'ration' | 'ammunition' | 'currency';
  readonly capacity?: { readonly slot: CapacitySlot; readonly bonus: number; readonly smallOnly?: boolean };
  readonly wornImmunities?: readonly DamageType[];
  readonly sleepingGear?: true;
  readonly restraint?: { readonly requiresHumanoid: true; readonly excludesSpectral: true };
  readonly armorBonus?: number;
  readonly clothingNote?: number | null;
  readonly baseDamage?: number;
  readonly ammunitionId?: string;
  readonly damageType?: DamageType;
  readonly notes?: string;
};

/** Defines one item, keeping the existing examination and pickup conventions. */
function item(id: string, name: string, category: Category, description: string,
  data: Partial<Pick<GearDefinition, 'tags' | 'armorBonus' | 'clothingNote' |
    'baseDamage' | 'damageType' | 'notes' | 'size' | 'stackRule' | 'capacity' | 'wornImmunities' | 'sleepingGear' | 'restraint'>> = {}): GearDefinition {
  return { id, name, category, description, examination: description,
    isPortable: category !== 'vehicle' && id !== 'hand-to-hand', ...data };
}

/** Defines a weapon with its authored tags, damage, and optional notes. */
function weapon(id: string, name: string, description: string, baseDamage: number,
  mode: 'melee' | 'ranged', labels: readonly string[], damageType?: DamageType,
  notes?: string): GearDefinition {
  const weaponTags: Tag[] = [tags.weapon, `neighborhood-watch:${mode}`,
    ...labels.map((label): Tag => `neighborhood-watch:${label}`)];
  const size = ['bow', 'compound-bow', 'crossbow', 'shotgun', 'carbine', 'rifle', 'assault-rifle'].includes(id)
    ? 'large' : labels.includes('large') ? 'large'
      : labels.includes('medium') ? 'medium' : 'small';
  return item(id, name, 'weapon', description, { baseDamage, damageType, tags: weaponTags, notes, size });
}

/** Neighborhood Watch gear definitions, keyed by the stable inventory and scene ID. */
function lightSource(id: string, name: string, description: string): GearDefinition {
  return item(id, name, 'equipment', description, { size: 'small', tags: [tags.lightSource, tags.battery, tags.electrical] });
}

export const gearTable = {
  money: item('money', 'Money', 'equipment', 'A bundle of usable currency.', { stackRule: 'currency' }),
  'stun-gun': item('stun-gun', 'Stun Gun', 'equipment', 'A handheld electrical stun device.',
    { tags: [tags.battery, tags.electrical] }),
  'sniper-rifle': weapon('sniper-rifle', 'Sniper Rifle', 'A precision rifle with a scope.', 2,
    'ranged', ['long-range', 'large'], 'piercing'),
  'bear-skin': item('bear-skin', 'Bear Skin', 'equipment', 'A heavy bear hide.', { size: 'large' }),
  'wolf-skin': item('wolf-skin', 'Wolf Skin', 'equipment', 'The hide of a wolf.', { size: 'medium' }),
  'deer-skin': item('deer-skin', 'Deer Skin', 'equipment', 'The hide of a deer.', { size: 'medium' }),
  antlers: item('antlers', 'Antlers', 'equipment', 'A pair of antlers.', { size: 'medium' }),
  'snow-shovel': item('snow-shovel', 'snow shovel', 'tool', 'Its handle is intact, and the blade is scuffed from use.', { tags: [tags.tool] }),
  flashlight: lightSource('flashlight', 'Flashlight', 'A portable flashlight with a scuffed casing and intact lens.'),
  'pen-light': lightSource('pen-light', 'Pen Light', 'A slim light with a pocket clip and a narrow beam.'),
  headlamp: lightSource('headlamp', 'Headlamp', 'A small lamp on an adjustable head strap.'),
  'camping-lantern': lightSource('camping-lantern', 'Camping Lantern', 'A compact battery lantern with a folding handle.'),
  'pocket-torch': lightSource('pocket-torch', 'Pocket Torch', 'A sturdy battery torch small enough for a coat pocket.'),
  'mobile-phone': item('mobile-phone', 'Cellphone', 'equipment', 'A battery powers the handset.', { tags: [tags.communications, tags.battery, tags.electrical] }),
  'bandages': item('bandages', 'bandage roll', 'consumable', 'The wrapper is still sealed.'),
  'work-gloves': item('work-gloves', 'pair of work gloves', 'clothing', 'The palms are reinforced.'),
  'food': item('food', 'Food', 'consumable', 'The food is still wrapped.', { stackRule: 'ration' }),
  'water': item('water', 'Water', 'consumable', 'The bottle is sealed.', { stackRule: 'ration' }),
  'clothing': item('clothing', 'discarded clothing', 'clothing', 'The clothing is worn but usable.'),
  'weapon': item('weapon', 'discarded weapon', 'weapon', 'It is scratched from use.', { tags: [tags.weapon] }),
  'book': item('book', 'discarded book', 'equipment', 'A few of its pages are creased.'),
  'small-bag': item('small-bag', 'Small Bag', 'equipment', 'A compact bag with a shoulder strap.',
    { capacity: { slot: 'bag', bonus: 2 } }),
  'adult-backpack': item('adult-backpack', 'Adult Backpack', 'equipment', 'All its pockets are empty.',
    { size: 'large', capacity: { slot: 'bag', bonus: 10 } }),
  'briefcase': item('briefcase', 'empty briefcase', 'equipment', 'The case is empty.'),
  'child-backpack': item('child-backpack', 'Child’s Backpack', 'equipment', 'There is nothing inside.',
    { size: 'medium', capacity: { slot: 'bag', bonus: 5 } }),
  'ammunition': item('ammunition', 'Ammunition', 'consumable', 'A supply of cartridges.', { stackRule: 'ammunition' }),
  'pistol-ammunition': item('pistol-ammunition', 'Pistol Ammunition', 'consumable', 'Pistol cartridges.',
    { stackRule: 'ammunition' }),
  'rifle-ammunition': item('rifle-ammunition', 'Rifle Ammunition', 'consumable', 'Rifle cartridges.',
    { stackRule: 'ammunition' }),
  'first-aid-supplies': item('first-aid-supplies', 'First Aid Supplies', 'consumable', 'Dressings and disposable medical supplies.'),
  'medicine': item('medicine', 'Medicine', 'consumable', 'A supply of packaged medication.'),
  'antitoxin': item('antitoxin', 'Antitoxin', 'consumable', 'A sealed dose of antitoxin.'),
  'fuel': item('fuel', 'Fuel', 'consumable', 'A capped container of fuel.'),
  'batteries': item('batteries', 'Batteries', 'consumable', 'A set of spare batteries.', { tags: [tags.battery] }),
  'building-materials': item('building-materials', 'Building Materials', 'consumable',
    'Lumber, hardware, and other supplies for securing a building.'),
  'repair-supplies': item('repair-supplies', 'Repair Supplies', 'consumable', 'Fasteners, tape, and small patching materials.'),
  'hygiene-supplies': item('hygiene-supplies', 'Hygiene Supplies', 'consumable', 'Basic supplies for washing and cleaning.'),
  'lockpicks': item('lockpicks', 'Lockpicks', 'equipment', 'A small set of picks and tension tools.'),
  'two-way-radio': item('two-way-radio', 'Two-Way Radio', 'equipment', 'A handheld radio for two-way communication.', { tags: [tags.communications, tags.battery, tags.electrical] }),
  'binoculars': item('binoculars', 'Binoculars', 'equipment', 'A compact pair of field binoculars.'),
  'street-map': item('street-map', 'Street Map', 'equipment', 'A folded map of the surrounding streets.'),
  'rope': item('rope', 'Rope', 'equipment', 'A coil of utility rope.', { size: 'medium', restraint: { requiresHumanoid: true, excludesSpectral: true } }),
  'gas-mask': item('gas-mask', 'Gas Mask', 'equipment', 'A face mask with a filter housing.'),
  bedroll: item('bedroll', 'Bedroll', 'equipment', 'Sleep indoors when sheltered and recover Health.', { sleepingGear: true }),
  'sleeping-bag': item('sleeping-bag', 'Sleeping Bag', 'equipment', 'Sleep indoors when sheltered and recover Health.', { sleepingGear: true }),
  'climbing-gear': item('climbing-gear', 'Climbing Gear', 'equipment', 'Climbing equipment that can also restrain an eligible humanoid.',
    { restraint: { requiresHumanoid: true, excludesSpectral: true } }),
  'first-aid-kit': item('first-aid-kit', 'First Aid Kit', 'equipment', 'Five field treatments. Spend the entire kit to treat one eligible wound.', { size: 'medium' }),
  'shooters-earmuffs': item('shooters-earmuffs', 'Shooter’s Earmuffs', 'equipment',
    'While worn, they protect against sound-based attacks and events.', { wornImmunities: ['sound'] }),
  'duty-belt': item('duty-belt', 'Duty Belt', 'equipment', 'Adds five slots for small items when worn.',
    { capacity: { slot: 'belt', bonus: 5, smallOnly: true } }),
  handcuffs: item('handcuffs', 'Handcuffs', 'equipment', 'Can restrain a humanoid that is not spectral.',
    { restraint: { requiresHumanoid: true, excludesSpectral: true } }),
  'fire-resistant-jacket': item('fire-resistant-jacket', 'Fire-Resistant Jacket', 'clothing',
    'A firefighter’s protective outer jacket.', { size: 'medium', capacity: { slot: 'outerLayer', bonus: 0 } }),
  'civilian-vest': item('civilian-vest', 'Civilian Vest', 'armor', 'A civilian protective vest.',
    { armorBonus: 1, capacity: { slot: 'outerLayer', bonus: 0 } }),
  'civilian-helmet': item('civilian-helmet', 'Civilian Helmet', 'armor', 'A civilian protective helmet.', { armorBonus: 1 }),
  'knee-pads': item('knee-pads', 'Knee Pads', 'armor', 'A pair of protective knee pads.', { armorBonus: 1 }),
  'elbow-pads': item('elbow-pads', 'Elbow Pads', 'armor', 'A pair of protective elbow pads.', { armorBonus: 1 }),
  'leather-jacket': item('leather-jacket', 'Leather Jacket', 'armor', 'A thick leather jacket.', { armorBonus: 1 }),
  'military-vest': item('military-vest', 'Military Vest', 'armor', 'A military protective vest.', { armorBonus: 2 }),
  'military-helmet': item('military-helmet', 'Military Helmet', 'armor', 'A military protective helmet.', { armorBonus: 2 }),
  'top': item('top', 'Top', 'clothing', 'An ordinary shirt.', { clothingNote: null }),
  'pants': item('pants', 'Pants', 'clothing', 'A pair of everyday pants.', { clothingNote: 1 }),
  'footwear': item('footwear', 'Footwear', 'clothing', 'A pair of shoes or boots.', { clothingNote: 1 }),
  'jacket': item('jacket', 'Jacket', 'clothing', 'A general-purpose jacket.',
    { clothingNote: 1, size: 'medium', capacity: { slot: 'outerLayer', bonus: 5 } }),
  'raincoat': item('raincoat', 'Raincoat', 'clothing', 'A coat designed to shed rain.', { clothingNote: 1 }),
  'trench-coat': item('trench-coat', 'Trench Coat', 'clothing', 'A long coat with deep pockets.',
    { size: 'large', capacity: { slot: 'outerLayer', bonus: 10 } }),
  'heavy-jacket': item('heavy-jacket', 'Heavy Jacket', 'clothing', 'A thick outer jacket.', { clothingNote: 1 }),
  'warm-hat': item('warm-hat', 'Warm Hat', 'clothing', 'An insulated hat.', { clothingNote: 2 }),
  'gloves': item('gloves', 'Gloves', 'clothing', 'A pair of warm gloves.', { clothingNote: 2 }),
  'homeowners-tools': item('homeowners-tools', 'Homeowner’s Tools', 'tool', 'A basic assortment of household tools.', { tags: [tags.tool] }),
  'woodworkers-tools': item('woodworkers-tools', 'Woodworker’s Tools', 'tool', 'Hand tools for shaping and joining wood.', { tags: [tags.tool] }),
  'electrical-tools': item('electrical-tools', 'Electrical Tools', 'tool', 'Insulated tools for electrical work.', { tags: [tags.tool] }),
  'electronics-tools': item('electronics-tools', 'Electronics Tools', 'tool', 'Precision tools for working on electronics.', { tags: [tags.tool] }),
  'vehicle-tools': item('vehicle-tools', 'Vehicle Tools', 'tool', 'Wrenches and service tools for vehicles.', { tags: [tags.tool] }),
  'medical-tools': item('medical-tools', 'Medical Tools', 'tool', 'Reusable instruments for medical work.', { tags: [tags.tool] }),
  'motorcycle': item('motorcycle', 'Motorcycle', 'vehicle', 'A two-wheeled motor vehicle.'),
  'bicycle': item('bicycle', 'Bicycle', 'vehicle', 'A pedal-powered bicycle.'),
  'consumer-car': item('consumer-car', 'Consumer Car', 'vehicle', 'An ordinary passenger car.'),
  'light-military-vehicle': item('light-military-vehicle', 'Light Military Vehicle', 'vehicle', 'A light military transport vehicle.'),
  'heavy-military-vehicle': item('heavy-military-vehicle', 'Heavy Military Vehicle', 'vehicle', 'A heavy military transport vehicle.'),
  'armored-car': item('armored-car', 'Armored Car', 'vehicle', 'A reinforced road vehicle.'),
  'construction-vehicle': item('construction-vehicle', 'Construction Vehicle', 'vehicle', 'Heavy equipment used on construction sites.'),
  'broken-down-vehicle': item('broken-down-vehicle', 'Broken-Down Vehicle', 'vehicle', 'A broken-down vehicle stands with its hood ajar.'),
  'working-vehicle': item('working-vehicle', 'Working Vehicle', 'vehicle', 'A working vehicle is parked beside the road.'),
  'hand-to-hand': weapon('hand-to-hand', 'Hand to Hand', 'An unarmed strike.', 0, 'melee', ['blunt', 'small'], 'blunt'),
  'brass-knuckles': weapon('brass-knuckles', 'Brass Knuckles', 'A metal grip for striking.', 1, 'melee', ['blunt', 'small'], 'blunt'),
  'shard-of-glass': weapon('shard-of-glass', 'Shard of Glass', 'A jagged piece of broken glass.', 1, 'melee', ['sharp', 'slash', 'stab', 'small', 'improvised'], 'slashing'),
  'broken-bottle': weapon('broken-bottle', 'Broken Bottle', 'A bottle with a jagged broken edge.', 1, 'melee', ['sharp', 'slash', 'stab', 'small', 'improvised'], 'slashing'),
  'kitchen-knife': weapon('kitchen-knife', 'Kitchen Knife', 'A small knife with a sharp blade.', 1, 'melee', ['blade', 'sharp', 'slash', 'stab', 'small', 'bladed'], 'piercing'),
  'combat-knife': weapon('combat-knife', 'Combat Knife', 'A sturdy knife made for close combat.', 2, 'melee', ['blade', 'sharp', 'slash', 'stab', 'medium'], 'piercing'),
  'hatchet': weapon('hatchet', 'Hatchet', 'A compact chopping tool.', 1, 'melee', ['sharp', 'chop', 'small', 'tool'], 'slashing'),
  'ax': weapon('ax', 'Ax', 'A long-handled chopping tool.', 2, 'melee', ['sharp', 'chop', 'large', 'tool'], 'slashing'),
  'cheap-sword': weapon('cheap-sword', 'Cheap Sword', 'An inexpensive, fragile sword.', 2, 'melee', ['blade', 'sharp', 'slash', 'stab', 'large', 'fragile', 'martial-arts'], 'slashing'),
  'real-sword': weapon('real-sword', 'Real Sword', 'A functional sword with a sharpened blade.', 2, 'melee', ['blade', 'sharp', 'slash', 'stab', 'large', 'martial-arts'], 'slashing'),
  'baseball-bat': weapon('baseball-bat', 'Baseball Bat', 'A sturdy bat.', 2, 'melee', ['blunt', 'medium', 'sturdy'], 'blunt'),
  'bo-staff': weapon('bo-staff', 'Bo Staff', 'A long wooden staff.', 2, 'melee', ['blunt', 'large', 'sturdy', 'wood', 'martial-arts'], 'blunt'),
  'metal-pipe': weapon('metal-pipe', 'Metal Pipe', 'A sturdy length of metal pipe.', 2, 'melee', ['blunt', 'medium', 'sturdy'], 'blunt'),
  baton: weapon('baton', 'Baton', 'A sturdy striking baton.', 2, 'melee', ['blunt', 'medium', 'sturdy'], 'blunt'),
  'blunt-martial-arts-weapon': weapon('blunt-martial-arts-weapon', 'Blunt Martial Arts Weapon', 'A sturdy martial arts striking weapon.',
    2, 'melee', ['blunt', 'medium', 'sturdy', 'martial-arts'], 'blunt'),
  'bladed-martial-arts-weapon': weapon('bladed-martial-arts-weapon', 'Bladed Martial Arts Weapon', 'A large training-style weapon with a sharp edge.',
    2, 'melee', ['blade', 'slash', 'stab', 'large', 'martial-arts'], 'slashing'),
  'wooden-stake': weapon('wooden-stake', 'Wooden Stake', 'A sharpened improvised stake.',
    1, 'melee', ['stab', 'small', 'improvised', 'vampire'], 'piercing'),
  'screwdriver': weapon('screwdriver', 'Screwdriver', 'A screwdriver with a narrow tip.', 0, 'melee', ['stab', 'small', 'tool'], 'piercing'),
  'cheap-katana': weapon('cheap-katana', 'Cheap Katana', 'An inexpensive katana suitable for parrying and blocking.', 2, 'melee', ['blade', 'sharp', 'slash', 'stab', 'medium', 'bladed'], 'slashing'),
  'sickle': weapon('sickle', 'Sickle', 'A curved blade used by the Possessed Scarecrow.', 1, 'melee', ['blade', 'sharp', 'slash', 'tool', 'bladed'], 'slashing'),
  'bow': weapon('bow', 'Bow', 'A bow drawn by hand.', 1, 'ranged', ['manual', 'short-range']),
  'crossbow': weapon('crossbow', 'Crossbow', 'A stock-mounted bow that fires bolts.', 2, 'ranged', ['manual', 'long-range']),
  'compound-bow': weapon('compound-bow', 'Compound Bow', 'A bow with a pulley system.', 2, 'ranged', ['manual', 'long-range']),
  'small-pistol': {
    ...weapon('small-pistol', 'Small Pistol', 'A compact handgun.', 1, 'ranged',
      ['short-range'], 'piercing'),
    ammunitionId: 'pistol-ammunition',
  },
  'large-pistol': weapon('large-pistol', 'Large Pistol', 'A large handgun.', 2, 'ranged', ['short-range']),
  'shotgun': weapon('shotgun', 'Shotgun', 'A shoulder-fired shotgun.', 3, 'ranged', ['short-range']),
  'carbine': weapon('carbine', 'Carbine', 'A compact shoulder-fired firearm.', 2, 'ranged', ['medium-range']),
  'rifle': weapon('rifle', 'Rifle', 'A long-barreled shoulder-fired firearm.', 2, 'ranged', ['long-range']),
  'assault-rifle': weapon('assault-rifle', 'Assault Rifle', 'A military-pattern rifle.', 3, 'ranged', ['long-range']),
  'grenade': weapon('grenade', 'Grenade', 'A handheld explosive.', 4, 'ranged', ['thrown', 'blast', 'short-range'], undefined, 'Affects groups of enemies.'),
} as const;

export type GearId = keyof typeof gearTable;

export type GearInstance = Taggable & {
  readonly id: string;
  readonly gearId: GearId;
  readonly quantity?: number;
};

/** Looks up a catalog item by the ID carried in an inventory stack or scene. */
export function findGear(itemId: InventoryStack['itemId']): GearDefinition | undefined {
  return Object.hasOwn(gearTable, itemId) ? gearTable[itemId as GearId] : undefined;
}
