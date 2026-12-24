import type { ActionableItem, ItemActionType } from '../../engine/actionableItems';
import { connectionKey, exitsFor, interiorId, type LocationId } from './map';
import { sceneAdversary } from './melee';
import { findGear } from './gear';
import { sceneHistory } from './sceneHistory';
import type { NeighborhoodWatchScene, NeighborhoodWatchState } from './state';

/** Recognizes the lost child in current and legacy encounters. */
export function isProtectedChild(scene?: NeighborhoodWatchScene): boolean {
  const encounter = scene?.encounter;
  return encounter?.id === 'lost-child' || encounter?.statBlockId === 'lost-child' ||
    scene?.melee?.fighters.enemy.name === 'Lost Child';
}

/** Identifies NPCs who no longer offer combat because they surrendered or are in custody. */
export function encounterEnded(scene?: NeighborhoodWatchScene): boolean {
  return scene?.interaction === 'custody' || scene?.surrendered === true;
}

/** Offers a criminal for arrest only once the encounter establishes custody eligibility. */
function canArrest(scene: NeighborhoodWatchScene): boolean {
  if (scene.interaction || isProtectedChild(scene)) return false;
  const { encounter, melee } = scene;
  return (encounter?.id === 'mugger' || encounter?.statBlockId === 'mugger' ||
    encounter?.statBlockId === 'test-mugger') &&
    (scene.surrendered === true || (melee?.phase === 'finished' && !melee.escaped &&
      melee.fighters.enemy.health === 0 && melee.fighters.player.health > 0));
}

/** Supplies one actionable target and its currently valid choices. */
export function interactionPrompt(scene?: NeighborhoodWatchScene, session?: NeighborhoodWatchState) {
  if (!scene) return undefined;
  const id = interactionId(scene);
  if (canArrest(scene)) return {
    title: scene.surrendered ? 'The mugger surrenders.' : 'The mugger is subdued.',
    actionableItem: { id, phrase: 'Mugger', actions: ['arrest', ...(session && restraintIndex(session, scene) >= 0 ? ['restrain'] as const : []), 'leave'] } satisfies ActionableItem,
  };
  if (!isProtectedChild(scene) || (scene.interaction && scene.interaction !== 'reassured')) return undefined;
  const reassured = scene.interaction === 'reassured';
  return {
    title: reassured ? 'The child asks you to take them somewhere safe.' : 'A lost child by the curb calls for help.',
    actionableItem: { id, phrase: 'Lost child', actions: [reassured ? 'rescue' : 'help', 'leave'] } satisfies ActionableItem,
  };
}

/** Locates carried restraint gear for an eligible non-spectral humanoid. */
function restraintIndex(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene): number {
  const tags = (scene.melee?.fighters.enemy ?? sceneAdversary(scene.encounter))?.tags ?? [];
  if (!tags.includes('neighborhood-watch:humanoid') || tags.includes('neighborhood-watch:spectral')) return -1;
  return session.inventory.findIndex(({ itemId }) => Boolean(findGear(itemId)?.restraint));
}

/** Builds a stable ID scoped to the location and encounter instance. */
function interactionId(scene: NeighborhoodWatchScene): string {
  return 'encounter:' + scene.locationId + ':' + (scene.encounter?.id ?? 'lost-child') +
    ':' + (scene.spawnSequence ?? 0);
}

/** Tests whether the direct link to an escort destination remains open. */
function openRoute(session: NeighborhoodWatchState, origin: LocationId, destination: LocationId): boolean {
  const obstruction = session.exits?.[connectionKey(origin, destination)];
  return !obstruction || obstruction.cleared;
}

/** Checks the destination for outstanding dangers before completing the escort. */
function isSafe(scene?: NeighborhoodWatchScene): boolean {
  if (!scene?.dodgeResolved || (scene.roadEvent && !scene.roadEvent.resolved) ||
      (scene.alleyEvent && !scene.alleyEvent.resolved)) return false;
  if (isProtectedChild(scene) || encounterEnded(scene)) return true;
  if (scene.melee) return scene.melee.phase === 'finished' && scene.melee.fighters.enemy.health === 0;
  return !scene.encounter;
}

/** Keeps the destination and any impediment visible throughout the escort. */
export function escortBrief(session: NeighborhoodWatchState): string | undefined {
  const escort = session.escort;
  if (!escort) return undefined;
  const { origin, destination, name } = escort;
  const coordinate = destination.split('').join(':');
  const status = session.currentLocationId === destination
    ? session.scenes?.[destination]
      ? ' Resolve the danger here to finish the escort.'
      : ' Reveal the location to find out whether it is safe.'
    : session.currentLocationId === origin && !openRoute(session, origin, destination)
      ? ' The direct exit is blocked. Clear it or take another route.' : '';
  return `Escort ${name} to safety at ${coordinate}.${status} End escort`;
}

