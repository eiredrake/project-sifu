import { resolveRollTable, type RollTable, type RollTableOutcome } from '../../engine/linkedRollTables';
import type { GearInstance } from './gear';
import type { LocationType } from './locationTypes';
import type { LocationId } from './map';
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

/** Assigns one die face to each authored outcome. */
function table(id: string, entries: readonly RollTableOutcome[]): RollTable {
  return { id, diceExpression: `1d${entries.length}`, rows: entries.map((outcome, index) => ({
    id: outcome.type === 'result' ? outcome.result.id : outcome.link.tableId,
    min: index + 1, max: index + 1, outcome,
  })) };
}

const road: RollTable = {
  id: 'Road', diceExpression: '1d10',
  rows: [
    { id: 'events', min: 1, max: 3, outcome: link('road-event') },
    { id: 'npcs', min: 4, max: 6, outcome: link('road-npc') },
    { id: 'monsters', min: 7, max: 9, outcome: link('road-monster') },
    { id: 'loot', min: 10, max: 10, outcome: link('road-loot') },
  ],
};

/** Authors an encounter opening without starting combat. */
function encounter(id: string, opening: string, kind: 'npc' | 'monster'): RollTableOutcome {
  return result(id, opening,
    { event: opening, statBlockId: kind === 'npc' ? 'regular-human' : id }, kind);
}

const linked = [
  roadEvents,
  table('road-npc', [
    encounter('military-checkpoint', 'Soldiers at a military checkpoint signal you to stop.', 'npc'),
    encounter('militia-patrol', 'A militia patrol rounds the corner and watches you approach.', 'npc'),
    encounter('lost-child', 'A lost child by the curb calls for help.', 'npc'),
    encounter('mugger', 'A mugger steps out from a bus shelter and demands your bag.', 'npc'),
    result('no-encounter', 'The road is empty. Nothing moves at the crossing.'),
    encounter('policeman', 'A policeman looks up from the door of a parked cruiser.', 'npc'),
    encounter('looters', 'Looters hurry across the road with armfuls of supplies.', 'npc'),
    encounter('stray-pets', 'A group of stray pets noses through an overturned bin.', 'npc'),
    encounter('rioters', 'A crowd of rioters spills into the intersection.', 'npc'),
    encounter('gunfight', 'A gunfight breaks out between two groups at the far crossing.', 'npc'),
  ]),
  table('road-monster', [
    encounter('possessed-vehicle', 'An empty vehicle turns toward you on its own.', 'monster'),
    result('seasonal-killer', 'The Scarecrow waits beneath a streetlight, holding a sickle.',
      { event: 'The Scarecrow raises its sickle.', statBlockId: 'scarecrow', gear: 'macaronico' }, 'monster'),
    encounter('escaped-lunatic', 'A frantic figure in a torn hospital gown steps into the lane.', 'monster'),
    link('serial-killer'),
    encounter('road-gator', 'A road gator crawls out of a drainage ditch.', 'monster'),
    link('eldritch-horror'),
    encounter('vengeful-spirit', 'A vengeful spirit takes shape in the crosswalk.', 'monster'),
    encounter('feral-pets', 'Feral pets circle an abandoned car, growling.', 'monster'),
    encounter('evil-clowns', 'Clowns with painted grins emerge from an alley.', 'monster'),
    encounter('giant-spiders', 'Giant spiders descend from webs strung across the road.', 'monster'),
  ]),
  table('serial-killer', [
    result('mile-marker-killer', 'A figure in a blank mask stands beside the mile marker.',
      { event: 'The masked figure slips away between the parked cars.',
        statBlockId: 'mile-marker-killer' }, 'monster'),
  ]),
  table('eldritch-horror', [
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
  ]),
  table('road-loot', [
    result('dropped-food', 'Someone dropped a wrapped snack beside the curb.', { gear: 'food' }, 'loot'),
    result('discarded-drink', 'A discarded drink bottle lies beside the curb.', { gear: 'water' }, 'loot'),
    ...([
      ['discarded-clothing', 'clothing'],
      ['discarded-weapon', 'weapon'], ['discarded-book', 'book'], ['empty-adult-backpack', 'adult-backpack'],
      ['empty-briefcase', 'briefcase'], ['empty-child-backpack', 'child-backpack'],
    ] as const).map(([id, gear]) => result(id, 'An abandoned curbside pullout breaks up the road.', { gear }, 'loot')),
    result(brokenVehicle.id, 'The road widens at a turnout.', { vehicle: brokenVehicle.id }, 'loot'),
    result(workingVehicle.id, 'The road widens at a turnout.', { vehicle: workingVehicle.id }, 'loot'),
  ]),
] as const;

