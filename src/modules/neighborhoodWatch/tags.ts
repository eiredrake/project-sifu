import type { Tag, Taggable } from '../../engine/tags';

/** Neighborhood Watch's stable tag IDs. */
export const neighborhoodTags = {
  communications: 'neighborhood-watch:communications',
  battery: 'neighborhood-watch:battery',
  electrical: 'neighborhood-watch:electrical',
  hardened: 'neighborhood-watch:hardened',
  small: 'neighborhood-watch:small',
  weapon: 'neighborhood-watch:weapon',
  bladed: 'neighborhood-watch:bladed',
} as const satisfies Record<string, Tag>;

/** Environment object definitions available to Neighborhood Watch scenes. */
export const environmentObjects = {
  elevator: { id: 'elevator', tags: [neighborhoodTags.electrical] },
} as const satisfies Record<string, Taggable & { readonly id: string }>;
