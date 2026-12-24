import type { Communication, Mission } from '../../engine/missions';
import { connectionKey, exitsFor, locationIds, underground, interiorId, isInterior, streetId, type LocationId } from './map';
import { generateScene } from './sceneTables';
import { allLocationRanges, type LocationType } from './locationTypes';
import type { CarriedStack, NeighborhoodWatchState } from './state';
import { sceneHistory } from './sceneHistory';
import { storeFoodStock } from './store';
import { currentOccupant, populateOccupants, startingSafehouse, type Occupant } from './occupants';
import { findGear } from './gear';
import { requireSpace } from './capacity';

type Condition = 'active' | 'abandoned' | 'ruined';
export type Place = {
  readonly type: LocationType;
  readonly name: string;
  readonly condition?: Condition;
  readonly visitedDay?: number;
  readonly safehouse?: 'claimed' | 'open';
  readonly formerSafehouse?: boolean;
  readonly danger?: string;
  readonly stash?: readonly CarriedStack[];
  readonly foodStock?: number;
  readonly sleepingStock?: Readonly<Partial<Record<'bedroll' | 'sleeping-bag', number>>>;
  readonly materialStock?: number;
  readonly supplyFood?: number;
  readonly supplyWater?: number;
  readonly repaired?: boolean;
  readonly occupant?: Occupant;
  readonly survivors?: readonly string[];
};
type SavedMission = {
  readonly status: Mission['status'];
  readonly home: LocationId;
  readonly communication?: Communication;
  readonly issuedAt?: number;
  readonly helpsNeighbors?: boolean;
};
export type NeighborhoodWorld = {
  readonly startingSafehouseId?: LocationId;
  readonly neighborsStanding?: number;
  readonly locations: Readonly<Partial<Record<LocationId, Place>>>;
  readonly missions: Readonly<Record<string, SavedMission>>;
};
export const safehouseConstruction = {
  limit: 3,
  materialId: 'building-materials',
  quantity: 3,
  toolId: 'homeowners-tools',
} as const;
const constructionRequirements = 'Bring Homeowner’s Tools and ' + safehouseConstruction.quantity + ' Building Materials';
export const safehouseEstablished = 'You’ve set up a safehouse here.';

/** Counts completed claims, including the starting safehouse. */
export function safehouseCount(session: NeighborhoodWatchState): string {
  const count = establishedCount(session);
  return count + ' of ' + safehouseConstruction.limit + ' safehouses established.';
}

function establishedCount(session: NeighborhoodWatchState): number {
  return Object.values(session.world?.locations ?? {}).filter((place) => place?.safehouse === 'open').length;
}

const jobs = {
  food: { name: 'Stock the safehouse', item: 'food', quantity: 2, objective: 'Deliver 2 Food', xp: 1 },
  ammo: { name: 'Resupply ammunition', item: 'pistol-ammunition', quantity: 3,
    objective: 'Deliver 3 rounds of Pistol Ammunition', xp: 1 },
  water: { name: 'Bring drinking water', item: 'water', quantity: 2, objective: 'Deliver 2 Water', xp: 1 },
  repair: { name: 'Secure the entrance', item: 'repair-supplies', quantity: 1, objective: 'Repair the entrance with Mechanical 1 and 1 Repair Supplies', xp: 2 },
  claim: { name: 'Establish a safehouse', item: safehouseConstruction.materialId,
    quantity: safehouseConstruction.quantity, objective: constructionRequirements, xp: 2 },
  access: { name: 'Power the emergency radio', item: 'batteries', quantity: 1,
    objective: 'Deliver a battery for permission to search the supply area', xp: 1 },
  escort: { name: 'Bring a survivor home', item: '', quantity: 0, objective: 'Escort a survivor to the safehouse', xp: 2 },
} as const;
type Job = keyof typeof jobs;

