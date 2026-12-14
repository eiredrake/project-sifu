import { hasTag } from '../../engine/tags';
import { findGear } from './gear';
import { fists, kitchenKnife, macaronico, type Weapon } from './melee';
import type { NeighborhoodWatchState } from './state';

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

/** Lists the distinct supported melee weapons in the carried inventory. */
export function carriedWeapons(session: NeighborhoodWatchState) {
  return [...new Set(session.inventory.map(({ itemId }) => itemId))].flatMap((id) => {
    const weapon = meleeWeapon(id);
    return weapon ? [{ id, name: findGear(id)?.name ?? weapon.name }] : [];
  });
}

/** Reads the selected weapon or falls back to unarmed if it is no longer carried. */
export function equippedWeapon(session: NeighborhoodWatchState): Weapon {
  const id = session.equippedWeaponId;
  return id && session.inventory.some(({ itemId }) => itemId === id) ? meleeWeapon(id) ?? fists : fists;
}

/** Sets the selected weapon, rejecting unavailable or unsupported gear. */
export function equipWeapon(session: NeighborhoodWatchState, id: string): NeighborhoodWatchState {
  if (!session.isCharacterCreated) throw new Error('Finish creating the character first.');
  if (id !== 'unarmed' && !carriedWeapons(session).some((weapon) => weapon.id === id)) {
    throw new Error('That weapon is no longer available.');
  }
  return { ...session, equippedWeaponId: id === 'unarmed' ? undefined : id };
}
