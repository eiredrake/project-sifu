import { expect, test } from 'vitest';
import { discoverLocation } from './discoverLocation';
import { createInitialState } from './state';

test('a discovered square keeps its original location type', () => {
  const initialState = createInitialState();
  const firstVisit = discoverLocation(initialState, 4);
  const revisit = discoverLocation(firstVisit, 9);

  expect(firstVisit.discoveredLocations.AA).toBe('Store');
  expect(revisit.discoveredLocations.AA).toBe('Store');
  expect(initialState.discoveredLocations.AA).toBeUndefined();
});