import { exitsFor, streetId, underground, type LocationId } from './map';
import type { NeighborhoodWatchState } from './state';

export const undergroundBalance = { stumbleChance: .18, stumbleTarget: 8 } as const;
export const stumbleAction = 'underground:stumble';
export const stumbleWarning = 'Your boot catches on something in the dark. Try to catch yourself.';

/** A discovered surface entrance identifies both ends of its connection. */
export function hasEntrance(session: NeighborhoodWatchState, id: LocationId): boolean {
  return session.discoveredLocations[streetId(id)] === 'Sewer Entrance';
}

export function worldExits(session: NeighborhoodWatchState, id = session.currentLocationId) {
  const exits: { direction: 'North' | 'East' | 'South' | 'West' | 'Up' | 'Down'; target: LocationId }[] = [...exitsFor(id)];
  if (hasEntrance(session, id)) {
    exits.push(underground(id) ? { direction: 'Up', target: streetId(id) }
      : { direction: 'Down', target: (id + '-u') as LocationId });
  }
  return exits;
}

export function hasFlashlight(session: NeighborhoodWatchState): boolean {
  return session.inventory.some(({ itemId, quantity }) => itemId === 'flashlight' && quantity > 0);
}

export function inDarkness(session: NeighborhoodWatchState, id = session.currentLocationId): boolean {
  return underground(id) && !hasEntrance(session, id) &&
    session.discoveredLocations[id] !== 'Maintenance Room' &&
    !(session.flashlightOn && hasFlashlight(session));
}
