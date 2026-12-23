import { activeTraumas, traumaDefinition, traumaFields, traumaRestricts } from './traumas';
import type { ConditionStripModel } from '../../engine/controls/conditionStrip/conditionModel';
import { readGameLog, sceneHistory } from './sceneHistory';
import { hasCreationTrait } from './creationTraits';
import type { ModuleRequest } from '../../engine/moduleRequests';
import type { LocationId } from './map';
import type { NeighborhoodWatchState, SceneLogEntry } from './state';
import { advanceTime, startTime } from './weather';

const rations = [
  { itemId: 'water', interval: 5, label: 'Thirst', icon: 'droplet', tone: 'teal', clock: 'lastDrink', use: 'You drink 1 Water.' },
  { itemId: 'food', interval: 10, label: 'Hunger', icon: 'utensils', tone: 'gold', clock: 'lastMeal', use: 'You eat 1 Food.' },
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

export const survivalBalance = { exhaustionPerTick: 1, exhaustionLimit: 12, restRecovery: 8, restTicks: 4 } as const;

/** Adapts legacy movement and ration markers until a game next advances survival time. */
function survivalClock(session: NeighborhoodWatchState) {
  return session.survival ?? {
    elapsed: session.blocksTraveled ?? 0, exhaustion: 0,
    lastMeal: session.lastManualMealBlock ?? 0, lastDrink: session.lastManualDrinkBlock ?? 0,
  };
}

/** Consumes one unit from a known available stack. */
function consume(inventory: NeighborhoodWatchState['inventory'][number][], index: number): void {
  const stack = inventory[index];
  if (stack.quantity === 1) inventory.splice(index, 1);
  else inventory[index] = { ...stack, quantity: stack.quantity - 1 };
}

/** Adds new survival messages to the current visit, including an unrevealed area. */
export function logSurvival(session: NeighborhoodWatchState, entries: readonly SceneLogEntry[]): NeighborhoodWatchState {
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  return scene ? { ...session, scenes: { ...session.scenes,
    [id]: { ...scene, log: [...sceneHistory(scene), ...entries] },
  } } : { ...session, arrivalLog: [...(session.arrivalLog ?? []), ...entries] };
}

/** Clears a ration shortage and restarts its clock at the current simulated time. */
function satisfyRation(session: NeighborhoodWatchState, ration: Ration): NeighborhoodWatchState {
  const missed = missedRations(session);
  missed.delete(ration.itemId);
  const clock = survivalClock(session);
  return { ...session, survival: { ...clock, [ration.clock]: clock.elapsed }, missedRations: [...missed] };
}

/** Consumes a ration directly from a discovery only if its need is already unmet. */
export function consumeFoundRation(session: NeighborhoodWatchState, itemId: string) {
  const ration = rations.find((entry) => entry.itemId === itemId);
  if (!ration || traumaRestricts(session.character.fields, itemId === 'food' ? 'eat' : 'drink') ||
      !missedRations(session).has(ration.itemId)) return undefined;
  return { session: satisfyRation(session, ration), message: ration.use };
}

/** Consumes one carried ration and restarts only its own interval. */
export function useRation(session: NeighborhoodWatchState, index: number): NeighborhoodWatchState {
  const stack = session.inventory[index];
  const ration = rations.find(({ itemId }) => itemId === stack?.itemId);
  if (!stack || !ration) throw new Error('That ration stack is no longer available.');
  if (traumaRestricts(session.character.fields, ration.itemId === 'food' ? 'eat' : 'drink')) {
    throw new Error('Your injury prevents you from consuming this. Seek medical attention at a hospital.');
  }
  const inventory = [...session.inventory];
  consume(inventory, index);
  return logSurvival(satisfyRation({ ...session, inventory }, ration),
    [{ text: ration.use, emphasis: 'highlight' }]);
}

/** Describes the three increasing need meters without changing the game. */
export function survivalMeters(session: NeighborhoodWatchState): NonNullable<ConditionStripModel['needs']> {
  const missed = missedRations(session);
  const clock = survivalClock(session);
  return [
    ...[...rations].reverse().map((ration) => {
      const { itemId: id, label, icon, tone } = ration;
      const maximum = rationInterval(session, ration);
      return { id, label, icon, tone, maximum,
        current: missed.has(id) ? maximum : Math.min(maximum, clock.elapsed - clock[ration.clock]) };
    }),
    { id: 'exhaustion', label: 'Exhaustion', icon: 'moon', tone: 'red',
      current: Math.min(clock.exhaustion, survivalBalance.exhaustionLimit), maximum: survivalBalance.exhaustionLimit },
  ];
}

/** Advances simulated time and applies rations as each interval becomes due. */
export function advanceSurvival(session: NeighborhoodWatchState, ticks: number, rest = false): {
  session: NeighborhoodWatchState; entries: readonly SceneLogEntry[];
} {
  const clock = { ...survivalClock(session) };
  const inventory = [...session.inventory];
  const entries: SceneLogEntry[] = [];
  const fields = session.character.fields;
  let health = fields.health;
  let fatalTrauma: string | undefined;
  let traumas = activeTraumas(fields).map((trauma) => {
    const { duration } = traumaDefinition(trauma.kind);
    return duration && trauma.expiresAt === undefined ? { ...trauma, expiresAt: clock.elapsed + duration } : trauma;
  });
  let elapsedTicks = 0;
  let time = session.time ?? startTime(() => 0);
  const missed = missedRations(session);
  for (let tick = 0; tick < ticks && health > 0; tick += 1) {
    elapsedTicks += 1;
    clock.elapsed += 1;
    time = advanceTime(time);
    for (const trauma of traumas) {
      const { name, healthLoss } = traumaDefinition(trauma.kind);
      if (!healthLoss || health <= 0) continue;
      const loss = Math.min(health, healthLoss);
      health -= loss;
      entries.push({ text: name + ': You lose ' + loss + ' Health.', emphasis: 'warning' });
      if (!health) fatalTrauma = name;
    }
    const expired = traumas.filter(({ expiresAt }) => expiresAt !== undefined && expiresAt <= clock.elapsed);
    for (const trauma of expired) {
      entries.push(traumaDefinition(trauma.kind).name + ' wears off.');
    }
    if (expired.length) traumas = traumas.filter((trauma) => !expired.includes(trauma));
    if (fatalTrauma) break;
    if (!rest) clock.exhaustion = Math.min(survivalBalance.exhaustionLimit,
      clock.exhaustion + survivalBalance.exhaustionPerTick);
    for (const ration of rations) {
      if ((clock.elapsed - clock[ration.clock]) % rationInterval(session, ration) !== 0) continue;
      const index = inventory.findIndex(({ itemId }) => itemId === ration.itemId);
      const restricted = traumaRestricts(fields, ration.itemId === 'food' ? 'eat' : 'drink');
      if (index >= 0 && !restricted) {
        consume(inventory, index);
        clock[ration.clock] = clock.elapsed;
        missed.delete(ration.itemId);
        entries.push({ text: ration.use, emphasis: 'highlight' });
      } else {
        missed.add(ration.itemId);
        const lostHealth = health > 0;
        health = Math.max(0, health - 1);
        const reason = restricted ? 'Your injury prevents you from using ' : 'You’re out of ';
        entries.push({ text: reason + ration.itemId +
          (lostHealth ? '. You lose 1 Health.' : '.'), emphasis: 'warning' });
      }
    }
  }
  if (rest && elapsedTicks === ticks && health > 0) {
    clock.exhaustion = Math.max(0, clock.exhaustion - survivalBalance.restRecovery);
  }
  return { entries, session: { ...session, time, inventory, survival: clock, fatalTrauma,
    missedRations: [...missed], character: { ...session.character,
      fields: { ...(fields.traumas || traumas.length ? traumaFields(fields, traumas) : fields), health },
    } } };
}

/** Commits one successful block of travel and the rations due on arrival. */
export function travelTo(session: NeighborhoodWatchState, destination: LocationId): readonly ModuleRequest[] {
  const advanced = advanceSurvival(session, 1);
  if (advanced.session.fatalTrauma) return [
    { type: 'replaceModuleState', moduleState: logSurvival(advanced.session, advanced.entries) },
  ];
  return [
    { type: 'replaceModuleState', moduleState: { ...advanced.session, currentLocationId: destination,
      previousLocationId: session.currentLocationId, blocksTraveled: (session.blocksTraveled ?? 0) + 1,
      arrivalLog: advanced.entries } },
    { type: 'enterRoom', roomId: destination },
  ];
}
