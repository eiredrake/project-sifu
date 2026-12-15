import { hasTag } from '../../engine/tags';
import { findGear } from './gear';
import { fists, kitchenKnife, macaronico, type Weapon } from './melee';
import type { CarriedStack, NeighborhoodWatchState } from './state';

/** Resolves a carried melee weapon while preserving existing weapon defense rules. */
function meleeWeapon(id: string): Weapon | undefined {
  if (id === 'macaronico') return macaronico;
  if (id === 'kitchen-knife') return kitchenKnife;
  const gear = findGear(id);
  if (!gear?.isPortable || !hasTag(gear, 'neighborhood-watch:melee') ||
      gear.baseDamage === undefined || !gear.damageType) return;
  const blade = hasTag(gear, 'neighborhood-watch:blade');
  return { name: gear.name, damage: gear.baseDamage, type: gear.damageType,
    skill: id === 'brass-knuckles' ? 'unarmed' : blade || gear.damageType !== 'blunt' ? 'blades' : 'clubs',
    parry: blade, canBeParried: true };
}


/** Finds a ranged weapon that can be equipped before firing is implemented. */
function rangedWeapon(id: string): Weapon | undefined {
  const gear = findGear(id);
  if (!gear?.isPortable || !hasTag(gear, 'neighborhood-watch:ranged')) return;
  return { name: gear.name, damage: 0, type: 'blunt', skill: 'projectiles',
    canBeParried: false, ranged: true };
}

/** Checks whether a persisted equipped stack represents exactly one supported weapon. */
export function isEquippedWeaponStack(value: unknown): value is CarriedStack {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const stack = value as Partial<CarriedStack>;
  return typeof stack.itemId === 'string' && stack.quantity === 1 &&
    (stack.instanceId === undefined || typeof stack.instanceId === 'string') &&
    Boolean(meleeWeapon(stack.itemId) ?? rangedWeapon(stack.itemId));
}

/** Lists each equippable weapon type in the carried inventory. */
function carriedWeapons(session: NeighborhoodWatchState) {
  return [...new Set(session.inventory.map(({ itemId }) => itemId))].flatMap((id) => {
    const weapon = meleeWeapon(id) ?? rangedWeapon(id);
    return weapon ? [{ id, name: findGear(id)?.name ?? weapon.name }] : [];
  });
}

export const weaponEquipPrefix = 'inventory:weapon:';

/** Supplies the same choices and action IDs to combat and the Character Sheet. */
export function weaponEquipChoices(session: NeighborhoodWatchState) {
  return [{ id: 'unarmed', name: 'Unarmed' }, ...carriedWeapons(session)]
    .map(({ id, name }) => ({ actionId: weaponEquipPrefix + id, label: name }));
}

/** Removes one copy from its carried stack, preserving its identity if assigned. */
function takeWeapon(session: NeighborhoodWatchState, id: string): NeighborhoodWatchState {
  const index = session.inventory.findIndex((stack) => stack.itemId === id);
  const stack = session.inventory[index];
  if (!stack) throw new Error('That weapon is no longer available.');
  const inventory = [...session.inventory];
  if (stack.quantity > 1) inventory[index] = { ...stack, quantity: stack.quantity - 1, instanceId: undefined };
  else inventory.splice(index, 1);
  return { ...session, inventory, equippedWeaponId: id, equippedWeaponStack: { ...stack, quantity: 1 } };
}

/** Moves the weapon referenced by an older save into its equipped slot. */
export function migrateEquippedWeapon(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const id = session.equippedWeaponId;
  if (session.equippedWeaponStack || !id) return session;
  return carriedWeapons(session).some((weapon) => weapon.id === id) ? takeWeapon(session, id)
    : { ...session, equippedWeaponId: undefined };
}

/** Reads the actual equipped weapon for defense and combat prompts. */
export function equippedWeapon(session: NeighborhoodWatchState): Weapon {
  const id = session.equippedWeaponStack?.itemId;
  return id ? meleeWeapon(id) ?? rangedWeapon(id) ?? fists : fists;
}

/** Moves a single carried copy into the weapon slot and returns the previous copy to storage. */
export function equipWeapon(session: NeighborhoodWatchState, id: string): NeighborhoodWatchState {
  if (!session.isCharacterCreated) throw new Error('Finish creating the character first.');
  const current = migrateEquippedWeapon(session);
  const previous = current.equippedWeaponStack;
  if (previous?.itemId === id) return current;
  if (id !== 'unarmed' && !carriedWeapons(current).some((weapon) => weapon.id === id)) {
    throw new Error('That weapon is no longer available.');
  }
  const next = id === 'unarmed' ? { ...current, equippedWeaponId: undefined, equippedWeaponStack: undefined }
    : takeWeapon(current, id);
  return previous ? { ...next, inventory: [...next.inventory, previous] } : next;
}