/** Validates the optional world section of a playable save. */
export function isNeighborhoodWorld(value: unknown): value is NeighborhoodWorld {
  if (!value || typeof value !== 'object') return false;
  const { locations, missions, startingSafehouseId, neighborsStanding } = value as Partial<NeighborhoodWorld>;
  if (!locations || typeof locations !== 'object' || Array.isArray(locations) ||
      !missions || typeof missions !== 'object' || Array.isArray(missions)) return false;
  return validStock(neighborsStanding) && (startingSafehouseId === undefined || (typeof startingSafehouseId === 'string' &&
    /^[A-J]{2}(?:-i)?$/.test(startingSafehouseId) && Boolean(locations[startingSafehouseId]))) &&
    Object.entries(locations).every(([id, place]) => /^[A-J]{2}(?:-[ui])?$/.test(id) && place &&
    allLocationRanges.some(([, , type]) => type === place.type) && typeof place.name === 'string' &&
    validStock(place.supplyFood) && validStock(place.supplyWater) &&
    (place.sleepingStock === undefined || (place.sleepingStock && typeof place.sleepingStock === 'object' &&
      !Array.isArray(place.sleepingStock) && Object.entries(place.sleepingStock).every(([item, count]) =>
        ['bedroll', 'sleeping-bag'].includes(item) && validStock(count)))) &&
    (place.repaired === undefined || typeof place.repaired === 'boolean') &&
    (place.occupant === undefined || (place.occupant?.id === 'occupant:' + id &&
      validStock(place.occupant.trust) && typeof place.occupant.name === 'string' && place.occupant.name.trim().length > 0 &&
      (place.occupant.searchAllowed === undefined || typeof place.occupant.searchAllowed === 'boolean'))) &&
    (place.materialStock === undefined || (Number.isSafeInteger(place.materialStock) && place.materialStock >= 0)) &&
    (place.formerSafehouse === undefined || typeof place.formerSafehouse === 'boolean') &&
    (place.safehouse === undefined || place.safehouse === 'open' || place.safehouse === 'claimed') &&
    (place.condition === undefined || ['active', 'abandoned', 'ruined'].includes(place.condition)) &&
    (place.stash === undefined || (Array.isArray(place.stash) && place.stash.every((stack) =>
      stack && typeof stack.itemId === 'string' && Number.isSafeInteger(stack.quantity) && stack.quantity > 0))) &&
    (place.survivors === undefined || (Array.isArray(place.survivors) &&
      place.survivors.every((name) => typeof name === 'string')))) &&
    Object.entries(missions).every(([id, mission]) => mission && Object.hasOwn(jobs, id.split(':')[0]) &&
      /^[A-J]{2}(?:-i)?$/.test(mission.home) &&
      (mission.helpsNeighbors === undefined || typeof mission.helpsNeighbors === 'boolean') &&
      ['offered', 'deferred', 'accepted', 'declined', 'complete', 'expired'].includes(mission.status) &&
      (mission.communication === undefined || (mission.communication &&
        ['radio', 'cellphone'].includes(mission.communication.channel) &&
        typeof mission.communication.sender === 'string' && typeof mission.communication.message === 'string')));
}

/** Validates an optional saved count. */
function validStock(value: number | undefined): boolean {
  return value === undefined || (Number.isSafeInteger(value) && value >= 0);
}

/** Lists building types with enterable interiors. */
export function isBuilding(place: Place | undefined): boolean {
  return Boolean(place && ['House', 'Store', 'Hospital', 'Holy Place', 'Garage'].includes(place.type));
}

/** Moves a legacy building scene and its saved ownership into its linked interior on first entry. */
export function enterBuilding(session: NeighborhoodWatchState): NeighborhoodWatchState | undefined {
  const block = session.currentLocationId;
  const world = session.world;
  const place = world?.locations[block];
  if (!world || !place || isInterior(block) || !isBuilding(place) || !session.discoveredLocations[block]) return;
  const room = interiorId(block);
  if (world.locations[room]) return { ...session, currentLocationId: room };
  if (!session.scenes?.[block]) return;
  const missions = Object.fromEntries(Object.entries(world.missions).map(([id, mission]) =>
    [id, mission.home === block ? { ...mission, home: room } : mission]));
  const occupant = place.occupant ? { ...place.occupant, id: 'occupant:' + room } : undefined;
  const exterior: Place = { type: place.type, name: place.name, condition: place.condition, visitedDay: place.visitedDay };
  const { [block]: movedScene, ...scenes } = session.scenes ?? {};
  const { [block]: visits, ...earlierVisits } = session.earlierVisits ?? {};
  return { ...session, currentLocationId: room,
    discoveredLocations: { ...session.discoveredLocations, [room]: place.type },
    scenes: { ...scenes, [room]: { ...movedScene!, locationId: room } },
    logOrder: session.logOrder?.map((key) => key.startsWith(block + ':') ? room + key.slice(block.length) : key),
    earlierVisits: { ...earlierVisits, ...(visits ? { [room]: visits } : {}) },
    locationNames: { ...session.locationNames, [room]: session.locationNames?.[block] ?? place.name },
    world: { ...world, missions,
      startingSafehouseId: world.startingSafehouseId === block ? room : world.startingSafehouseId,
      locations: { ...world.locations, [block]: exterior, [room]: { ...place, occupant,
        repaired: place.repaired ?? Object.entries(world.missions).some(([id, mission]) =>
          /^(repair|claim):/.test(id) && mission.home === block && mission.status === 'complete'),
      } } },
  };
}