const locations: Record<Exclude<LocationType, 'Road'>, readonly RollTableOutcome[]> = {
  Alley: [link('alley-events'), result('quiet-alley', 'Brick walls crowd a narrow service lane. Nothing moves.'),
    result('alley-loot', 'An overturned delivery crate rests near the drain.', { gear: 'work-gloves' }, 'loot')],
  House: [result('quiet-house', 'Family photos line an otherwise empty hallway.'),
    result('house-loot', 'The kitchen drawers are open. A first-aid box sits on the counter.', { gear: 'bandages' }, 'loot')],
  Store: [result('quiet-store', 'Empty shelves cast long stripes across the tiled floor.'),
    result('store-loot', 'A display has collapsed beside the checkout.', { gear: 'flashlight' }, 'loot')],
  'Cemetery / Graveyard': [result('quiet-cemetery', 'Headstones lean toward a narrow gravel path.'),
    result('cemetery-chime', 'A small bell hangs from an iron gate.', { event: 'The bell gives a single faint chime.' }, 'event')],
  'Sewer Entrance': [result('quiet-sewer', 'Water echoes below a ladder bolted into the shaft.'),
    result('sewer-loot', 'A maintenance shelf hangs above the first rung.', { gear: 'work-gloves' }, 'loot')],
  Park: [result('quiet-park', 'A row of benches faces an empty playground.'),
    result('park-loot', 'An open groundskeeper bag rests beside a bench.', { gear: 'bandages' }, 'loot')],
  Garage: [result('quiet-garage', 'A workbench and a silent lift fill the garage.'),
    result('garage-loot', 'A toolbox lies open beneath the workbench.', { gear: 'work-gloves' }, 'loot')],
  'Holy Place': [result('quiet-holy-place', 'Rows of worn seats face a quiet alcove.'),
    result('holy-place-loot', 'A small aid station has been left beside the door.', { gear: 'bandages' }, 'loot')],
  'Parking Lot': [result('quiet-lot', 'Empty parking bays surround a faded payment kiosk.'),
    result('lot-loot', 'An open trunk faces the payment kiosk.', { gear: 'flashlight' }, 'loot')],
};

const tables = [road, ...linked, alleyEvents,
  ...Object.entries(locations).map(([id, entries]) => table(id, entries))];
const indoorTypes: readonly LocationType[] = ['House', 'Store', 'Garage', 'Holy Place', 'Sewer Entrance'];

/** Resolves the discovery table once and returns the contents to persist. */
export function generateScene(
  id: LocationId, type: LocationType, random = Math.random,
): NeighborhoodWatchScene {
  const found = resolveRollTable(tables, type, (expression) =>
    1 + Math.floor(random() * Number(expression.slice(2))));
  const alleyEvent = found.kind === 'alley-event' ? found.id as AlleyEventId : undefined;
  const roadEvent = found.kind === 'road-event' ? found.id as RoadEvent['id'] : undefined;
  const content: SceneContent = alleyEvent || roadEvent
    ? { description: roadEvent ? 'Faded lane markings run along the road.' :
      'Brick walls crowd a narrow service lane.', event: String(found.data) }
    : found.data as SceneContent;
  return {
    locationId: id, locationType: type, discoveryId: found.id, description: content.description,
    ...(alleyEvent ? { alleyEvent: { id: alleyEvent, resolved: alleyEvent === 'no-event' } } : {}),
    ...(roadEvent ? { roadEvent: { id: roadEvent, resolved: roadEvent === 'no-event' } } : {}),
    ...(content.vehicle ? { vehicle: content.vehicle } : {}),
    indoors: indoorTypes.includes(type), temperatureFahrenheit: 60, snowDepthInches: 0,
    visibleGear: content.gear ? [{ id: `${id}:${content.gear}`, gearId: content.gear }] : [],
    ...(content.statBlockId && (found.kind === 'npc' || found.kind === 'monster')
      ? { encounter: { kind: found.kind, id: found.id, statBlockId: content.statBlockId } } : {}),
    searched: false, revealed: false, dodgeResolved: true,
    log: content.event ? [content.event] : [],
  };
}
