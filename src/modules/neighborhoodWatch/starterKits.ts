import type { ModuleForm } from '../../engine/moduleForm';
import { carryingCapacity, requireSpace } from './capacity';
import { spendPoints } from './customization';
import { equipmentSlot, gearTable, type GearId } from './gear';
import type { NeighborhoodWatchState } from './state';

export const starterKitActionPrefix = 'creation:kit:';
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
    if (quantity >= 3) continue;
    const index = inventory.findIndex((stack) => stack.itemId === itemId);
    if (index < 0) inventory.push({ itemId, quantity: 3 });
    else inventory[index] = { ...inventory[index], quantity: inventory[index].quantity + 3 - quantity };
  }
  for (const itemId of [...items, ...(worn === undefined ? [] : [worn]), 'top', 'pants', 'footwear']) {
    const stack = { itemId, quantity: 1 };
    const slot = equipmentSlot(itemId);
    if (slot && slot !== 'bag' && !capacityGear[slot]) capacityGear[slot] = stack;
    else inventory.push(stack);
  }
  if (pistolRounds) inventory.push({ itemId: 'pistol-ammunition', quantity: pistolRounds });
  return { ...session, inventory, capacityGear };
}

/** Previews the selected loadout without granting it to the draft. */
export function previewStarterKit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  return loadout(session, session.starterKitId ?? 'scavenger');
}

/** Lists kit contents, prices, and the resulting carried inventory. */
export function starterKitFields(session: NeighborhoodWatchState):
  readonly Extract<ModuleForm['fields'][number], { kind: 'choice' }>[] {
  return (Object.keys(kits) as StarterKitId[]).map((id) => {
    const kit: StarterKit = kits[id];
    const selected = (session.starterKitId ?? 'scavenger') === id;
    const { used, total } = carryingCapacity(loadout(session, id));
    const price = kit.cost === 0 ? 'Free' : kit.cost + (kit.cost === 1 ? ' point' : ' points');
    const names = [...kit.items, ...(kit.worn ? [kit.worn] : []), 'top', 'pants', 'footwear']
      .map((item: string) => {
        const slot = equipmentSlot(item);
        return gearTable[item as GearId].name + (slot && slot !== 'bag' && !session.capacityGear?.[slot] ? ' (worn)' : '');
      });
    return { id, label: kit.name, kind: 'choice',
      description: [...names, '3 Food', '3 Water',
        ...(kit.pistolRounds ? [kit.pistolRounds + ' rounds of Pistol Ammunition'] : [])].join(', '),
      preview: used + ' / ' + total + ' slots used · ' + price,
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