/** Withdraws one pair of rations if a repaired safehouse can supply them and the player can carry them. */
export function withdrawSafehouseSupplies(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const { world, currentLocationId } = session;
  const place = world?.locations[currentLocationId];
  if (!world || place?.safehouse !== 'open' || !place.repaired ||
      !(place.supplyFood && place.supplyWater)) return session;
  const inventory = [...session.inventory];
  for (const itemId of ['food', 'water']) {
    const index = inventory.findIndex((stack) => stack.itemId === itemId);
    if (index < 0) inventory.push({ itemId, quantity: 1 });
    else inventory[index] = { ...inventory[index], quantity: inventory[index].quantity + 1 };
  }
  try {
    requireSpace({ ...session, inventory });
  } catch (error) {
    if (error instanceof RangeError) return session;
    throw error;
  }
  return { ...session, inventory, world: { ...world, locations: { ...world.locations,
    [currentLocationId]: { ...place, supplyFood: place.supplyFood - 1, supplyWater: place.supplyWater - 1 },
  } } };
}

/** Establishes one starting home and familiar locations within walking distance. */
export function establishHome(session: NeighborhoodWatchState): NeighborhoodWatchState {
  if (!session.world) return session;
  const home = session.currentLocationId;
  const distance = (id: string) => Math.abs(id.charCodeAt(0) - home.charCodeAt(0)) +
    Math.abs(id.charCodeAt(1) - home.charCodeAt(1));
  const nearest = locationIds.filter((id) => distance(id) === 2 || distance(id) === 3)
    .sort((a, b) => distance(a) - distance(b));
  const locations = { [home]: { type: 'House', name: 'Home', condition: 'active', safehouse: 'open' },
    [nearest[0]]: { type: 'Store', name: 'Bodega' }, [nearest[1]]: { type: 'Hospital', name: 'Neighborhood Hospital' } } as const;
  const exits = { ...session.exits };
  for (const { target } of exitsFor(home)) {
    const key = connectionKey(home, target);
    if (!Object.hasOwn(exits, key)) exits[key] = null;
  }
  return { ...session, exits, world: { startingSafehouseId: home, locations, missions: {
    ['food:' + home]: { status: 'offered', home, helpsNeighbors: true },
    ['repair:' + home]: { status: 'offered', home, helpsNeighbors: true },
  } }, discoveredLocations: { ...session.discoveredLocations, [home]: 'House' },
    locationNames: { ...session.locationNames, [home]: 'Home' },
    scenes: { ...session.scenes, [home]: { ...generateScene(home, 'House', () => 0),
      description: 'Your home is quiet. The entrance could use repairs.', log: [] } } };
}

