import type { Taggable } from './tags';

/** A character sheet with room for game-specific fields. */
export type CharacterSheet<Fields = Record<string, never>> = Taggable & {
  /** The player's chosen name, or null while it is unset. */
  readonly name: string | null;

  /** Fields defined by the active module. */
  readonly fields: Fields;
};

/** A stack of one item type in the character's inventory. */
export type InventoryStack = Taggable & {
  /** The item ID defined by the active module. */
  readonly itemId: string;

  /** The number of items in this stack. */
  readonly quantity: number;
};

/** The items a character is carrying. */
export type CharacterInventory = readonly InventoryStack[];
