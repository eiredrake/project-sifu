import { findGear } from './gear';
import type { DamageType } from './melee';
import type { NeighborhoodWatchState } from './state';

/** Reads protections granted by worn equipment, excluding carried items. */
export function wornImmunities(session: NeighborhoodWatchState): DamageType[] {
  return [...new Set(Object.values(session.capacityGear ?? {}).flatMap(({ itemId }) =>
    findGear(itemId)?.wornImmunities ?? []))];
}
