import { traumaFields } from './traumas';
import { hasTag } from '../../engine/tags';
import { poolMaximum } from './creationOptions';
import { locationIds, type LocationId } from './map';
import { sceneAdversary } from './melee';
import { sceneHistory } from './sceneHistory';
import { generateScene } from './sceneTables';
import { restoreStarterKit } from './starterKits';
import type { NeighborhoodWatchState, SceneLogEntry } from './state';
import { neighborhoodTags } from './tags';

export const respawnAction = 'recovery:respawn';
export const noRespawnMessage = 'Respawn requires a discovered Holy Place, Graveyard, or Hospital.';

/** Tests whether the character can pay a positive Power cost. */
export function canUsePower(session: NeighborhoodWatchState, cost: number): boolean {
  if (!Number.isSafeInteger(cost) || cost < 1) throw new RangeError('Power cost must be a positive integer.');
  return !session.gameOver && session.character.fields.power >= cost;
}

/** Finds an already discovered safe respawn square in map order. */
export function respawnDestination(session: NeighborhoodWatchState): LocationId | undefined {
  return locationIds.find((id) => {
    const type = session.discoveredLocations[id];
    return type === 'Holy Place' || type === 'Cemetery / Graveyard' || type === 'Hospital';
  });
}

/** Records an outcome in the active visit or in an undiscovered square’s arrival log. */
function record(session: NeighborhoodWatchState, text: string): NeighborhoodWatchState {
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  const entry = { text, emphasis: 'warning' } as const;
  if (!scene || session.arrivalLog?.length) {
    return { ...session, arrivalLog: [...(session.arrivalLog ?? []), entry] };
  }
  return { ...session, scenes: { ...session.scenes,
    [id]: { ...scene, log: [...sceneHistory(scene), entry] } } };
}

/** Stops play and saves a single reason for game over. */
function endGame(session: NeighborhoodWatchState, reason: string): NeighborhoodWatchState {
  return { ...record(session, reason), gameOver: { reason } };
}

/** Finds the source of a lethal hit and resolves the attacker’s unconscious-character outcome. */
function unconsciousOutcome(session: NeighborhoodWatchState, shortage: boolean):
  'hospital' | string {
  if (session.fatalTrauma) return 'You fall unconscious and die from ' + session.fatalTrauma + '.';
  if (shortage) return 'You fall unconscious and die from the ration shortage.';
  const scene = session.scenes?.[session.currentLocationId];
  const enemy = scene?.melee?.fighters.enemy;
  const authored = sceneAdversary(scene?.encounter);
  const opponent = enemy ?? authored;
  if (!opponent) return 'You fall unconscious and die from your injuries.';
  const tagged = (tag: typeof neighborhoodTags[keyof typeof neighborhoodTags]) =>
    hasTag(opponent, tag) || hasTag(authored ?? {}, tag);
  if (tagged(neighborhoodTags.evil) ||
      ((scene?.encounter?.kind === 'monster' || authored?.kind === 'monster' ||
        tagged(neighborhoodTags.animal)) && tagged(neighborhoodTags.hungry))) {
    return 'You fall unconscious. ' + opponent.name + ' kills you.';
  }
  if (authored?.unconsciousOutcome === 'hospital') return 'hospital';
  if (authored?.unconsciousOutcome === 'death') {
    return 'You fall unconscious. ' + opponent.name + ' kills you.';
  }
  if (tagged(neighborhoodTags.humanoid)) {
    return Math.floor(Math.random() * 10) < 5 ? 'hospital'
      : 'You fall unconscious after fighting ' + opponent.name + ' and die from your injuries.';
  }
  return 'You fall unconscious and die from your injuries.';
}

