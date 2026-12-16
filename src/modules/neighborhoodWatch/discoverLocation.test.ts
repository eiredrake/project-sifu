import { expect, test } from 'vitest';
import { discoverLocation } from './discoverLocation';
import { locationRanges } from './locationTypes';
import { createInitialState } from './state';

test('a discovered square keeps its original location type', () => {
  const initialState = createInitialState();
  const firstVisit = discoverLocation(initialState, 53);
  const revisit = discoverLocation(firstVisit, 91);

  expect(firstVisit.discoveredLocations.AA).toBe('Store');
  expect(revisit.discoveredLocations.AA).toBe('Store');
  expect(initialState.discoveredLocations.AA).toBeUndefined();
});
test('all 100 faces match exactly one range and resolve to the specified location', () => {
  const boundaries = [
    [20, 'Road'], [32, 'Alley'], [52, 'House'], [64, 'Store'], [69, 'Cemetery / Graveyard'],
    [73, 'Sewer Entrance'], [81, 'Park'], [87, 'Garage'], [91, 'Holy Place'],
    [98, 'Parking Lot'], [100, 'Hospital'],
  ] as const;
  const initial = createInitialState();
  for (let face = 1; face <= 100; face += 1) {
    expect(locationRanges.filter(([min, max]) => face >= min && face <= max)).toHaveLength(1);
    expect(discoverLocation(initial, face).discoveredLocations.AA)
      .toBe(boundaries.find(([max]) => face <= max)?.[1]);
  }
  for (const invalid of [0, 101, 1.5, NaN]) {
    expect(() => discoverLocation(initial, invalid)).toThrow(RangeError);
  }
});
