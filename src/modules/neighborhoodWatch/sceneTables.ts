import { rollLightSource } from './lightSources';
import { animalTableIds, rollGroundedVariant, militaryLoadoutTable } from './groundedAdversaries';
import { percentileDice, percentileTable, rollPercentile } from './percentileTables';
import { sceneAdversary } from './melee';
import { createSceneCover } from './cover';
import { resolveRollTable, type RollTable, type RollTableOutcome, type RollTableResult } from '../../engine/linkedRollTables';
import type { StoryStage } from './story';
import type { GearInstance } from './gear';
import type { LocationType } from './locationTypes';
import { underground, type LocationId } from './map';
import type { NeighborhoodWatchScene } from './state';
import { alleyEvents, type AlleyEventId } from './alleyEvents';
import { brokenVehicle, roadEvents, workingVehicle, type RoadEvent } from './roadEvents';

type SceneContent = {
  description: string;
  gear?: GearInstance['gearId'];
  event?: string;
  statBlockId?: string;
  vehicle?: NeighborhoodWatchScene['vehicle'];
};

/** Defines a concrete scene discovery. */
function result(id: string, description: string, extra: Omit<SceneContent, 'description'> = {},
  kind = 'quiet'): RollTableOutcome {
  return { type: 'result', result: { id, label: id, kind, data: { description, ...extra } } };
}

/** Defines a link to another discovery table. */
function link(tableId: string): RollTableOutcome {
  return { type: 'link', link: { type: 'table', tableId } };
}

/** Gives each listed regional outcome equal weight for the authored one- and ten-row tables. */
function table(id: string, entries: readonly RollTableOutcome[],
  weights = entries.map(() => 100 / entries.length)): RollTable {
  return percentileTable(id, entries.map((outcome, index) => [weights[index], outcome]));
}

const contents = [
  { id: 'nothing', min: 1, max: 10 },
  { id: 'events', min: 11, max: 30 },
  { id: 'npcs', min: 31, max: 60 },
  { id: 'adversaries', min: 61, max: 90 },
  { id: 'loot', min: 91, max: 100 },
] as const;

/** Authors an encounter opening without starting combat. */
function encounter(id: string, opening: string, kind: 'npc' | 'monster'): RollTableOutcome {
  return result(id, opening,
    { event: opening, statBlockId: id }, kind);
}

const linked = [
  roadEvents,
  table('park-animals', animalTableIds.map((id) => result(id, 'There’s an animal nearby.', {
    statBlockId: id, event: 'There’s an animal nearby.',
  }, 'monster'))),
  table('road-npc', [
    encounter('military-checkpoint', 'Soldiers at a military checkpoint signal you to stop.', 'npc'),
    encounter('militia-patrol', 'A militia patrol rounds the corner and watches you approach.', 'npc'),
    encounter('lost-child', 'A lost child by the curb calls for help.', 'npc'),
    encounter('mugger', 'A mugger steps out from a bus shelter and demands your bag.', 'npc'),
    result('no-encounter', 'The road is empty. Nothing moves at the crossing.'),
    encounter('policeman', 'A policeman looks up from the door of a parked cruiser.', 'npc'),
    encounter('looters', 'A looter steps out of an alley.', 'npc'),
    encounter('stray-pets', 'A group of stray pets noses through an overturned bin.', 'npc'),
    encounter('rioters', 'A crowd of rioters spills into the intersection.', 'npc'),
    encounter('gunfight', 'A gunfight breaks out between two groups at the far crossing.', 'npc'),
  ]),
  table('road-monster', [
    result('quiet-road-vehicle', 'An empty vehicle sits beside the road.'),
    result('quiet-road-streetlight', 'The streetlight illuminates a quiet stretch of road.'),
    encounter('escaped-lunatic', 'A frantic figure in a torn hospital gown steps into the lane.', 'monster'),
    link('serial-killer'),
    result('quiet-road-ditch', 'Water trickles along a drainage ditch.'),
    result('quiet-road-drain', 'A breeze whistles across the road.'),
    result('quiet-road-crosswalk', 'The crosswalk is empty.'),
    encounter('feral-pets', 'Feral pets circle an abandoned car, growling.', 'monster'),
    encounter('evil-clowns', 'Clowns with painted grins emerge from an alley.', 'monster'),
    encounter('giant-spiders', 'Giant spiders descend from webs strung across the road.', 'monster'),
  ]),
  table('serial-killer', [
    result('mile-marker-killer', 'A figure in a blank mask stands beside the mile marker.',
      { event: 'The masked figure slips away between the parked cars.',
        statBlockId: 'mile-marker-killer' }, 'monster'),
  ]),
  table('road-loot', [
    result('dropped-food', 'Someone dropped a wrapped snack beside the curb.', { gear: 'food' }, 'loot'),
    result('discarded-drink', 'A discarded drink bottle lies beside the curb.', { gear: 'water' }, 'loot'),
    ...([
      ['discarded-clothing', 'clothing'],
      ['discarded-weapon', 'cheap-katana'], ['discarded-book', 'book'], ['empty-adult-backpack', 'adult-backpack'],
      ['empty-briefcase', 'briefcase'], ['empty-child-backpack', 'child-backpack'],
    ] as const).map(([id, gear]) => result(id, 'An abandoned curbside pullout breaks up the road.', { gear }, 'loot')),
    result(brokenVehicle.id, 'The road widens at a turnout.', { vehicle: brokenVehicle.id }, 'loot'),
    result(workingVehicle.id, 'The road widens at a turnout.', { vehicle: workingVehicle.id }, 'loot'),
  ]),
] as const;

