/** Neighborhood Watch gear definitions. */
export const gearTable = {
  'snow-shovel': {
    name: 'snow shovel',
    examination: 'Its handle is intact, and the blade is scuffed from use.',
  },
  flashlight: { name: 'flashlight', examination: 'The casing is scuffed, but the lens is intact.' },
  bandages: { name: 'bandage roll', examination: 'The wrapper is still sealed.' },
  'work-gloves': { name: 'pair of work gloves', examination: 'The palms are reinforced.' },
  food: { name: 'food', examination: 'The food is still wrapped.' },
  water: { name: 'water', examination: 'The bottle is sealed.' },
  clothing: { name: 'discarded clothing', examination: 'The clothing is worn but usable.' },
  weapon: { name: 'discarded weapon', examination: 'It is scratched from use.' },
  book: { name: 'discarded book', examination: 'A few of its pages are creased.' },
  'adult-backpack': { name: 'empty adult backpack', examination: 'All its pockets are empty.' },
  briefcase: { name: 'empty briefcase', examination: 'The case is empty.' },
  'child-backpack': { name: 'empty child’s backpack', examination: 'There is nothing inside.' },
} as const;

export type GearInstance = {
  readonly id: string;
  readonly gearId: keyof typeof gearTable;
};
