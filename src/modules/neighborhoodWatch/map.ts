/** Column and row labels for the neighborhood map. */
export const mapLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

/** A valid label on either axis. */
type MapLabel = (typeof mapLabels)[number];

/** A location ID with the column first and the row second. */
export type LocationId = `${MapLabel}${MapLabel}`;

/** All 100 location IDs, in display order from the top row down. */
export const locationIds = mapLabels.flatMap((row) =>
  mapLabels.map((column): LocationId => `${column}${row}`),
);