/** Neighborhood Watch gear definitions. */
export const gearTable = {
  'snow-shovel': {
    name: 'snow shovel',
    examination: 'Its handle is exposed, and the blade is half buried in the snow.',
  },
} as const;

export type GearInstance = {
  readonly id: string;
  readonly gearId: keyof typeof gearTable;
};
