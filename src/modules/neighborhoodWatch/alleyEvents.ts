import { percentileTable } from './percentileTables';
import type { Check } from './savingThrows';
import type { LocationId } from './map';

const entries = [
  [10, 'falling-fire-escape', 'A rusted ladder tears loose overhead.'],
  [10, 'flooded-drain', 'Water backs up through a storm grate.'],
  [10, 'fresh-trail', 'Wet footprints lead from a dry doorway and stop halfway down the alley.'],
  [10, 'gate-slams-shut', 'A loose service gate slams shut.'],
  [10, 'no-event', ''],
  [10, 'dumpster-fire', 'Smoke pours out from under the lid of a dumpster.'],
  [10, 'giveaway-noise', 'Your foot catches a bottle and it shatters.'],
  [10, 'wrong-shadow', 'Your shadow stops under a fire escape. You take another step. It stays there, then turns its head to look at you.'],
  [10, 'motion-light', 'A security light snaps on, revealing a recessed service door.'],
  [10, 'something-in-the-drain', 'A voice under the grate whispers your name.'],
] as const;

export type AlleyEventId = typeof entries[number][1];
export type AlleyEvent = {
  readonly id: AlleyEventId;
  readonly resolved: boolean;
  readonly target?: LocationId;
  readonly choice?: string;
  readonly dice?: readonly number[];
};

/** Returns the authored narration for a saved Alley event. */
export function alleyEventNarration(id: AlleyEventId): string | undefined {
  return entries.find(([, eventId]) => eventId === id)?.[2];
}

/** Weighted event table reached from Contents. */
export const alleyEvents = percentileTable('alley-events', entries.map(([weight, id, text]) => [
  weight, { type: 'result', result: { kind: 'alley-event', id, label: id, data: text } },
]));

/** Checks called by Alley event actions. */
export const alleyChecks = {
  avoid: { ability: { kind: 'save', id: 'avoid' }, tn: 9, label: 'Avoid' },
  wade: { ability: { kind: 'save', id: 'toughness' }, tn: 8, label: 'Toughness' },
  notice: { ability: { kind: 'skill', id: 'notice' }, tn: 8, label: 'Notice' },
  lockpick: { ability: { kind: 'skill', id: 'lockpick' }, tn: 9, label: 'Lockpick' },
  push: { ability: { kind: 'save', id: 'toughness' }, tn: 11, label: 'Toughness' },
  sanity: { ability: { kind: 'save', id: 'sanitySave' }, tn: 9, label: 'Sanity Save' },
} as const satisfies Record<string, Check & { label: string }>;
