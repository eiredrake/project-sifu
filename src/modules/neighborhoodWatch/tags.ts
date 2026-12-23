import type { Tag, Taggable } from '../../engine/tags';

/** Neighborhood Watch's stable tag IDs. */
export const neighborhoodTags = {
  humanoid: 'neighborhood-watch:humanoid',
  animal: 'neighborhood-watch:animal',
  hungry: 'neighborhood-watch:hungry',
  evil: 'neighborhood-watch:evil',
  animated: 'neighborhood-watch:animated',
  magical: 'neighborhood-watch:magical',
  flammable: 'neighborhood-watch:flammable',
  communications: 'neighborhood-watch:communications',
  lightSource: 'neighborhood-watch:light-source',
  battery: 'neighborhood-watch:battery',
  electrical: 'neighborhood-watch:electrical',
  hardened: 'neighborhood-watch:hardened',
  small: 'neighborhood-watch:small',
  weapon: 'neighborhood-watch:weapon',
  tool: 'neighborhood-watch:tool',
  cover: 'neighborhood-watch:cover',
  bladed: 'neighborhood-watch:bladed',
} as const satisfies Record<string, Tag>;

/** Environment object definitions available to Neighborhood Watch scenes. */
export const environmentObjects = {
  elevator: { id: 'elevator', tags: [neighborhoodTags.electrical] },
} as const satisfies Record<string, Taggable & { readonly id: string }>;
