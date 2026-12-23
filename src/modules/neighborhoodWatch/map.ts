/** Column and row labels for the neighborhood map. */
export const mapLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

/** A valid label on either axis. */
type MapLabel = (typeof mapLabels)[number];

/** A location ID with the column first and the row second. */
export type SurfaceId = `${MapLabel}${MapLabel}`;
export type LocationId = SurfaceId | `${SurfaceId}-u` | `${SurfaceId}-i`;

export function underground(id: LocationId): boolean {
  return id.endsWith('-u');
}

export function streetId(id: LocationId): SurfaceId {
  return id.slice(0, 2) as SurfaceId;
}

/** All 100 location IDs, in display order from the top row down. */
export const locationIds = mapLabels.flatMap((row) =>
  mapLabels.map((column): SurfaceId => `${column}${row}`),
);
export const undergroundIds = locationIds.map((id): LocationId => id + '-u' as LocationId);
/** Identifies an interior room rather than a map tile. */
export function isInterior(id: LocationId): boolean {
  return id.endsWith('-i');
}

/** Gets the interior room linked to a street coordinate. */
export function interiorId(id: LocationId): LocationId {
  return `${streetId(id)}-i`;
}

export const allLocationIds = [...locationIds, ...undergroundIds, ...locationIds.map(interiorId)];
type Direction = 'North' | 'East' | 'South' | 'West';

/** Returns the canonical key shared by both sides of a connection. */
export function connectionKey(first: LocationId, second: LocationId): string {
  return [first, second].sort().join(':');
}

/** Builds legal cardinal exits for a coordinate within the configured grid. */
export function exitsFor(location: LocationId): readonly { direction: Direction; target: LocationId }[] {
  if (isInterior(location)) return [];
  const column = mapLabels.indexOf(location[0] as typeof mapLabels[number]);
  const row = mapLabels.indexOf(location[1] as typeof mapLabels[number]);
  return ([
    ['North', mapLabels[column] + String.fromCharCode(65 + row - 1)],
    ['East', String.fromCharCode(65 + column + 1) + mapLabels[row]],
    ['South', mapLabels[column] + String.fromCharCode(65 + row + 1)],
    ['West', String.fromCharCode(65 + column - 1) + mapLabels[row]],
  ] as const).filter((item): item is readonly [Direction, string] =>
    mapLabels.includes(item[1][0] as typeof mapLabels[number]) &&
    mapLabels.includes(item[1][1] as typeof mapLabels[number]))
    .map(([direction, target]) => ({ direction, target: (underground(location) ? target + '-u' : target) as LocationId }));
}
