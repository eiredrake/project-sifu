/** Location types indexed by the result of a 1d10 roll. */
export const locationTypeByRoll = {
  1: 'Road',
  2: 'Alley',
  3: 'House',
  4: 'Store',
  5: 'Cemetery / Graveyard',
  6: 'Sewer Entrance',
  7: 'Park',
  8: 'Garage',
  9: 'Holy Place',
  10: 'Parking Lot',
} as const;

/** A location type the module can assign to a map square. */
export type LocationType = (typeof locationTypeByRoll)[keyof typeof locationTypeByRoll];