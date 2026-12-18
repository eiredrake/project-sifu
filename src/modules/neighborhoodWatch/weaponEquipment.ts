import { hasTag } from '../../engine/tags';
import { findGear } from './gear';
import { fists, kitchenKnife, cheapKatana, type Weapon } from './melee';
import { isWeaponName, stackName, stackReference } from './inventoryStack';
import type { ModuleForm } from '../../engine/moduleForm';
import type { CarriedStack, NeighborhoodWatchState } from './state';

/** Resolves a carried melee weapon while preserving existing weapon defense rules. */
function meleeWeapon(id: string): Weapon | undefined {
  if (id === 'cheap-katana' || id === 'macaronico') return cheapKatana;
  if (id === 'kitchen-knife') return kitchenKnife;
  const gear = findGear(id);
  if (!gear?.isPortable || !hasTag(gear, 'neighborhood-watch:melee') ||
      gear.baseDamage === undefined || !gear.damageType) return;
  const blade = hasTag(gear, 'neighborhood-watch:blade');
  return { name: gear.name, damage: gear.baseDamage, type: gear.damageType,
    skill: id === 'brass-knuckles' ? 'unarmed' : blade || gear.damageType !== 'blunt' ? 'blades' : 'clubs',
    parry: blade, canBeParried: true };
}


/** Resolves ranged catalog data while keeping unsupported gear equippable. */
function rangedWeapon(id: string): Weapon | undefined {
  const gear = findGear(id);
  if (!gear?.isPortable || !hasTag(gear, 'neighborhood-watch:ranged')) return;
  return { name: gear.name, damage: gear.baseDamage ?? 0, type: gear.damageType ?? 'blunt',
    skill: 'projectiles', canBeParried: false, ranged: true, ammunitionId: gear.ammunitionId };
}

/** Checks whether a persisted equipped stack represents exactly one supported weapon. */
export function isEquippedWeaponStack(value: unknown): value is CarriedStack {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const stack = value as Partial<CarriedStack>;
  return typeof stack.itemId === 'string' && stack.quantity === 1 &&
    (stack.instanceId === undefined || typeof stack.instanceId === 'string') &&
    (stack.customName === undefined || isWeaponName(stack.customName)) &&
    Boolean(meleeWeapon(stack.itemId) ?? rangedWeapon(stack.itemId));
}

export const weaponEquipPrefix = 'inventory:weapon:';
export const weaponRenamePrefix = 'inventory:rename-weapon:';

/** Returns true for a catalog weapon compatible with the inventory slot. */
export function isCarriedWeapon(id: string): boolean {
  return Boolean(meleeWeapon(id) ?? rangedWeapon(id));
}

/** Supplies one choice per carried weapon stack to both equip pickers. */
export function weaponEquipChoices(session: NeighborhoodWatchState) {
  return [{ actionId: weaponEquipPrefix + 'unarmed', label: 'Fists' },
    ...session.inventory.flatMap((stack, index) => isCarriedWeapon(stack.itemId)
      ? [{ actionId: weaponEquipPrefix + index + ':' + stackReference(stack), label: stackName(stack) }] : [])];
}

/** Takes one copy from the selected stack, keeping its name and existing instance ID. */
function extractWeapon(inventory: CarriedStack[], index: number): CarriedStack {
  const stack = inventory[index];
  if (!stack || !isCarriedWeapon(stack.itemId)) throw new Error('That weapon is no longer available.');
  if (stack.quantity > 1) inventory[index] = { ...stack, quantity: stack.quantity - 1, instanceId: undefined };
  else inventory.splice(index, 1);
  return { ...stack, quantity: 1 };
}

/** Moves old equipped references into the slot and migrates carried and unclaimed Macaronico copies. */
export function migrateEquippedWeapon(session: NeighborhoodWatchState): NeighborhoodWatchState {
  let { inventory, equippedWeaponId, equippedWeaponStack, scenes } = session;
  if (equippedWeaponId && !equippedWeaponStack) {
    const index = inventory.findIndex(({ itemId }) => itemId === equippedWeaponId && isCarriedWeapon(itemId));
    if (index >= 0) {
      const carried = [...inventory];
      equippedWeaponStack = extractWeapon(carried, index);
      inventory = carried;
    } else equippedWeaponId = undefined;
  }
  const renameLegacy = (stack: CarriedStack): CarriedStack => stack.itemId === 'macaronico'
    ? { ...stack, itemId: 'cheap-katana', customName: stack.customName ?? 'Macaronico' } : stack;
  if (inventory.some(({ itemId }) => itemId === 'macaronico')) inventory = inventory.map(renameLegacy);
  if (equippedWeaponStack?.itemId === 'macaronico') {
    equippedWeaponStack = renameLegacy(equippedWeaponStack);
    equippedWeaponId = equippedWeaponStack.itemId;
  }
  for (const scene of Object.values(scenes ?? {})) {
    if (!scene?.visibleGear?.some(({ gearId }) => (gearId as string) === 'macaronico')) continue;
    scenes = { ...scenes, [scene.locationId]: { ...scene, visibleGear: scene.visibleGear.map((item) =>
      (item.gearId as string) === 'macaronico' ? { ...item, gearId: 'cheap-katana' } : item) } };
  }
  if (inventory === session.inventory && equippedWeaponId === session.equippedWeaponId &&
      equippedWeaponStack === session.equippedWeaponStack && scenes === session.scenes) return session;
  return { ...session, inventory, equippedWeaponId, equippedWeaponStack, scenes };
}