/** Authored Eldritch content is retained for a later pass and has no active links. */
export const inactiveEldritchTable = table('eldritch-horror', [
    encounter('ghoul', 'A Ghoul claws its way out from underneath a van.', 'monster'),
    encounter('mi-go', 'A Mi’go drops from the telephone wires on buzzing wings.', 'monster'),
    encounter('great-unclean-one', 'A Great Unclean One squeezes between two wrecks.', 'monster'),
    encounter('star-spawn', 'A Star Spawn unfolds above the intersection.', 'monster'),
    encounter('formless-beast', 'A Formless Beast seeps out of a storm drain.', 'monster'),
    encounter('corner-hound', 'A Corner Hound crouches where two walls meet.', 'monster'),
    encounter('hunter-in-the-dark', 'A Hunter in the Dark stirs beneath a dead streetlight.', 'monster'),
    encounter('tentacled-horror', 'A Tentacled Horror hauls itself over a barrier.', 'monster'),
    encounter('shoggoth', 'A Shoggoth fills the roadway as it rolls into view.', 'monster'),
    encounter('the-hungerer', 'The Hungerer waits beside the curb, watching you.', 'monster'),
  ]);

export const locations: Record<LocationType, { base: string;
  destinations: Partial<Record<'events' | 'npcs' | 'adversaries' | 'loot', string>> }> = {
  Road: { base: 'Faded lane markings run past a leaning bus stop.',
    destinations: { events: 'road-event', npcs: 'road-npc', adversaries: 'road-monster', loot: 'road-loot' } },
  Alley: { base: 'Brick walls crowd a narrow service lane.',
    destinations: { events: 'alley-events', loot: 'alley-loot' } },
  House: { base: 'Family photos line an otherwise empty hallway.', destinations: { loot: 'house-loot' } },
  Store: { base: 'Empty shelves cast long stripes across the tiled floor.', destinations: { loot: 'store-loot' } },
  'Cemetery / Graveyard': { base: 'Headstones lean toward a narrow gravel path.',
    destinations: { events: 'cemetery-events' } },
  'Sewer Entrance': { base: 'Water echoes below a ladder bolted into the shaft.', destinations: { loot: 'sewer-loot' } },
  Park: { base: 'A row of benches faces an empty playground.', destinations: { adversaries: 'park-animals', loot: 'park-loot' } },
  Garage: { base: 'A workbench and a silent lift fill the garage.', destinations: { loot: 'garage-loot' } },
  'Holy Place': { base: 'Rows of worn seats face a quiet alcove.', destinations: { loot: 'holy-place-loot' } },
  'Parking Lot': { base: 'Empty parking bays surround a faded payment kiosk.', destinations: { loot: 'lot-loot' } },
  'Sewer Tunnel': { base: 'A brick culvert carries a narrow stream beneath a raised walkway.',
    destinations: { events: 'sewer-underground-events', npcs: 'maintenance-npcs', adversaries: 'sewer-animals', loot: 'maintenance-loot' } },
  'Waste Tunnel': { base: 'Wastewater gurgles past corroded grates in the floor.',
    destinations: { events: 'sewer-underground-events', npcs: 'maintenance-npcs', adversaries: 'sewer-animals', loot: 'maintenance-loot' } },
  'Subway Tunnel': { base: 'Steel rails disappear into a brick-lined bend.',
    destinations: { events: 'subway-events', npcs: 'subway-npcs', adversaries: 'tunnel-animals', loot: 'subway-loot' } },
  'Subway Platform': { base: 'Torn route maps hang behind a row of benches along the platform.',
    destinations: { events: 'subway-events', npcs: 'subway-npcs', adversaries: 'tunnel-animals', loot: 'subway-loot' } },
  'Utility Passage': { base: 'Bundled cables and labeled pipes line the concrete passage.',
    destinations: { events: 'utility-events', npcs: 'maintenance-npcs', adversaries: 'tunnel-animals', loot: 'maintenance-loot' } },
  'Maintenance Room': { base: 'An emergency lamp lights a workbench under a bank of circuit breakers.',
    destinations: { events: 'utility-events', npcs: 'maintenance-npcs', adversaries: 'tunnel-animals', loot: 'maintenance-loot' } },
  Hospital: { base: 'An empty reception desk faces a corridor lined with closed treatment rooms.',
    destinations: {} },
};

