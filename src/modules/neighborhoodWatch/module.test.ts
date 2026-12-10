import { expect, test } from 'vitest';
import { enterRoom } from '../../engine/enterRoom';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule } from './module';
import { createNeighborhoodWatchSession } from './state';

test('entering AA requests a d10 and a roll of 4 discovers a Store', () => {
  const session = createNeighborhoodWatchSession();
  const command = { type: 'enterRoom', roomId: 'AA' } as const;
  const entry = enterRoom(session, command, neighborhoodWatchModule);

  expect(entry.state.pendingRoll).toEqual({
    actionId: 'discover-location',
    diceExpression: '1d10',
  });

  const result = submitRoll(entry.state, [4], neighborhoodWatchModule);

  expect(result.state.pendingRoll).toBeNull();
  expect(result.state.moduleState).toMatchObject({ discoveredLocations: { AA: 'Store' } });
  expect(result.events).toContainEqual(expect.objectContaining({
    type: 'textOutput',
    target: 'narration',
    text: 'Location AA: Store.',
  }));
});