/** Processes location changes once on arrival, retaining existing discovery and loot history. */
export function visitWorld(session: NeighborhoodWatchState, random = Math.random): NeighborhoodWatchState {
  const world = session.world;
  const id = session.currentLocationId;
  const type = session.discoveredLocations[id];
  const scene = session.scenes?.[id];
  if (!world || !type || !scene) return session;
  const day = session.time?.day ?? 1;
  const prior = world.locations[id];
  let place: Place = { type, name: session.locationNames?.[id] ?? type, ...prior,
    condition: prior?.condition ?? (underground(id) || random() >= .5 ? 'abandoned' : 'active'), visitedDay: day };
  if (place.condition === 'active' && type === 'Store' && place.foodStock === undefined) {
    place = { ...place, foodStock: storeFoodStock };
  }
  let nextScene = scene;
  if (prior?.visitedDay === undefined && !place.safehouse && type === 'House') {
    nextScene = { ...scene, description: scene.description + (place.condition === 'active'
      ? ' Someone has been living here.'
      : ' The owners are gone. Someone has laid out bedding in the hall.') };
  }
  if (prior?.visitedDay === undefined && type === 'Hospital' && place.condition === 'abandoned' &&
      random() < .5) {
    nextScene = { ...scene, visibleGear: [...(scene.visibleGear ?? []),
      { id: id + ':closed-hospital-supplies', gearId: 'first-aid-supplies', quantity: 1 }] };
  }
  if (prior?.visitedDay !== undefined && prior.visitedDay < day && !prior.safehouse &&
      prior.condition === 'active' && type === 'Store' && !scene.encounter && !scene.roadEvent &&
      !scene.alleyEvent) {
    const roll = random();
    if (roll < .1) {
      place = { ...place, condition: 'ruined', danger: 'Fire damage' };
      nextScene = { ...scene, description: 'The store has burned out.',
        log: [...sceneHistory(scene), 'A fire has gutted the store.'] };
    } else if (roll < .25) {
      place = { ...place, danger: 'Looters' };
      nextScene = { ...scene, encounter: { id: 'looters', kind: 'npc', statBlockId: 'looters',
        opening: 'Looters are stripping the store.' }, log: [...sceneHistory(scene), 'Looters are stripping the store.'] };
    }
  }
  const missions = { ...world.missions };
  const home = startingSafehouse(session) ?? (Object.keys(world.locations) as LocationId[])
    .find((key) => world.locations[key]?.safehouse === 'open');
  const cycle = Math.floor((session.blocksTraveled ?? 0) / 4);
  const kind = cycle % 2 === 1 ? 'water' : 'food';
  const supplyId = kind + ':' + (home && streetId(home)) + ':' + cycle;
  const outstanding = Object.entries(missions).some(([key, mission]) =>
    key.startsWith(kind + ':') && mission.home === home && ['offered', 'accepted', 'deferred'].includes(mission.status));
  if (home && cycle > 0 && !outstanding && !missions[supplyId]) {
    const channel = receives(session, 'radio') ? 'radio' : receives(session, 'cellphone') ? 'cellphone' : undefined;
    if (channel || streetId(id) === streetId(home)) missions[supplyId] = { status: 'offered', home, issuedAt: session.blocksTraveled, helpsNeighbors: true,
      ...(channel ? { communication: { channel, sender: 'Safehouse',
        message: 'We are running low on ' + kind + '.' } } : {}) };
  }
  return populateOccupants({ ...session, world: { ...world, locations: { ...world.locations, [id]: place }, missions },
    scenes: { ...session.scenes, [id]: nextScene } });
}

/** Matches each incoming channel to its own carried device. */
export function receives(session: NeighborhoodWatchState, channel: Communication['channel']): boolean {
  const item = channel === 'radio' ? 'two-way-radio' : 'mobile-phone';
  return session.inventory.some(({ itemId, quantity }) => itemId === item && quantity > 0);
}

/** Reports persistent shortages that currently suspend safehouse services. */
export function waterShortage(session: NeighborhoodWatchState): boolean {
  const latest = Object.entries(session.world?.missions ?? {}).filter(([id, mission]) =>
    id.startsWith('water:') && mission.home === session.currentLocationId)
    .sort(([, left], [, right]) => (right.issuedAt ?? 0) - (left.issuedAt ?? 0))[0]?.[1];
  return Boolean(latest && latest.status !== 'complete' && latest.issuedAt !== undefined &&
    (session.blocksTraveled ?? 0) >= latest.issuedAt + 4);
}

/** Presents persisted objectives and the actions currently available in the journal. */
export function journal(session: NeighborhoodWatchState): readonly Mission[] {
  return Object.entries(session.world?.missions ?? {}).filter(([id, saved]) =>
    !session.world?.locations[saved.home]?.safehouse || !/^(access|ammo):/.test(id))
    .map(([id, saved]) => {
    const kind = id.split(':')[0] as Job;
    const job = jobs[kind];
    const accessAvailable = kind !== 'access' ||
      (session.currentLocationId === saved.home && Boolean(currentOccupant(session)));
    const action = (verb: string, label: string) => ({ id: 'mission:' + verb + ':' + id, label });
    return { id, title: job.name, description: job.objective + ' at ' + saved.home + '.', status: saved.status,
      communication: saved.communication, objectives: [{ id: 'goal', label: job.objective,
        complete: saved.status === 'complete' }],
      actions: !accessAvailable ? [] : saved.status === 'offered' || saved.status === 'deferred'
        ? [action('accept', 'Accept'), action('defer', 'Later'), action('decline', 'Decline')]
        : saved.status === 'accepted' && session.currentLocationId === saved.home && job.item
          ? [action('complete', kind === 'claim' ? 'Finish Construction' : kind === 'repair' ? 'Repair' : 'Deliver')] : [],
    };
  });
}

