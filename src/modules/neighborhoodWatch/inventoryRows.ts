import type { InventoryCommand, InventoryRow } from '../../engine/gameViews';
import type { ModuleForm } from '../../engine/moduleForm';
import { carryingCapacity, inventoryActionPrefix, requireSpace } from './capacity';
import { equipmentSlot, findGear } from './gear';
import { isLightSource, toggleCarriedLight } from './lightSources';
import { poolMaximum } from './creationOptions';
import { logSurvival, useRation } from './survival';
import { stackName, stackReference } from './inventoryStack';
import type { CarriedStack, NeighborhoodWatchState } from './state';
import { isCarriedWeapon, weaponEquipPrefix, weaponRenamePrefix } from './weaponEquipment';

export const useInventoryPrefix = 'inventory:use:';
export const examineInventoryPrefix = 'inventory:examine:';
export const discardInventoryPrefix = 'inventory:confirm-discard:';

/** Presents applicable actions using a reference to the current copy or stack. */
export function inventoryRows(session: NeighborhoodWatchState, fighting: boolean): readonly InventoryRow[] {
  const carried = session.inventory.map((stack, index) => ({ key: String(index), stack }));
  const worn = Object.entries(session.capacityGear ?? {}).map(([slot, stack]) => ({ key: 'worn-' + slot, stack }));
  const equipped = session.equippedWeaponStack ? [{ key: 'equipped', stack: session.equippedWeaponStack }] : [];
  return [...equipped, ...worn, ...carried].map(({ key, stack }) => {
    const name = stackName(stack);
    const ref = key + ':' + stackReference(stack);
    const isEquipped = key === 'equipped';
    const isWorn = key.startsWith('worn-');
    const weapon = isCarriedWeapon(stack.itemId);
    const equip = (kind: InventoryCommand, id: string, label = kind + ' ' + name) => ({ kind, id, label });
    return { id: ref, name, quantity: stack.quantity,
      ...(stack.itemId === 'first-aid-kit' ? { detail: (stack.firstAidUses ?? 5) + ' uses per kit' } : {}),
      status: isEquipped ? 'Equipped' : isWorn ? 'Worn' : undefined,
      commands: [
        ...(findGear(stack.itemId) ? [equip('Examine', examineInventoryPrefix + ref)] : []),
        ...(isEquipped ? [equip('Unequip', weaponEquipPrefix + 'unarmed:' + stackReference(stack))]
          : weapon ? [equip('Equip', weaponEquipPrefix + ref)]
          : fighting ? [] : isWorn ? [equip('Unequip', inventoryActionPrefix + 'remove:' +
            key.slice('worn-'.length) + ':' + stackReference(stack))]
            : equipmentSlot(stack.itemId) ? [equip('Equip', inventoryActionPrefix + 'equip:' + ref)] : []),
        ...(weapon ? [equip('Rename', weaponRenamePrefix + ref,
          'Rename ' + name + (isEquipped ? ' (equipped)' : ''))] : []),
        ...(!fighting && !isEquipped && !isWorn && (['water', 'food', 'first-aid-kit'].includes(stack.itemId) || isLightSource(stack.itemId))
          ? [equip('Use', useInventoryPrefix + ref)] : []),
        ...(!fighting ? [equip('Discard', discardInventoryPrefix + ref, 'Discard ' + name + ' ×' + stack.quantity)] : []),
      ],
    };
  });
}

/** Locates the exact displayed stack and rejects stale commands. */
function targetStack(session: NeighborhoodWatchState, reference: string) {
  const [key, expected] = reference.split(':');
  const slot = key.startsWith('worn-') ? key.slice('worn-'.length) : undefined;
  const index = /^\d+$/.test(key) ? Number(key) : -1;
  const worn = session.capacityGear as Readonly<Record<string, CarriedStack | undefined>> | undefined;
  const stack = key === 'equipped' ? session.equippedWeaponStack : slot && worn && Object.hasOwn(worn, slot)
    ? worn[slot] : session.inventory[index];
  if (!session.isCharacterCreated || !stack || stackReference(stack) !== expected) {
    throw new Error('That inventory item has changed. Open its actions again.');
  }
  return { stack, key, slot, index };
}

