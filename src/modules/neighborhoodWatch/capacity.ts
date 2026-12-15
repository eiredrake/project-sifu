import { equipWeapon, migrateEquippedWeapon } from './weaponEquipment';
import { equipmentSlot, findGear, type EquipmentSlot } from './gear';
import type { CarriedStack, NeighborhoodWatchState } from './state';

const baseSlots = 10;
const rationsPerSlot = 5;
const slotsBySize = { small: 1, medium: 2, large: 3 };
const storageSlots = ['bag', 'outerLayer'] as const;
export const inventoryActionPrefix = 'inventory:';

/** Counts capacity and aggregates ration and ammunition stacks across instance boundaries. */
export function carryingCapacity(session: Pick<NeighborhoodWatchState, 'inventory' | 'capacityGear'>) {
  const total = storageSlots.reduce((sum, slot) =>
    sum + (findGear(session.capacityGear?.[slot]?.itemId ?? '')?.capacity?.bonus ?? 0), baseSlots);
  const grouped = new Map<string, number>();
  let used = 0;
  for (const { itemId, quantity } of session.inventory) {
    if (quantity <= 0) continue;
    const gear = findGear(itemId);
    if (gear?.stackRule) grouped.set(itemId, (grouped.get(itemId) ?? 0) + quantity);
    else used += slotsBySize[gear?.size ?? 'small'] * quantity;
  }
  for (const [itemId, quantity] of grouped) {
    used += findGear(itemId)?.stackRule === 'ammunition' ? 1 : Math.ceil(quantity / rationsPerSlot);
  }
  return { total, used, available: Math.max(0, total - used), excess: Math.max(0, used - total) };
}

/** Presents capacity and individual carried or equipped stacks. */
export function inventoryDisplay(session: NeighborhoodWatchState) {
  const { used, total, excess } = carryingCapacity(session);
  const value = used + ' / ' + total + ' slots used' + (excess ? ' (' + excess + ' over capacity)' : '');
  const items = [
    ...session.inventory.map(({ itemId, quantity }) => (findGear(itemId)?.name ?? itemId) + ' ×' + quantity),
    ...[session.equippedWeaponStack, ...Object.values(session.capacityGear ?? {})].flatMap((stack) =>
      stack ? [stack] : []).map(({ itemId }) =>
      (findGear(itemId)?.name ?? itemId) + ' (equipped)'),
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
    const updated = equipWeapon(session, key);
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

/** Builds an action reference that detects changes to the displayed stack. */
export function stackReference(stack: CarriedStack): string {
  return encodeURIComponent(JSON.stringify([stack.itemId, stack.instanceId, stack.quantity]));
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
