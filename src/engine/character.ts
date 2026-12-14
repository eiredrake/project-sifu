import type { ImageViewerStyle } from './controls/image/imageModel';
import type { Taggable } from './tags';

/** Display data shared by player characters and encounters. Images use source strings. */
export type CharacterProfile = Taggable & {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly icon?: string;
  readonly image?: string;
  readonly imageAlt?: string;
  readonly iconAlt?: string;
  readonly imageStyle?: ImageViewerStyle;
};

/** A player character with module fields and optional player-added images. */
export type Character<Fields = Record<string, never>> = CharacterProfile & {
  readonly fields: Fields;
  readonly gallery?: readonly string[];
};

/** A nonplayer character with module-specific details. */
export type NPC<Fields = unknown> = CharacterProfile & {
  readonly kind: 'npc';
  readonly fields?: Fields;
};

/** A hostile or potentially hostile encounter with module-specific details. */
export type Adversary<Fields = unknown> = CharacterProfile & {
  readonly kind: 'monster';
  readonly fields?: Fields;
};

/** A character sheet with room for game-specific fields. */
export type CharacterSheet<Fields = Record<string, never>> =
  Omit<Character<Fields>, 'id' | 'name' | 'description'> &
  Partial<Pick<Character, 'id' | 'description'>> & {
  /** The player's chosen name, or null while it is unset. */
  readonly name: string | null;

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