/** Resolves combat statistics by item ID and applies the name of the equipped copy. */
export function equippedWeapon(session: NeighborhoodWatchState): Weapon {
  const stack = session.equippedWeaponStack;
  if (!stack) return fists;
  const weapon = meleeWeapon(stack.itemId) ?? rangedWeapon(stack.itemId);
  return weapon ? { ...weapon, catalogId: stack.itemId, name: stackName(stack) } : fists;
}

/** Moves the chosen copy into the equipment slot and returns the previous copy. */
export function equipWeapon(session: NeighborhoodWatchState, key: string, expected?: string): NeighborhoodWatchState {
  if (!session.isCharacterCreated) throw new Error('Finish creating the character first.');
  const current = migrateEquippedWeapon(session);
  const previous = current.equippedWeaponStack;
  const inventory = [...current.inventory];
  const legacyId = key === 'macaronico' ? 'cheap-katana' : key;
  const index = expected !== undefined ? Number(key) : inventory.findIndex(({ itemId }) => itemId === legacyId);
  const expectedStack = key === 'unarmed' ? previous : /^\d+$/.test(key) ? inventory[index] : undefined;
  if (expected !== undefined && (!expectedStack || stackReference(expectedStack) !== expected)) {
    throw new Error('That weapon has changed.');
  }
  if (key === 'unarmed' && !previous) return current;
  if (expected === undefined && previous?.itemId === legacyId) return current;
  const equippedWeaponStack = key === 'unarmed' ? undefined : extractWeapon(inventory, index);
  if (previous) inventory.push(previous);
  return { ...current, inventory, equippedWeaponStack, equippedWeaponId: equippedWeaponStack?.itemId };
}

/** Finds the targeted weapon and rejects stale rename actions. */
function renameTarget(session: NeighborhoodWatchState, actionId: string) {
  const [key, expected] = actionId.slice(weaponRenamePrefix.length).split(':');
  const index = /^\d+$/.test(key) ? Number(key) : -1;
  const stack = key === 'equipped' ? session.equippedWeaponStack : session.inventory[index];
  if (!session.isCharacterCreated || !stack || !isCarriedWeapon(stack.itemId) ||
      stackReference(stack) !== expected) throw new Error('That weapon is no longer available to rename.');
  return { stack, index };
}

/** Opens a prefilled rename prompt for the selected weapon. */
export function weaponRenamePrompt(session: NeighborhoodWatchState, actionId: string): ModuleForm {
  const { stack } = renameTarget(session, actionId);
  return { id: actionId, title: 'Rename Weapon', presentation: 'prompt', submitLabel: 'Save',
    fields: [{ id: 'name', label: 'Custom name (leave blank to reset)', kind: 'text',
      value: stack.customName ?? '', optional: true }] };
}

/** Changes only the chosen copy, splitting a multi-copy stack when necessary. */
export function renameWeapon(session: NeighborhoodWatchState, actionId: string, value: string): NeighborhoodWatchState {
  const { stack, index } = renameTarget(session, actionId);
  if (typeof value !== 'string') throw new TypeError('Enter a weapon name or leave it blank.');
  const customName = value.trim() || undefined;
  if (customName !== undefined && !isWeaponName(customName)) {
    throw new RangeError('Use a single-line name up to 80 characters.');
  }
  if (stack.customName === customName) return session;
  if (index < 0) return { ...session, equippedWeaponStack: { ...stack, customName } };
  const inventory = [...session.inventory];
  const copy = extractWeapon(inventory, index);
  inventory.splice(index, 0, { ...copy, customName });
  return { ...session, inventory };
}

/** Explains why an equipped ranged weapon cannot commit a shot. */
export function firingIssue(session: NeighborhoodWatchState, weapon: Weapon): string | undefined {
  if (!weapon.ranged) return;
  const ammunitionId = weapon.ammunitionId;
  if (!ammunitionId) return 'Firing ' + weapon.name + ' is not supported yet.';
  if (!session.inventory.some(({ itemId }) => itemId === ammunitionId)) {
    return 'No ' + (findGear(ammunitionId)?.name ?? ammunitionId) + ' for ' + weapon.name + '.';
  }
}

/** Removes one compatible round in the same transaction that commits the attack. */
export function chamberShot(session: NeighborhoodWatchState, weapon: Weapon): NeighborhoodWatchState {
  const issue = firingIssue(session, weapon);
  if (issue) throw new Error(issue);
  if (!weapon.ranged) return session;
  const inventory = [...session.inventory];
  const index = inventory.findIndex(({ itemId }) => itemId === weapon.ammunitionId);
  const stack = inventory[index];
  if (stack.quantity === 1) inventory.splice(index, 1);
  else inventory[index] = { ...stack, quantity: stack.quantity - 1 };
  return { ...session, inventory };
}
