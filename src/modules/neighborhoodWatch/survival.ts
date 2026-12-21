import type { ConditionStripModel } from '../../engine/controls/conditionStrip/conditionModel';
import { readGameLog, sceneHistory } from './sceneHistory';
import { hasCreationTrait } from './creationTraits';
import type { ModuleRequest } from '../../engine/moduleRequests';
import type { LocationId } from './map';
import type { NeighborhoodWatchState, SceneLogEntry } from './state';
import { advanceTime, startTime } from './weather';

const rations = [
  { itemId: 'water', interval: 5, label: 'Water', icon: 'droplet', warning: 'Thirsty', use: 'You drink 1 Water.' },
  { itemId: 'food', interval: 10, label: 'Food', icon: 'utensils', warning: 'Hungry', use: 'You eat 1 Food.' },
] as const;

type Ration = typeof rations[number];

/** Gives the next ration interval using the same traits as travel. */
function rationInterval(session: NeighborhoodWatchState, ration: Ration): number {
  return ration.itemId === 'food'
    ? ration.interval + (hasCreationTrait(session, 'boons', 'light-eater') ? 2 : 0)
    : ration.interval + (hasCreationTrait(session, 'boons', 'camelback') ? 2 : 0) -
      (hasCreationTrait(session, 'banes', 'always-thirsty') ? 1 : 0);
}

/** Restores warnings on older saves from their most recent recorded ration events. */
function missedRations(session: NeighborhoodWatchState): Set<Ration['itemId']> {
  if (session.missedRations) return new Set(session.missedRations);
  const missed = new Set<Ration['itemId']>();
  for (const { text } of readGameLog(session)) {
    for (const ration of rations) {
      if (text.startsWith('You’re out of ' + ration.itemId + '.')) missed.add(ration.itemId);
      else if (text === ration.use) missed.delete(ration.itemId);
    }
  }
  return missed;
}

/** Counts elapsed blocks from the last manual use of this ration. */
function rationBlocks(session: NeighborhoodWatchState, ration: Ration, blocks: number): number {
  const lastUse = ration.itemId === 'water' ? session.lastManualDrinkBlock : session.lastManualMealBlock;
  return blocks - (lastUse ?? 0);
}

/** Consumes one carried ration and restarts only its own interval. */
export function useRation(session: NeighborhoodWatchState, index: number): NeighborhoodWatchState {
  const stack = session.inventory[index];
  const ration = rations.find(({ itemId }) => itemId === stack?.itemId);
  if (!stack || !ration) throw new Error('That ration stack is no longer available.');
  const inventory = [...session.inventory];
  if (stack.quantity === 1) inventory.splice(index, 1);
  else inventory[index] = { ...stack, quantity: stack.quantity - 1 };
  const missed = missedRations(session);
  missed.delete(ration.itemId);
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  const entry = { text: ration.use, emphasis: 'highlight' as const };
  const block = session.blocksTraveled ?? 0;
  return { ...session, inventory,
    ...(ration.itemId === 'water' ? { lastManualDrinkBlock: block } : { lastManualMealBlock: block }),
    missedRations: [...missed],
    ...(scene ? { scenes: { ...session.scenes, [id]: { ...scene, log: [...sceneHistory(scene), entry] } } }
      : { arrivalLog: [...(session.arrivalLog ?? []), entry] }),
  };
}

/** Describes ration timing and the latest missed requirements for display. */
export function rationStatuses(session: NeighborhoodWatchState): ConditionStripModel['statuses'] {
  const missed = missedRations(session);
  return [...rations].reverse().map((ration) => {
    const { itemId: id, label, icon, warning } = ration;
    const interval = rationInterval(session, ration);
    const remaining = interval - rationBlocks(session, ration, session.blocksTraveled ?? 0) % interval;
    if (missed.has(id)) return { id, icon, text: warning, state: 'warning' };
    if (remaining === 1) return { id, icon, text: label + ' due', state: 'due' };
    return { id, icon, text: label + ' in ' + remaining + ' blocks' };
  });
}

/** Commits one successful block of travel and the rations due on arrival. */
export function travelTo(session: NeighborhoodWatchState, destination: LocationId): readonly ModuleRequest[] {
  const blocksTraveled = (session.blocksTraveled ?? 0) + 1;
  const inventory = [...session.inventory];
  const arrivalLog: SceneLogEntry[] = [];
  const fields = session.character.fields;
  let health = fields.health;
  const missed = missedRations(session);
  for (const ration of rations) {
    const interval = rationInterval(session, ration);
    if (rationBlocks(session, ration, blocksTraveled) % interval !== 0) continue;
    const index = inventory.findIndex(({ itemId, quantity }) => itemId === ration.itemId && quantity > 0);
    if (index >= 0) {
      const stack = inventory[index];
      if (stack.quantity === 1) inventory.splice(index, 1);
      else inventory[index] = { ...stack, quantity: stack.quantity - 1 };
      missed.delete(ration.itemId);
      arrivalLog.push({ text: ration.use, emphasis: 'highlight' });
      continue;
    }
    missed.add(ration.itemId);
    const lostHealth = health > 0;
    health = Math.max(0, health - 1);
    arrivalLog.push({ text: 'You’re out of ' + ration.itemId +
      (lostHealth ? '. You lose 1 Health.' : '.'), emphasis: 'warning' });
  }
  return [
    { type: 'replaceModuleState', moduleState: { ...session, currentLocationId: destination,
      previousLocationId: session.currentLocationId,
      time: advanceTime(session.time ?? startTime(() => 0)), blocksTraveled, inventory, arrivalLog,
      missedRations: [...missed],
      character: { ...session.character, fields: { ...fields, health } } } },
    { type: 'enterRoom', roomId: destination },
  ];
}
