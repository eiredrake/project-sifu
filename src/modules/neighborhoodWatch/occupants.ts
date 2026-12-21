import type { ActionableItem } from '../../engine/actionableItems';
import type { LocationId } from './map';
import type { NeighborhoodWatchState } from './state';
import { isDefeated } from './meleeFlow';
import type { Place } from './world';

const profiles = {
  Store: { role: 'shopkeeper', names: ['Mara Chen', 'Luis Vega'], area: 'the back room' },
  House: { role: 'resident', names: ['Ruth Ellis', 'Sam Ortiz'], area: 'the hall closet' },
  Hospital: { role: 'staff member', names: ['Jo Ellis', 'Alex Patel'], area: 'the aid station' },
  'Holy Place': { role: 'caretaker', names: ['Leah Martin', 'Noah Shah'], area: 'the supply cupboard' },
} as const satisfies Record<string, { role: string; names: readonly string[]; area: string }>;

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

/** Finds the owned starting safehouse, including saves with only the original repair mission. */
export function startingSafehouse(session: NeighborhoodWatchState): LocationId | undefined {
  const world = session.world;
  if (!world) return undefined;
  const saved = world.startingSafehouseId;
  if (saved) return world.locations[saved]?.safehouse === 'open' ? saved : undefined;
  return (Object.keys(world.locations) as LocationId[]).find((id) =>
    world.locations[id]?.safehouse === 'open' && world.missions['repair:' + id]?.home === id);
}

/** Backfills authored occupants and missions without rerolling older locations. */
export function populateOccupants(session: NeighborhoodWatchState): NeighborhoodWatchState {
  if (!session.world) return session;
  const { world } = session;
  const locations = { ...world.locations };
  const missions = { ...world.missions };
  const home = startingSafehouse(session);
  let changed = home !== undefined && home !== world.startingSafehouseId;
  for (const [id, mission] of Object.entries(missions)) {
    const kind = id.split(':')[0];
    if (world.locations[mission.home]?.safehouse && (kind === 'access' || kind === 'ammo') &&
        ['offered', 'accepted', 'deferred'].includes(mission.status)) {
      missions[id] = { ...mission, status: 'expired' };
      changed = true;
    }
  }
  for (const id of Object.keys(locations) as LocationId[]) {
    const place = locations[id];
    if (place?.safehouse && place.occupant?.searchAllowed) {
      locations[id] = { ...place, occupant: { ...place.occupant, searchAllowed: false } };
      changed = true;
    }
    if (!place || place.condition !== 'active' || (place.safehouse && id !== home)) continue;
    const profile = occupantProfile(place.type);
    if (!profile) continue;
    const missionId = 'access:' + id;
    const index = (id.charCodeAt(0) + id.charCodeAt(1)) % profile.names.length;
    if (!place.occupant) {
      locations[id] = { ...place, occupant: { id: 'occupant:' + id, name: profile.names[index] } };
      changed = true;
    }
    if (!place.safehouse && !missions[missionId]) {
      missions[missionId] = { home: id, status: 'offered' };
      changed = true;
    }
  }
  return changed ? { ...session, world: { ...world, startingSafehouseId: home ?? world.startingSafehouseId, locations, missions } } : session;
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
