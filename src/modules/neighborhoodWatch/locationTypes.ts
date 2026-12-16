/** Inclusive d100 ranges for first-visit location discovery. */
export const locationRanges = [
  [1, 20, 'Road'],
  [21, 32, 'Alley'],
  [33, 52, 'House'],
  [53, 64, 'Store'],
  [65, 69, 'Cemetery / Graveyard'],
  [70, 73, 'Sewer Entrance'],
  [74, 81, 'Park'],
  [82, 87, 'Garage'],
  [88, 91, 'Holy Place'],
  [92, 98, 'Parking Lot'],
  [99, 100, 'Hospital'],
] as const;

/** A location type the module can assign to a map square. */
export type LocationType = (typeof locationRanges)[number][2];