/** Lists only maintenance and supply work from the resident at the current safehouse. */
export function residentMissions(session: NeighborhoodWatchState): readonly Mission[] {
  return journal(session).filter(({ id, actions }) => actions?.length &&
    session.world?.missions[id]?.home === session.currentLocationId && /^(repair|food|water):/.test(id));
}

/** Applies a current mission choice, including one atomic delivery and XP award. */
export function changeMission(session: NeighborhoodWatchState, action: string): NeighborhoodWatchState {
  const world = session.world;
  const parts = action.slice('mission:'.length).split(':');
  const verb = parts.shift();
  const kind = parts[0];
  const id = parts.join(':');
  const saved = world?.missions[id];
  if (!world || !saved || !journal(session).find((mission) => mission.id === id)?.actions?.some(
    (choice) => choice.id === action)) throw new Error('That mission action is unavailable.');
  if (verb !== 'complete') {
    const status = verb === 'accept' ? 'accepted' : verb === 'defer' ? 'deferred' : 'declined';
    return { ...session, world: { ...world, missions: { ...world.missions, [id]: { ...saved, status } } } };
  }
  const job = jobs[kind as Job];
  if (kind === 'claim') {
    const place = world.locations[saved.home];
    if (place?.safehouse !== 'claimed' || (!place.formerSafehouse && place.condition !== 'abandoned') || place.danger) {
      throw new Error('Construction is unavailable at this location.');
    }
    if (establishedCount(session) >= safehouseConstruction.limit) {
      throw new Error(safehouseCount(session) + ' Abandon a safehouse to free a slot.');
    }
    if (!session.inventory.some(({ itemId, quantity }) =>
      itemId === safehouseConstruction.toolId && quantity > 0)) {
      throw new Error('You need Homeowner’s Tools to finish construction.');
    }
  }
  const available = session.inventory.reduce((sum, stack) => sum + (stack.itemId === job.item ? stack.quantity : 0), 0);
  if (available < job.quantity) {
    const name = findGear(job.item)?.name ?? job.item;
    throw new Error(kind === 'claim' ? constructionRequirements + '.'
      : 'You need ' + job.quantity + ' ' + name + ' to complete this quest. You have ' + available + '.');
  }
  const mechanical = (session.character.fields.skills ?? []).some((skill) =>
    typeof skill !== 'string' && skill.id === 'mechanical' && skill.rating >= 1);
  if (kind === 'repair' && !mechanical) {
    throw new Error('Repair requires Mechanical 1.');
  }
  let remaining = job.quantity;
  const inventory = session.inventory.flatMap((stack) => {
    if (stack.itemId !== job.item || remaining <= 0) return [stack];
    const taken = Math.min(remaining, stack.quantity);
    remaining -= taken;
    return stack.quantity === taken ? [] : [{ ...stack, quantity: stack.quantity - taken }];
  });
  return completeJob({ ...session, inventory }, id, saved);
}

