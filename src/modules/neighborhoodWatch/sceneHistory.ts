import type { GameLogEntry } from '../../engine/gameModule';
import type { LocationId } from './map';
import type { NeighborhoodWatchScene, NeighborhoodWatchState, SceneLogEntry } from './state';

export const carWarning = 'A car skids sideways toward you.';

/** Returns the scene history, with a fallback for saves predating the log. */
export function sceneHistory(scene: NeighborhoodWatchScene): readonly SceneLogEntry[] {
  return scene.log ?? [carWarning, scene.dodgeOutcome, scene.gearMessage].filter(
    (message): message is string => Boolean(message),
  );
}


/** Addresses each saved entry by location, visit, and position within that visit. */
function savedEntries(session: NeighborhoodWatchState): Map<string, GameLogEntry> {
  const entries = new Map<string, GameLogEntry>();
  const locations = new Set([...Object.keys(session.scenes ?? {}), ...Object.keys(session.earlierVisits ?? {})]);
  for (const id of locations as Set<LocationId>) {
    const scene = session.scenes?.[id];
    const visits = [...(session.earlierVisits?.[id] ?? []), ...(scene ? [sceneHistory(scene)] : [])];
    visits.forEach((visit, visitIndex) => visit.forEach((entry, entryIndex) => {
      entries.set(id + ':' + visitIndex + ':' + entryIndex, {
        location: id, ...(typeof entry === 'string' ? { text: entry } : entry),
      });
    }));
  }
  return entries;
}

/** Preserves chronological references as visits move from the current log into history. */
export function recordLogOrder(previous: NeighborhoodWatchState | undefined,
  next: NeighborhoodWatchState): NeighborhoodWatchState {
  if (previous?.scenes === next.scenes && previous?.earlierVisits === next.earlierVisits) return next;
  if (!next.scenes && !next.earlierVisits) return next;
  const order = next.logOrder ?? (previous ? [...savedEntries(previous).keys()] : []);
  const known = new Set(order);
  const added = [...savedEntries(next).keys()].filter((key) => !known.has(key));
  return added.length || !next.logOrder ? { ...next, logOrder: [...order, ...added] } : next;
}

/** Reads the same persisted entries as the Scene Log, in whole-game order. */
export function readGameLog(session: NeighborhoodWatchState | undefined): readonly GameLogEntry[] {
  if (!session) return [];
  const entries = savedEntries(session);
  const ordered: GameLogEntry[] = [];
  for (const key of session.logOrder ?? []) {
    const entry = entries.get(key);
    if (!entry) continue;
    ordered.push(entry);
    entries.delete(key);
  }
  ordered.push(...entries.values());
  for (const entry of session.arrivalLog ?? []) {
    ordered.push({ location: session.currentLocationId,
      ...(typeof entry === 'string' ? { text: entry } : entry) });
  }
  return ordered;
}