/** Exposes escort abandonment as a separate actionable target in the room brief. */
export function escortItem(session: NeighborhoodWatchState): ActionableItem | undefined {
  return session.escort && { id: session.escort.itemId, phrase: 'End escort', actions: ['leave'] };
}

/** Applies a current NPC choice and stores its outcome with the log entry. */
export function chooseInteraction(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene | undefined,
  itemId: string, action: ItemActionType): { session: NeighborhoodWatchState; message: string } {
  const escort = session.escort;
  if (escort?.itemId === itemId && action === 'leave') {
    const origin = session.scenes?.[escort.origin];
    const world = session.world;
    const missionId = 'escort:' + escort.destination + ':' + escort.origin;
    const mission = world?.missions[missionId];
    const abandoned: NeighborhoodWatchState = { ...session, escort: undefined,
      ...(world && mission ? { world: { ...world, missions: { ...world.missions,
        [missionId]: { ...mission, status: 'declined' as const } } } } : {}),
      scenes: origin ? { ...session.scenes, [escort.origin]: { ...origin, interaction: 'left' } } : session.scenes };
    return appendOutcome(abandoned, 'You end the escort.');
  }
  const item = interactionPrompt(scene, session)?.actionableItem;
  if (!scene || item?.id !== itemId || !(item.actions as readonly ItemActionType[]).includes(action)) {
    throw new Error('That encounter action is no longer available.');
  }
  if (action === 'rescue') {
    if (escort) throw new Error('Finish the current escort first.');
    const exits = exitsFor(scene.locationId).filter(({ target }) => openRoute(session, scene.locationId, target));
    const safehouse = (Object.keys(session.world?.locations ?? {}) as LocationId[]).find(
      (id) => id !== scene.locationId && session.world?.locations[id]?.safehouse === 'open');
    const route = safehouse ? { target: safehouse } : exits.find(({ target }) => isSafe(session.scenes?.[target])) ??
      exits.find(({ target }) => !session.scenes?.[target]) ?? exits[0];
    if (!route) return { session, message: 'No exit is open. Clear a route before escorting the child, or choose Leave.' };
    const world = session.world;
    return appendOutcome({ ...session, ...(world && safehouse ? { world: { ...world,
      missions: { ...world.missions, ['escort:' + safehouse + ':' + scene.locationId]:
        { status: 'accepted' as const, home: safehouse } } } } : {}),
      escort: { origin: scene.locationId, destination: route.target,
      itemId: itemId + ':escort', name: 'the lost child' } },
    'The lost child follows you.', 'escorting');
  }
  if (action === 'help') return appendOutcome(session, 'You talk to the lost child and reassure them.', 'reassured');
  if (action === 'restrain') {
    const index = restraintIndex(session, scene);
    if (index < 0) throw new Error('You need a suitable restraint.');
    const stack = session.inventory[index];
    const inventory = session.inventory.flatMap((item, position) => position !== index ? [item] :
      item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : []);
    return appendOutcome({ ...session, inventory },
      'You restrain the mugger with ' + findGear(stack.itemId)!.name + ' and take them into custody.', 'custody');
  }
  if (action === 'arrest') return appendOutcome(session, 'You take the mugger into custody.', 'custody');
  return appendOutcome(session, isProtectedChild(scene) ? 'You leave the child by the curb.'
    : 'You leave the mugger and continue exploring.', 'left');
}

/** Resolves an escort once, after reaching the selected destination and making it safe. */
export function finishEscort(session: NeighborhoodWatchState) {
  const escort = session.escort;
  if (!escort || session.currentLocationId !== escort.destination || session.character.fields.health <= 0 ||
      !isSafe(session.scenes?.[escort.destination] ?? session.scenes?.[interiorId(escort.destination)])) return undefined;
  const origin = session.scenes?.[escort.origin];
  return appendOutcome({ ...session, escort: undefined, scenes: origin ? { ...session.scenes,
    [escort.origin]: { ...origin, interaction: 'rescued' } } : session.scenes },
  'You escort the lost child to safety.');
}

/** Appends the outcome to the current visit or the next location discovery. */
function appendOutcome(session: NeighborhoodWatchState, message: string,
  interaction?: NeighborhoodWatchScene['interaction']) {
  const scene = session.scenes?.[session.currentLocationId];
  const updated = scene ? { ...session, scenes: { ...session.scenes, [scene.locationId]: {
    ...scene, ...(interaction ? { interaction } : {}), log: [...sceneHistory(scene), message],
  } } } : { ...session, arrivalLog: [...(session.arrivalLog ?? []), message] };
  return { session: updated, message };
}