/** Records a completed mission and reward with the location's existing log. */
function completeJob(session: NeighborhoodWatchState, id: string, saved: SavedMission): NeighborhoodWatchState {
  const world = session.world!;
  const kind = id.split(':')[0] as Job;
  const job = jobs[kind];
  const place = world.locations[saved.home];
  const scene = session.scenes?.[session.currentLocationId];
  const fields = session.character.fields;
  const updatedPlace = place && { ...place,
    ...(place.occupant ? { occupant: { ...place.occupant, trust: (place.occupant.trust ?? 0) + 1,
      ...(kind === 'access' && !place.safehouse && place.type !== 'House' ? { searchAllowed: true } : {}) } } : {}),
    ...(kind === 'repair' || kind === 'claim' ? { repaired: true } : {}),
    ...(kind === 'claim' ? { safehouse: 'open' as const, condition: 'active' as const } : {}),
    ...(kind === 'food' ? { supplyFood: (place.supplyFood ?? 0) + job.quantity } : {}),
    ...(kind === 'water' ? { supplyWater: (place.supplyWater ?? 0) + job.quantity } : {}),
  };
  const permission = kind === 'access' && place?.occupant && !place.safehouse && place.type !== 'House'
    ? ' You have permission to search the supply area.' : '';
  return { ...session, character: { ...session.character, fields: { ...fields, xp: (fields.xp ?? 0) + job.xp } },
    scenes: scene ? { ...session.scenes, [scene.locationId]: { ...scene,
      description: kind === 'repair' ? scene.description.replace('The entrance could use repairs.',
        'The entrance has been secured.') : scene.description, log: [...sceneHistory(scene),
      job.name + ' complete. You gained ' + job.xp + ' XP.' + permission] } } : session.scenes,
    world: { ...world, neighborsStanding: (world.neighborsStanding ?? 0) + Number(saved.helpsNeighbors ?? false),
      locations: updatedPlace ? { ...world.locations, [saved.home]: updatedPlace,
        ...(isInterior(saved.home) ? { [streetId(saved.home)]: {
          ...world.locations[streetId(saved.home)]!, condition: updatedPlace.condition,
        } } : {}) } : world.locations,
      missions: { ...world.missions, [id]: { ...saved, status: 'complete' } } },
  };
}

export function canClaimBuilding(place: Place): boolean {
  return !place.safehouse && !place.danger && (place.formerSafehouse === true ||
    (place.condition === 'abandoned' && ['House', 'Garage', 'Store', 'Holy Place', 'Hospital'].includes(place.type)));
}

/** Opens a claim mission for the current abandoned building. */
export function claimBuilding(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const world = session.world;
  const home = session.currentLocationId;
  const place = world?.locations[home];
  if (!world || !place || !canClaimBuilding(place)) {
    throw new Error('This building cannot be claimed.');
  }
  return { ...session, world: { ...world, locations: { ...world.locations, [home]: { ...place, safehouse: 'claimed' } },
    missions: { ...world.missions, ['claim:' + home]: { status: 'accepted', home } } } };
}

/** Releases the current claim and retains the location’s existing records. */
export function abandonSafehouse(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const { world, currentLocationId: id } = session;
  const place = world?.locations[id];
  if (!world || place?.safehouse !== 'open') throw new Error('There is no established safehouse here.');
  return { ...session, world: { ...world, locations: { ...world.locations, [id]: { ...place, safehouse: undefined, formerSafehouse: true } } } };
}

/** Settles an accepted escort mission when the survivor reaches their safehouse. */
export function settleEscort(session: NeighborhoodWatchState, origin: LocationId): NeighborhoodWatchState {
  const entry = Object.entries(session.world?.missions ?? {}).find(([id, mission]) =>
    id === 'escort:' + session.currentLocationId + ':' + origin && mission.status === 'accepted');
  if (!entry || session.world?.locations[session.currentLocationId]?.safehouse !== 'open') return session;
  const next = completeJob(session, entry[0], entry[1]);
  const world = next.world!;
  const home = next.currentLocationId;
  const place = world.locations[home];
  return place ? { ...next, world: { ...world, locations: { ...world.locations, [home]: {
    ...place, survivors: [...new Set([...(place.survivors ?? []), 'Lost child from ' + origin])],
  } } } } : next;
}

/** Transfers a whole carried stack to or from this safehouse. */
export function moveStash(session: NeighborhoodWatchState, verb: string, index: number): NeighborhoodWatchState {
  const world = session.world;
  const id = session.currentLocationId;
  const place = world?.locations[id];
  if (!world || place?.safehouse !== 'open') throw new Error('Open a safehouse to use its stash.');
  const stash = [...(place.stash ?? [])];
  const inventory = [...session.inventory];
  const from = verb === 'store' ? inventory : stash;
  if (!Number.isInteger(index) || !from[index]) throw new Error('That stack is no longer available.');
  (verb === 'store' ? stash : inventory).push(...from.splice(index, 1));
  if (verb !== 'store') requireSpace({ ...session, inventory });
  return { ...session, inventory, world: { ...world, locations: { ...world.locations, [id]: { ...place, stash } } } };
}
