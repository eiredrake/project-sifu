import type { ActionableItem } from '../../engine/actionableItems';
import type { GearId } from './gear';
import type { LocationId } from './map';
import type { NeighborhoodWatchState } from './state';
import { isDefeated } from './meleeFlow';
import type { Place } from './world';

const profiles = {
  Store: { role: 'shopkeeper', names: ['Mara Chen', 'Luis Vega'], area: 'the back room', gear: 'flashlight' },
  House: { role: 'resident', names: ['Ruth Ellis', 'Sam Ortiz'], area: 'the hall closet', gear: 'repair-supplies' },
  Hospital: { role: 'staff member', names: ['Jo Ellis', 'Alex Patel'], area: 'the aid station', gear: 'first-aid-supplies' },
  'Holy Place': { role: 'caretaker', names: ['Leah Martin', 'Noah Shah'], area: 'the supply cupboard', gear: 'bandages' },
} as const satisfies Record<string, { role: string; names: readonly string[]; area: string; gear: GearId }>;

export type Occupant = { readonly id: string; readonly name: string; readonly searchAllowed?: boolean };

/** Returns the authored occupant role and authorized supplies for a location type. */
export function occupantProfile(type: Place['type']) {
  return Object.hasOwn(profiles, type) ? profiles[type as keyof typeof profiles] : undefined;
}

/** Gets the active person who can grant access to the current location. */
export function currentOccupant(session: NeighborhoodWatchState) {
  const place = session.world?.locations[session.currentLocationId];
  const profile = place && occupantProfile(place.type);
  return place?.condition === 'active' && !place.danger && place.occupant && profile
    ? { person: place.occupant, profile } : undefined;
}

/** Presents the same persistent person in the brief and action menu. */
export function occupantItem(session: NeighborhoodWatchState, canShop: boolean): ActionableItem | undefined {
  const occupant = currentOccupant(session);
  if (!occupant) return undefined;
  const { person, profile } = occupant;
  return { id: person.id, phrase: person.name, actions: canShop && profile.role === 'shopkeeper'
    ? ['talk-to', 'buy-supplies'] : ['talk-to'] };
}

/** Backfills authored occupants and missions without rerolling older locations. */
export function populateOccupants(session: NeighborhoodWatchState): NeighborhoodWatchState {
  if (!session.world) return session;
  const { world } = session;
  const locations = { ...world.locations };
  const missions = { ...world.missions };
  let changed = false;
  for (const id of Object.keys(locations) as LocationId[]) {
    const place = locations[id];
    if (!place || place.condition !== 'active' || (place.safehouse && place.name !== 'Home')) continue;
    const profile = occupantProfile(place.type);
    if (!profile) continue;
    const missionId = 'access:' + id;
    const index = (id.charCodeAt(0) + id.charCodeAt(1)) % profile.names.length;
    if (!place.occupant) {
      locations[id] = { ...place, occupant: { id: 'occupant:' + id, name: profile.names[index] } };
      changed = true;
    }
    if (!missions[missionId]) {
      missions[missionId] = { home: id, status: 'offered' };
      changed = true;
    }
  }
  return changed ? { ...session, world: { ...world, locations, missions } } : session;
}

/** Releases a store only when its controlling looters were defeated and the owner is displaced. */
export function settleOccupantControl(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const { currentLocationId: id, world } = session;
  const place = world?.locations[id];
  const scene = session.scenes?.[id];
  if (!world || !place || place.type !== 'Store' || place.condition !== 'active' || place.safehouse ||
      place.danger !== 'Looters' || scene?.encounter?.id !== 'looters' || !isDefeated(scene)) return session;
  return { ...session, world: { ...world, locations: { ...world.locations,
    [id]: { ...place, condition: 'abandoned', danger: undefined },
  } } };
}
