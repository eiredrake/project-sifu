import { locationTypeByRoll } from './locationTypes';
import type { NeighborhoodWatchState } from './state';

/**
 * Records the location type for the player's current square on its first visit.
 * @param state - The current Neighborhood Watch session.
 * @param face - The d10 result, an integer from 1 through 10.
 * @returns The updated session, or the original session if the square is already known.
 * @throws {RangeError} If the die face is outside the accepted range or isn't an integer.
 */
export function discoverLocation(
  state: NeighborhoodWatchState,
  face: number,
): NeighborhoodWatchState {
  if (!Number.isInteger(face) || face < 1 || face > 10) {
    throw new RangeError('The location roll must be an integer from 1 to 10.');
  }

  const { currentLocationId, discoveredLocations } = state;
  if (discoveredLocations[currentLocationId] !== undefined) {
    return state;
  }

  const locationType = locationTypeByRoll[face as keyof typeof locationTypeByRoll];

  return {
    ...state,
    discoveredLocations: { ...discoveredLocations, [currentLocationId]: locationType },
  };
}