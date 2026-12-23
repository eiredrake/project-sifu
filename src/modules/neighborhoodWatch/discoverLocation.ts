import { underground } from './map';
import { locationRanges, undergroundRanges } from './locationTypes';
import type { NeighborhoodWatchState } from './state';

/**
 * Records the location type for the player's current square on its first visit.
 * @param state - The current Neighborhood Watch session.
 * @param face - The d100 result, an integer from 1 through 100.
 * @returns The updated session, or the original session if the square is already known.
 * @throws {RangeError} If the die face is outside the accepted range or isn't an integer.
 */
export function discoverLocation(
  state: NeighborhoodWatchState,
  face: number,
): NeighborhoodWatchState {
  if (!Number.isInteger(face) || face < 1 || face > 100) {
    throw new RangeError('The location roll must be an integer from 1 to 100.');
  }

  const { currentLocationId, discoveredLocations } = state;
  if (discoveredLocations[currentLocationId] !== undefined) {
    return state;
  }

  const ranges = underground(currentLocationId) ? undergroundRanges : locationRanges;
  const range = ranges.find(([min, max]) => face >= min && face <= max);
  if (!range) throw new Error('Missing location table range for ' + face);
  const locationType = range[2];

  return {
    ...state,
    discoveredLocations: { ...discoveredLocations, [currentLocationId]: locationType },
  };
}