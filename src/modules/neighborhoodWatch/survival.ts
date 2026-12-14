import { hasCreationTrait } from './creationTraits';
import type { ModuleRequest } from '../../engine/moduleRequests';
import type { LocationId } from './map';
import type { NeighborhoodWatchState, SceneLogEntry } from './state';
import { advanceTime, startTime } from './weather';

const rations = [
  { itemId: 'water', interval: 5, use: 'You drink 1 Water.' },
  { itemId: 'food', interval: 10, use: 'You eat 1 Food.' },
] as const;

/** Commits one successful block of travel and the rations due on arrival. */
export function travelTo(session: NeighborhoodWatchState, destination: LocationId): readonly ModuleRequest[] {
  const blocksTraveled = (session.blocksTraveled ?? 0) + 1;
  const inventory = [...session.inventory];
  const arrivalLog: SceneLogEntry[] = [];
  const fields = session.character.fields;
  let health = fields.health;
  for (const ration of rations) {
    const interval = ration.itemId === 'food'
      ? ration.interval + (hasCreationTrait(session, 'boons', 'light-eater') ? 2 : 0)
      : ration.interval + (hasCreationTrait(session, 'boons', 'camelback') ? 2 : 0) -
        (hasCreationTrait(session, 'banes', 'always-thirsty') ? 1 : 0);
    if (blocksTraveled % interval !== 0) continue;
    const index = inventory.findIndex(({ itemId, quantity }) => itemId === ration.itemId && quantity > 0);
    if (index >= 0) {
      const stack = inventory[index];
      if (stack.quantity === 1) inventory.splice(index, 1);
      else inventory[index] = { ...stack, quantity: stack.quantity - 1 };
      arrivalLog.push({ text: ration.use, emphasis: 'highlight' });
      continue;
    }
    const lostHealth = health > 0;
    health = Math.max(0, health - 1);
    arrivalLog.push({ text: 'You’re out of ' + ration.itemId +
      (lostHealth ? '. You lose 1 Health.' : '.'), emphasis: 'warning' });
  }
  if (fields.health > 0 && health === 0) {
    arrivalLog.push({ text: (session.character.name ?? 'You') + ' can no longer fight.', emphasis: 'warning' });
  }
  return [
    { type: 'replaceModuleState', moduleState: { ...session, currentLocationId: destination,
      previousLocationId: session.currentLocationId,
      time: advanceTime(session.time ?? startTime(() => 0)), blocksTraveled, inventory, arrivalLog,
      character: { ...session.character, fields: { ...fields, health } } } },
    { type: 'enterRoom', roomId: destination },
  ];
}
