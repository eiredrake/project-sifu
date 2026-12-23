import { hasTag } from '../../engine/tags';
import { findGear, type GearId } from './gear';
import { percentileValues } from './percentileTables';
import { neighborhoodTags } from './tags';
import type { NeighborhoodWatchState } from './state';

export const lightSourceIds = ['flashlight', 'pen-light', 'headlamp', 'camping-lantern', 'pocket-torch'] as const;
const variants = percentileValues<GearId>('light-sources', lightSourceIds.map((id) => [20, id, id]));
export const lightSourceTable = variants.table;
export const rollLightSource = variants.roll;

export function isLightSource(itemId: string): boolean {
  return hasTag(findGear(itemId) ?? {}, neighborhoodTags.lightSource);
}

export function hasCarriedLight(session: NeighborhoodWatchState): boolean {
  return session.inventory.some(({ itemId, quantity }) => quantity > 0 && isLightSource(itemId));
}

/** All portable lights use the existing on/off state, including older saves. */
export function toggleCarriedLight(session: NeighborhoodWatchState): NeighborhoodWatchState {
  if (!hasCarriedLight(session)) throw new Error('You need a carried light source.');
  return { ...session, flashlightOn: !session.flashlightOn };
}
