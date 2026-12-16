import { findGear } from './gear';
import type { CarriedStack } from './state';

/** Returns the saved name for this copy or the catalog name for an unnamed copy. */
export function stackName(stack: CarriedStack): string {
  return stack.customName ?? findGear(stack.itemId)?.name ?? stack.itemId;
}

/** Builds a reference that detects changes to the displayed stack. */
export function stackReference(stack: CarriedStack): string {
  return encodeURIComponent(JSON.stringify([stack.itemId, stack.instanceId, stack.quantity, stack.customName]));
}

/** Validates a nonempty, single-line custom weapon name. */
export function isWeaponName(value: unknown): value is string {
  return typeof value === 'string' && value === value.trim() && value.length > 0 &&
    value.length <= 80 && Array.from(value).every((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127 && code !== 0x2028 && code !== 0x2029;
    });
}
