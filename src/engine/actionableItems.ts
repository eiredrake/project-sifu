import type { Taggable } from './tags';

/** Shared action identifiers and their default display labels. */
export const itemActionLabels = {
  examine: 'Examine', 'pick-up': 'Pick Up', 'pick-up-and-equip': 'Pick Up and Equip', open: 'Open', close: 'Close',
  help: 'Help', rescue: 'Rescue', arrest: 'Arrest', restrain: 'Restrain', leave: 'Leave',
  'ask-about-crisis': 'Ask About the Crisis', 'buy-supplies': 'Buy Supplies', 'authorize-search': 'Ask to Search', 'enter-building': 'Enter Building',
  flee: 'Flee', stealth: 'Stealth',
  attack: 'Attack', 'talk-to': 'Talk To', 'run-away': 'Run Away', edit: 'Edit',
} as const;

export type ItemActionType = keyof typeof itemActionLabels;

/** An inline narration phrase and the available actions for its instance. */
export type ActionableItem = Taggable & {
  readonly id: string;
  readonly phrase: string;
  readonly actions: readonly ItemActionType[];
  readonly directEdit?: boolean;
};

/** Checks whether a value is a shared action identifier. */
export function isItemActionType(value: unknown): value is ItemActionType {
  return typeof value === 'string' && Object.hasOwn(itemActionLabels, value);
}
