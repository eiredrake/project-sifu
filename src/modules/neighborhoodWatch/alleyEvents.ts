import type { RollTable } from '../../engine/linkedRollTables';
import type { Check } from './savingThrows';
import type { LocationId } from './map';

const entries = [
  ['falling-fire-escape', 'A rusted ladder tears loose overhead.'],
  ['flooded-drain', 'Water backs up through a storm grate.'],
  ['fresh-trail', 'Wet footprints lead from a dry doorway and stop halfway down the alley.'],
  ['gate-slams-shut', 'A loose service gate slams shut.'],
  ['no-event', ''],
  ['dumpster-fire', 'Smoke pours out from under the lid of a dumpster.'],
  ['giveaway-noise', 'Your foot catches a bottle and it shatters.'],
  ['wrong-shadow', 'Your shadow stops under a fire escape. You take another step. It stays there, then turns its head to look at you.'],
  ['motion-light', 'A security light snaps on, revealing a recessed service door.'],
  ['something-in-the-drain', 'A voice under the grate whispers your name.'],
] as const;

export type AlleyEventId = typeof entries[number][0];
export type AlleyEvent = {
  readonly id: AlleyEventId;
  readonly resolved: boolean;
  readonly target?: LocationId;
  readonly choice?: string;
  readonly dice?: readonly number[];
};

/** The ordinary d10 event table reached only through Alley Discovery's event branch. */
export const alleyEvents: RollTable = {
  id: 'alley-events', diceExpression: '1d10', rows: entries.map(([id, text], index) => ({
    id, min: index + 1, max: index + 1,
    outcome: { type: 'result', result: { kind: 'alley-event', id, label: id, data: text } },
  })),
};

/** Checks called by Alley event actions. */
export const alleyChecks = {
  avoid: { ability: { kind: 'save', id: 'avoid' }, tn: 9, label: 'Avoid' },
  wade: { ability: { kind: 'save', id: 'toughness' }, tn: 8, label: 'Toughness' },
  notice: { ability: { kind: 'skill', id: 'notice' }, tn: 8, label: 'Notice' },
  lockpick: { ability: { kind: 'skill', id: 'lockpick' }, tn: 9, label: 'Lockpick' },
  push: { ability: { kind: 'save', id: 'toughness' }, tn: 11, label: 'Toughness' },
  sanity: { ability: { kind: 'save', id: 'sanitySave' }, tn: 9, label: 'Sanity Save' },
} as const satisfies Record<string, Check & { label: string }>;
