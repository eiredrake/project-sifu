import { equipWeapon, migrateEquippedWeapon } from './weaponEquipment';
export { stackReference } from './inventoryStack';
import { stackName, stackReference } from './inventoryStack';
import { equipmentSlot, findGear, type EquipmentSlot } from './gear';
import type { CarriedStack, NeighborhoodWatchState } from './state';

const baseSlots = 10;
const rationsPerSlot = 5;
const slotsBySize = { small: 1, medium: 2, large: 3 };
const storageSlots = ['bag', 'outerLayer', 'belt'] as const;
export const inventoryActionPrefix = 'inventory:';

/** Counts capacity and aggregates ration and ammunition stacks across instance boundaries. */
export function carryingCapacity(session: Pick<NeighborhoodWatchState, 'inventory' | 'capacityGear'>) {
  const bonuses = storageSlots.flatMap((slot) => findGear(session.capacityGear?.[slot]?.itemId ?? '')?.capacity ?? []);
  const unrestricted = baseSlots + bonuses.reduce((sum, bonus) => sum + (bonus.smallOnly ? 0 : bonus.bonus), 0);
  const restricted = bonuses.reduce((sum, bonus) => sum + (bonus.smallOnly ? bonus.bonus : 0), 0);
  const total = unrestricted + restricted;
  const grouped = new Map<string, number>();
  let used = 0;
  let nonSmall = 0;
  for (const { itemId, quantity } of session.inventory) {
    if (quantity <= 0) continue;
    const gear = findGear(itemId);
    if (gear?.stackRule) grouped.set(itemId, (grouped.get(itemId) ?? 0) + quantity);
    else {
      const size = gear?.size ?? 'small';
      const slots = slotsBySize[size] * quantity;
      used += slots;
      if (size !== 'small') nonSmall += slots;
    }
  }
  for (const [itemId, quantity] of grouped) {
    const gear = findGear(itemId);
    const slots = gear?.stackRule === 'ration' ? Math.ceil(quantity / rationsPerSlot) : 1;
    used += slots;
    if (gear?.size && gear.size !== 'small') nonSmall += slots;
  }
  return { total, used, restricted, available: Math.max(0, total - used),
    excess: Math.max(0, used - total, nonSmall - unrestricted) };
}

/** Presents capacity and individual carried or equipped stacks. */
export function inventoryDisplay(session: NeighborhoodWatchState) {
  const { used, total, excess, restricted } = carryingCapacity(session);
  const value = used + ' / ' + total + ' slots used' +
    (restricted ? ' (' + restricted + ' small-item slots)' : '') + (excess ? ' (' + excess + ' over capacity)' : '');
  const items = [
    ...session.inventory.map((stack) => stackName(stack) + ' ×' + stack.quantity),
    ...[session.equippedWeaponStack, ...Object.values(session.capacityGear ?? {})].flatMap((stack) =>
      stack ? [stack] : []).map((stack) => stackName(stack) + ' (equipped)'),
  ];
  return { value, items };
}

/** Rejects an inventory change that would exceed the resulting capacity. */
export function requireSpace(session: Pick<NeighborhoodWatchState, 'inventory' | 'capacityGear'>): void {
  const { excess } = carryingCapacity(session);
  if (excess) throw new RangeError('Free up ' + excess + (excess === 1 ? ' slot.' : ' slots.'));
}

/** Transfers one copy between carried inventory and its capacity slot, or discards a chosen stack. */
export function changeInventory(session: NeighborhoodWatchState, actionId: string): NeighborhoodWatchState {
  if (!session.isCharacterCreated) throw new Error('Finish creating the character first.');
  session = migrateEquippedWeapon(session);
  const [verb, key, expected] = actionId.slice(inventoryActionPrefix.length).split(':');
  if (verb === 'weapon') {
    const updated = equipWeapon(session, key, expected);
    requireSpace(updated);
    return updated;
  }
  if (verb === 'discard-weapon') {
    if (!session.equippedWeaponStack || stackReference(session.equippedWeaponStack) !== key) {
      throw new Error('That weapon has changed.');
    }
    return { ...session, equippedWeaponStack: undefined, equippedWeaponId: undefined };
  }
  const inventory = [...session.inventory];
  const capacityGear = { ...session.capacityGear };
  if (verb === 'remove') {
    const slot = key as EquipmentSlot;
    const equipped = Object.hasOwn(capacityGear, slot) ? capacityGear[slot] : undefined;
    if (!slot || !equipped || stackReference(equipped) !== expected) throw new Error('That item has changed.');
    inventory.push(equipped);
    delete capacityGear[slot];
  } else {
    const index = /^\d+$/.test(key) ? Number(key) : -1;
    const stack = inventory[index];
    if (!stack || stackReference(stack) !== expected) throw new Error('That item has changed.');
    if (verb === 'discard') {
      inventory.splice(index, 1);
      return { ...session, inventory };
    }
    const slot = equipmentSlot(stack.itemId);
    if (verb !== 'equip' || !slot) throw new Error('That item cannot be equipped for capacity.');
    if (stack.quantity > 1) inventory[index] = { ...stack, instanceId: undefined, quantity: stack.quantity - 1 };
    else inventory.splice(index, 1);
    const previous = capacityGear[slot];
    if (previous) inventory.push(previous);
    capacityGear[slot] = { ...stack, quantity: 1 };
  }
  requireSpace({ inventory, capacityGear });
  return { ...session, inventory, capacityGear };
}

/** Validates equipped capacity stacks without rejecting legacy overloaded inventory. */
export function isCapacityGear(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([slot, stack]: [string, unknown]) => {
    if (typeof stack !== 'object' || stack === null || Array.isArray(stack)) return false;
    const item = stack as Partial<CarriedStack>;
    return typeof item.itemId === 'string' &&
      item.quantity === 1 && equipmentSlot(item.itemId) === slot &&
      (item.instanceId === undefined || typeof item.instanceId === 'string');
  });
}