/** Archives pending arrival entries before relocating without a normal travel move. */
function relocate(session: NeighborhoodWatchState, destination: LocationId,
  message: SceneLogEntry): NeighborhoodWatchState {
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  const earlierVisits = session.arrivalLog?.length && !scene ? { ...session.earlierVisits,
    [id]: [...(session.earlierVisits?.[id] ?? []), session.arrivalLog] } : session.earlierVisits;
  const scenes = session.arrivalLog?.length && scene ? { ...session.scenes,
    [id]: { ...scene, log: [...sceneHistory(scene), ...session.arrivalLog] } } : session.scenes;
  return { ...session, earlierVisits, scenes, currentLocationId: destination,
    previousLocationId: undefined, arrivalLog: [message] };
}

/** Applies newly exhausted pools once and supplies a destination for automatic recovery. */
export function resolvePoolOutcome(previous: NeighborhoodWatchState | undefined,
  session: NeighborhoodWatchState, shortage: boolean, sanityCause: string):
  { session: NeighborhoodWatchState; destination?: LocationId } {
  if (!session.isCharacterCreated || session.gameOver) return { session };
  const fields = session.character.fields;
  if (fields.health === 0 && (previous?.character.fields.health !== 0)) {
    const outcome = unconsciousOutcome(session, shortage);
    if (outcome !== 'hospital') return { session: endGame(session, outcome) };
    const destination = locationIds.find((id) => session.discoveredLocations[id] === 'Hospital') ??
      locationIds.find((id) => !session.discoveredLocations[id]);
    if (!destination) {
      return { session: endGame(session,
        'You fall unconscious and die from your injuries. No Hospital is available.') };
    }
    const recorded = record(session, 'You fall unconscious. You are taken to a Hospital.');
    const hospital = session.discoveredLocations[destination] === 'Hospital' ? recorded : {
      ...recorded, discoveredLocations: { ...recorded.discoveredLocations, [destination]: 'Hospital' as const },
      scenes: { ...recorded.scenes, [destination]: generateScene(destination, 'Hospital', () => 0) },
    };
    return { destination, session: relocate({ ...hospital, character: { ...hospital.character,
      fields: { ...fields, health: Math.ceil(poolMaximum(fields, 'health') / 2) } } },
    destination, 'You wake up in a Hospital with half your maximum Health (rounded up).') };
  }
  if (fields.sanity !== 0 || previous?.character.fields.sanity === 0) {
    return { session };
  }
  const purchasedSanityMax = fields.purchasedSanityMax ?? poolMaximum(fields, 'sanity');
  const sanityMax = Math.max(0, poolMaximum(fields, 'sanity') - 2);
  const insanityBanes = [...new Set([...(fields.insanityBanes ?? []), sanityCause])];
  const broken = record({ ...session, character: { ...session.character,
    fields: { ...fields, purchasedSanityMax, insanityBanes, sanityMax, sanity: sanityMax } } },
  'You suffer a breakdown and gain ' + sanityCause + '. Max Sanity drops to ' + sanityMax + '.');
  return { session: sanityMax === 0 ? endGame(broken, 'Your Max Sanity reached 0. Game over.') : broken };
}

/** Restores the build and original loadout while retaining the explored world. */
export function respawn(session: NeighborhoodWatchState):
  { session: NeighborhoodWatchState; destination: LocationId } {
  if (!session.gameOver) throw new Error('The character is still alive.');
  const destination = respawnDestination(session);
  if (!destination) throw new Error(noRespawnMessage);
  const fields = session.character.fields;
  const sanityMax = fields.purchasedSanityMax ?? poolMaximum(fields, 'sanity');
  const restored = restoreStarterKit(session);
  return { destination, session: relocate({ ...restored, gameOver: undefined, fatalTrauma: undefined, missedRations: [],
    lastManualDrinkBlock: undefined, lastManualMealBlock: undefined, survival: undefined,
    character: { ...restored.character, fields: { ...traumaFields(fields, []), health: poolMaximum(fields, 'health'),
      power: poolMaximum(traumaFields(fields, []), 'power'), purchasedSanityMax: sanityMax, sanityMax, sanity: sanityMax,
      insanityBanes: [] } } }, destination, 'You respawn with your original starter loadout.') };
}
