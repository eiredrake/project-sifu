import type { LocationId } from './map';
import type { NeighborhoodWatchState } from './state';

/** Provides the saved name or the default type and coordinate label. */
export function locationName(session: NeighborhoodWatchState, id: LocationId): string {
  return session.locationNames?.[id] ??
    `${session.discoveredLocations[id] ?? 'Unknown area'}, location ${id[0]}:${id[1]}`;
}

/** Offers a direct edit action for a discovered location. */
export function locationEdit(id: LocationId) {
  return { id, phrase: 'Rename location', actions: ['edit'] as const, directEdit: true };
}