export const regionalTables = [
  ...linked, alleyEvents,
  table('sewer-underground-events', [
    result('sewer-surge', 'Water rushes through an overflow pipe.', { event: 'A surge rumbles through the pipe and subsides.' }, 'event'),
    result('sewer-steady', 'Water trickles steadily past the walkway.'),
  ], [40, 60]),
  table('subway-events', [
    result('subway-rattle', 'Loose cable hangs above the tracks.', { event: 'A loose cable rattles in the draft.' }, 'event'),
    result('subway-quiet', 'The tracks are silent.'),
  ], [35, 65]),
  table('utility-events', [
    result('utility-knock', 'A steel pipe crosses the passage.', { event: 'A pipe knocks twice and goes quiet.' }, 'event'),
    result('utility-quiet', 'The machinery is quiet.'),
  ], [30, 70]),
  table('maintenance-npcs', [
    encounter('maintenance-worker', 'A maintenance worker calls out from farther down the passage.', 'npc'),
    encounter('underground-scavenger', 'A scavenger stops sorting through a toolbox.', 'npc'),
  ], [65, 35]),
  table('subway-npcs', [
    encounter('stranded-commuter', 'A stranded commuter asks if the street is reachable.', 'npc'),
    encounter('underground-scavenger', 'A scavenger pauses beside an abandoned bag.', 'npc'),
  ], [65, 35]),
  table('sewer-animals', [
    encounter('rat', 'A rat scrapes at the edge of the walkway.', 'monster'),
    encounter('road-gator', 'A sewer gator surfaces in the channel.', 'monster'),
  ], [85, 15]),
  table('tunnel-animals', [encounter('rat', 'A rat rustles in loose debris.', 'monster'),
    encounter('cat', 'A cat watches from a recess.', 'monster')], [75, 25]),
  table('maintenance-loot', [result('spare-light', 'A portable light rests on a shelf.', { gear: 'flashlight' }, 'loot'),
    result('spare-parts', 'A box of repair supplies rests on the floor.', { gear: 'repair-supplies' }, 'loot')], [45, 55]),
  table('subway-loot', [result('lost-water', 'A bottle of water sits by the wall.', { gear: 'water' }, 'loot'),
    result('lost-batteries', 'A packet of batteries lies on the ground.', { gear: 'batteries' }, 'loot')], [65, 35]),
  table('alley-loot', [result('alley-loot', 'An overturned delivery crate rests near the drain.',
    { gear: 'work-gloves' }, 'loot')]),
  table('house-loot', [result('house-loot', 'A first-aid box sits on the kitchen counter.', { gear: 'bandages' }, 'loot')]),
  table('store-loot', [result('store-equipment', 'A display has collapsed beside the checkout.')]),
  table('cemetery-events', [result('cemetery-chime', 'A small bell hangs from an iron gate.',
    { event: 'The bell gives a single faint chime.' }, 'event')]),
  table('sewer-loot', [result('sewer-loot', 'A maintenance shelf hangs above the first rung.', { gear: 'work-gloves' }, 'loot')]),
  table('park-loot', [result('park-loot', 'An open groundskeeper bag rests beside a bench.', { gear: 'bandages' }, 'loot')]),
  table('garage-loot', [result('garage-loot', 'A toolbox lies open beneath the workbench.', { gear: 'work-gloves' }, 'loot')]),
  table('holy-place-loot', [result('holy-place-loot', 'A small aid station sits beside the door.', { gear: 'bandages' }, 'loot')]),
  table('lot-loot', [result('lot-loot', 'An open trunk faces the payment kiosk.', { gear: 'flashlight' }, 'loot')]),
];
const escalationRoadTable = table('road-monster', [
  ...linked.find(({ id }) => id === 'road-monster')!.rows.map(({ outcome }, index) =>
    index === 1 ? encounter('scarecrow', 'A pumpkin-headed figure steps into the road, sickle in hand.', 'monster') : outcome),
]);
const escalationParkTable = table('park-animals', [
  ...animalTableIds.map((id) => result(id, 'There’s an animal nearby.', {
    statBlockId: id, event: 'There’s an animal nearby.',
  }, 'monster')),
  encounter('gorilla', 'A gorilla watches from beside the trees.', 'monster'),
], [10, 10, 10, 10, 10, 10, 10, 10, 10, 5, 5]);
const regionalIds = new Set(regionalTables.map(({ id }) => id));

