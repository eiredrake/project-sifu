import type { ModuleForm } from '../../engine/moduleForm';
import { carryingCapacity, requireSpace } from './capacity';
import { spendPoints } from './customization';
import { examineItem } from './inventoryRows';
import { equipmentSlot, gearTable, type GearId } from './gear';
import type { NeighborhoodWatchState } from './state';

export const starterKitActionPrefix = 'creation:kit:';
export const extraGearActionPrefix = 'creation:extra-gear:';
export const examineExtraGearPrefix = extraGearActionPrefix + 'examine:';

// Provisional starting cash and prices for playtesting.
export const startingGearBudget = 60;
const gearPrices = {
  food: 2, water: 2,
  'cheap-katana': 30, 'kitchen-knife': 8, 'brass-knuckles': 10, 'baseball-bat': 12,
  'civilian-vest': 25, 'civilian-helmet': 15, lockpicks: 12, flashlight: 8, rope: 10,
} as const satisfies Partial<Record<GearId, number>>;
export type ExtraGearId = keyof typeof gearPrices;

/** Validates optional draft purchases independently of customization points. */
export function isExtraStartingGear(value: unknown, prices?: unknown): boolean {
  const purchases = value === undefined ? [] : value;
  if (!Array.isArray(purchases) || !purchases.every((id: unknown) =>
    typeof id === 'string' && Object.hasOwn(gearPrices, id)) ||
    new Set(purchases).size !== purchases.length) return false;
  if (prices !== undefined && (!prices || typeof prices !== 'object' || Array.isArray(prices) ||
      !Object.entries(prices).every(([id, price]) =>
        purchases.includes(id) && Number.isSafeInteger(price) && price > 0))) return false;
  const saved = prices as Partial<Record<ExtraGearId, number>> | undefined;
  return purchases.reduce((total, id: ExtraGearId) =>
    total + (saved?.[id] ?? gearPrices[id]), 0) <= startingGearBudget;
}

/** Returns unspent starting funds after the current draft purchases. */
function fundsLeft(session: NeighborhoodWatchState): number {
  return (session.extraStartingGear ?? []).reduce((left, id) =>
    left - (session.extraStartingGearPrices?.[id] ?? gearPrices[id]), startingGearBudget);
}

/** Describes the shop's choices and current spending balance. */
export function extraGearField(session: NeighborhoodWatchState): ModuleForm['fields'][number] {
  const { used, total } = carryingCapacity(previewStarterKit(session));
  return { id: 'extra-starting-gear', label: 'Extra Starting Gear', kind: 'inventory-list',
    counter: { primary: '$' + fundsLeft(session) + ' remaining', secondary: used + '/' + total + ' slots used' },
    rows: (Object.keys(gearPrices) as ExtraGearId[]).map((id) => {
      const selected = session.extraStartingGear?.includes(id) ?? false;
      const { name, stackRule } = gearTable[id];
      const verb = selected ? 'Sell Back' : 'Buy';
      const price = selected ? session.extraStartingGearPrices?.[id] ?? gearPrices[id] : gearPrices[id];
      const { used: slots } = carryingCapacity({ inventory: [{ itemId: id, quantity: 1 }] });
      return { id, name, quantity: selected ? 1 : 0,
        detail: '$' + price + ' · ' + (stackRule === 'ration' ? 'Stacks with rations' :
          slots + (slots === 1 ? ' slot' : ' slots')),
        commands: [
          { kind: 'Examine', id: examineExtraGearPrefix + id, label: 'Examine ' + name },
          { kind: verb, id: extraGearActionPrefix + (selected ? 'remove:' : 'add:') + id,
            label: verb + ' ' + name },
        ] };
    }) };
}

/** Opens the Inventory details view for a shop item without changing the draft. */
export function examineExtraGear(session: NeighborhoodWatchState, actionId: string): ModuleForm {
  const id = actionId.slice(examineExtraGearPrefix.length) as ExtraGearId;
  if (session.isCharacterCreated || !Object.hasOwn(gearPrices, id)) {
    throw new Error('That starting gear choice is unavailable.');
  }
  const gear = gearTable[id];
  return examineItem(actionId, gear.name, gear.examination);
}

/** Atomically adds or refunds a draft gear purchase after validating the projection. */
export function selectExtraGear(session: NeighborhoodWatchState, action: string): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const [verb, item] = action.slice(extraGearActionPrefix.length).split(':');
  const id = item as ExtraGearId;
  const purchases = session.extraStartingGear ?? [];
  if (!Object.hasOwn(gearPrices, id) || (verb !== 'add' && verb !== 'remove') ||
      purchases.includes(id) !== (verb === 'remove')) throw new Error('That starting gear choice has changed.');
  if (verb === 'add' && fundsLeft(session) < gearPrices[id]) throw new RangeError('Not enough starting funds.');
  const extraStartingGearPrices = { ...session.extraStartingGearPrices };
  if (verb === 'add') extraStartingGearPrices[id] = gearPrices[id];
  else delete extraStartingGearPrices[id];
  const updated = { ...session, extraStartingGearPrices, extraStartingGear: verb === 'add'
    ? [...purchases, id] : purchases.filter((purchase) => purchase !== id) };
  requireSpace(previewStarterKit(updated));
  return updated;
}
type StarterKit = {
  readonly name: string;
  readonly cost: number;
  readonly items: readonly GearId[];
  readonly worn?: GearId;
  readonly pistolRounds?: number;
};