/** Uses the current carried stack and rejects stale references. */
export function useInventoryItem(session: NeighborhoodWatchState, id: string): NeighborhoodWatchState {
  const { index } = targetStack(session, id.slice(useInventoryPrefix.length));
  if (index < 0) throw new Error('That item cannot be used.');
  if (isLightSource(session.inventory[index].itemId)) return toggleCarriedLight(session);
  const stack = session.inventory[index];
  if (stack.itemId !== 'first-aid-kit') return useRation(session, index);
  const fields = session.character.fields;
  if (fields.health <= 0 || fields.health >= poolMaximum(fields, 'health')) {
    throw new Error('First aid is unavailable at this Health.');
  }
  const inventory = [...session.inventory];
  const uses = (stack.firstAidUses ?? 5) - 1;
  const remaining = stack.quantity > 1 ? [{ ...stack, quantity: stack.quantity - 1, instanceId: undefined }] : [];
  inventory.splice(index, 1, ...(uses > 0 ? [{ ...stack, quantity: 1, firstAidUses: uses }] : []), ...remaining);
  return logSurvival({ ...session, inventory, character: { ...session.character,
    fields: { ...fields, health: fields.health + 1 },
  } }, ['You use the First Aid Kit and recover 1 Health.']);
}

/** Presents an item's read-only details in the shared inventory prompt. */
export function examineItem(id: string, name: string, description: string): ModuleForm {
  return { id, title: name, presentation: 'prompt', submitLabel: '', fields: [
    { id: 'details', kind: 'display', label: '', value: description },
  ] };
}

/** Opens a themed read-only details prompt or a discard confirmation. */
export function inventoryPrompt(session: NeighborhoodWatchState, id: string): ModuleForm {
  const discard = id.startsWith(discardInventoryPrefix);
  const { stack } = targetStack(session, id.slice(
    (discard ? discardInventoryPrefix : examineInventoryPrefix).length));
  const gear = findGear(stack.itemId);
  const name = stackName(stack);
  if (!discard) return examineItem(id, name, gear?.examination ?? name);
  return { id, title: 'Discard ' + name, presentation: 'prompt', submitLabel: 'Discard', fields: [
      { id: 'details', kind: 'display', label: '', value: 'You are carrying ' + stack.quantity + ' × ' + name + '.' },
      ...(stack.quantity > 1 ? [{ id: 'quantity', kind: 'text' as const,
        label: 'Quantity to discard (1–' + stack.quantity + ')', value: '1' }] : []),
    ] };
}

/** Removes a validated quantity after confirmation and checks worn capacity changes. */
export function discardInventory(session: NeighborhoodWatchState, id: string, value?: string): NeighborhoodWatchState {
  const { stack, key, slot, index } = targetStack(session, id.slice(discardInventoryPrefix.length));
  const quantity = stack.quantity === 1 && value === undefined ? 1 : Number(value);
  if ((value !== undefined && !/^\d+$/.test(value.trim())) ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > stack.quantity) {
    throw new RangeError('Choose a whole quantity from 1 to ' + stack.quantity + '.');
  }
  if (key === 'equipped') return { ...session, equippedWeaponId: undefined, equippedWeaponStack: undefined };
  if (slot) {
    const capacityGear = { ...session.capacityGear };
    Reflect.deleteProperty(capacityGear, slot);
    const updated = { ...session, capacityGear };
    if (carryingCapacity(updated).excess > carryingCapacity(session).excess) requireSpace(updated);
    return updated;
  }
  const inventory = [...session.inventory];
  if (quantity === stack.quantity) inventory.splice(index, 1);
  else inventory[index] = { ...stack, quantity: stack.quantity - quantity };
  return { ...session, inventory };
}