/** Routes the shared Contents ranges to the location's existing destination tables. */
export function contentsTable(type: LocationType): RollTable {
  const { base, destinations } = locations[type];
  return { id: 'contents', diceExpression: percentileDice, rows: contents.map((row) => {
    const destination = row.id === 'nothing' ? undefined : destinations[row.id];
    return { ...row, outcome: destination && regionalIds.has(destination) ? link(destination)
      : result(row.id === 'nothing' ? 'nothing' : `missing-${row.id}`, base) };
  }) };
}
const indoorTypes: readonly LocationType[] = ['House', 'Store', 'Garage', 'Holy Place', 'Sewer Entrance', 'Hospital'];

const maxEncounterAttempts = 5;

/** Retries unsupported encounters within the original Contents branch. */
function resolveDiscovery(type: LocationType, random: () => number, stage: StoryStage): {
  found: RollTableResult; encounter?: NeighborhoodWatchScene['encounter'];
} {
  const tables = [contentsTable(type), ...regionalTables.map((regional) =>
    stage !== 'Escalation' ? regional : regional.id === escalationRoadTable.id ? escalationRoadTable
      : regional.id === escalationParkTable.id ? escalationParkTable : regional)];
  const contentsFace = rollPercentile(random);
  for (let attempt = 0; attempt < maxEncounterAttempts; attempt += 1) {
    let first = true;
    const found = resolveRollTable(tables, 'contents', () => {
      if (!first) return rollPercentile(random);
      first = false;
      return contentsFace;
    });
    if (found.kind !== 'npc' && found.kind !== 'monster') return { found };
    const content = found.data as SceneContent;
    const statBlockId = content.statBlockId;
    if (!statBlockId || (statBlockId === 'bear' && stage !== 'Escalation')) continue;
    const variant = rollGroundedVariant(statBlockId, random);
    const loadout = statBlockId === 'military-checkpoint' || statBlockId === 'militia-patrol'
      ? militaryLoadoutTable.roll(random) : undefined;
    const encounter = { kind: found.kind, id: found.id, statBlockId,
      ...(['looters', 'mugger'].includes(found.id) && content.event ? { opening: content.event } : {}),
      ...(variant !== undefined ? { variant } : {}), ...(loadout !== undefined ? { loadout } : {}),
    } satisfies NonNullable<NeighborhoodWatchScene['encounter']>;
    if (sceneAdversary(encounter)) return { found, encounter };
  }
  return { found: { id: 'nothing', label: 'nothing', kind: 'quiet',
    data: { description: locations[type].base } } };
}

/** Generates the discoverable contents to persist on the first visit. */
export function generateScene(
  id: LocationId, type: LocationType, random = Math.random, stage: StoryStage = 'Initial Crisis',
): NeighborhoodWatchScene {
  const { found, encounter } = resolveDiscovery(type, random, stage);
  const alleyEvent = found.kind === 'alley-event' ? found.id as AlleyEventId : undefined;
  const roadEvent = found.kind === 'road-event' ? found.id as RoadEvent['id'] : undefined;
  const content: SceneContent = alleyEvent || roadEvent
    ? { description: locations[type].base, event: String(found.data) }
    : found.data as SceneContent;
  const cover = createSceneCover(type);
  const gear = content.gear === 'flashlight' ? rollLightSource(random) : content.gear;
  return {
    locationId: id, locationType: type, discoveryId: found.id,
    description: encounter ? locations[type].base : content.description,
    ...(encounter ? { encounterNotice: content.event ?? content.description } : {}),
    ...(cover ? { cover, description: (encounter ? locations[type].base : content.description) + ' A low concrete barrier divides the lot.' } : {}),
    ...(alleyEvent ? { alleyEvent: { id: alleyEvent, resolved: alleyEvent === 'no-event' } } : {}),
    ...(roadEvent ? { roadEvent: { id: roadEvent, resolved: roadEvent === 'no-event' } } : {}),
    ...(content.vehicle ? { vehicle: content.vehicle } : {}),
    indoors: underground(id) || indoorTypes.includes(type), temperatureFahrenheit: 60, snowDepthInches: 0,
    visibleGear: gear ? [{ id: `${id}:${gear}`, gearId: gear }] : [],
    ...(encounter ? { encounter } : {}),
    searched: false, revealed: false, dodgeResolved: true,
    log: content.event ? [content.event] : [],
  };
}