const kits = {
  scavenger: { name: 'Scavenger', cost: 0, items: ['small-bag', 'flashlight', 'batteries'] },
  'street-fighter': { name: 'Street Fighter', cost: 0, items: ['baseball-bat', 'leather-jacket'] },
  firefighter: { name: 'Firefighter', cost: 2, worn: 'fire-resistant-jacket', items: ['ax', 'civilian-helmet', 'two-way-radio'] },
  'gang-member': { name: 'Gang Member', cost: 1, pistolRounds: 6, items: ['leather-jacket', 'kitchen-knife', 'small-pistol'] },
  'police-officer': { name: 'Police Officer', cost: 3, pistolRounds: 6, worn: 'civilian-vest', items: ['small-pistol', 'two-way-radio', 'handcuffs', 'first-aid-kit'] },
  emt: { name: 'Emergency Medical Technician (EMT)', cost: 3, items: ['first-aid-kit', 'medicine', 'antitoxin'] },
} as const satisfies Record<string, StarterKit>;

export type StarterKitId = keyof typeof kits;

/** Validates the saved ID and paid cost, accepting old saves with free kits. */
export function isStarterKitSelection(id: unknown, cost: unknown): boolean {
  if (id === undefined) return cost === undefined;
  if (typeof id !== 'string' || !Object.hasOwn(kits, id)) return false;
  return (cost === undefined ? 0 : cost) === kits[id as StarterKitId].cost;
}

/** Adds kit items to the draft loadout, topping each starter ration up to three. */
function loadout(session: NeighborhoodWatchState, id: StarterKitId): NeighborhoodWatchState {
  const { items, worn, pistolRounds }: StarterKit = kits[id];
  const capacityGear = { ...session.capacityGear };
  const inventory = [...session.inventory];
  for (const itemId of ['food', 'water'] as const) {
    const quantity = inventory.reduce((total, stack) => total + (stack.itemId === itemId ? stack.quantity : 0), 0);
    const purchased = session.extraStartingGear?.includes(itemId) ? 1 : 0;
    const added = Math.max(0, 3 - quantity) + purchased;
    if (added === 0) continue;
    const index = inventory.findIndex((stack) => stack.itemId === itemId);
    if (index < 0) inventory.push({ itemId, quantity: added });
    else inventory[index] = { ...inventory[index], quantity: inventory[index].quantity + added };
  }
  for (const itemId of [...items, ...(worn === undefined ? [] : [worn]), 'top', 'pants', 'footwear']) {
    const stack = { itemId, quantity: 1 };
    const slot = equipmentSlot(itemId);
    if (slot && slot !== 'bag' && !capacityGear[slot]) capacityGear[slot] = stack;
    else inventory.push(stack);
  }
  if (pistolRounds) inventory.push({ itemId: 'pistol-ammunition', quantity: pistolRounds });
  for (const itemId of session.extraStartingGear ?? []) {
    if (gearTable[itemId].stackRule === 'ration') continue;
    inventory.push({ itemId, quantity: 1, instanceId: 'starter-purchase-' + itemId });
  }
  return { ...session, inventory, capacityGear };
}

/** Previews the selected loadout without granting it to the draft. */
export function previewStarterKit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  return loadout(session, session.starterKitId ?? 'scavenger');
}

/** Lists kit contents and customization-point costs. */
export function starterKitFields(session: NeighborhoodWatchState):
  readonly Extract<ModuleForm['fields'][number], { kind: 'choice' }>[] {
  return (Object.keys(kits) as StarterKitId[]).map((id) => {
    const kit: StarterKit = kits[id];
    const selected = (session.starterKitId ?? 'scavenger') === id;
    const price = kit.cost === 0 ? 'Free' : kit.cost + (kit.cost === 1 ? ' point' : ' points');
    const names = [...kit.items, ...(kit.worn ? [kit.worn] : []), 'top', 'pants', 'footwear']
      .map((item: string) => {
        const slot = equipmentSlot(item);
        return gearTable[item as GearId].name + (slot && slot !== 'bag' && !session.capacityGear?.[slot] ? ' (worn)' : '');
      });
    return { id, label: kit.name, kind: 'choice',
      description: [...names, '3 Food', '3 Water',
        ...(kit.pistolRounds ? [kit.pistolRounds + ' rounds of Pistol Ammunition'] : [])].join(', '),
      preview: price,
      action: { id: starterKitActionPrefix + id, label: selected ? 'Selected' : 'Select', disabled: selected },
    };
  });
}

/** Charges only the net cost of a kit switch and saves the choice with the balance. */
export function selectStarterKit(session: NeighborhoodWatchState, actionId: string): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const id = actionId.slice(starterKitActionPrefix.length) as StarterKitId;
  if (!actionId.startsWith(starterKitActionPrefix) || !Object.hasOwn(kits, id)) {
    throw new Error('That starter kit is unavailable.');
  }
  const starterKitCost = kits[id].cost;
  const fields = session.character.fields;
  const unspentPoints = spendPoints(fields.unspentPoints, starterKitCost - (session.starterKitCost ?? 0));
  requireSpace(loadout(session, id));
  return { ...session, starterKitId: id, starterKitCost,
    character: { ...session.character, fields: { ...fields, unspentPoints } } };
}

/** Grants the chosen kit during finalization without charging for it again. */
export function grantStarterKit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const starterKitId = session.starterKitId ?? 'scavenger';
  if (!isExtraStartingGear(session.extraStartingGear, session.extraStartingGearPrices)) {
    throw new RangeError('The extra starting gear exceeds the starting budget or is unavailable.');
  }
  const loaded = loadout(session, starterKitId);
  requireSpace(loaded);
  return { ...loaded, starterKitId, starterKitCost: kits[starterKitId].cost };
}

/** Replaces carried and equipped gear with the original kit and validates the resulting loadout. */
export function restoreStarterKit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const restored = previewStarterKit({ ...session, inventory: [], capacityGear: undefined,
    equippedWeaponId: undefined, equippedWeaponStack: undefined });
  requireSpace(restored);
  return restored;
}
