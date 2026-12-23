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
export const undergroundRanges = [
  [1, 32, 'Sewer Tunnel'], [33, 48, 'Waste Tunnel'], [49, 67, 'Subway Tunnel'],
  [68, 78, 'Subway Platform'], [79, 95, 'Utility Passage'], [96, 100, 'Maintenance Room'],
] as const;

export const allLocationRanges = [...locationRanges, ...undergroundRanges];
export type LocationType = (typeof allLocationRanges)[number][2];
