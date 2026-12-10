import { expect, test } from 'vitest';
import { demoModule } from '../modules/demoModule';
import { neighborhoodWatchModule } from '../modules/neighborhoodWatch/module';
import { selectAction, startSession } from './session';
import { submitRoll } from './submitRoll';

/** Verifies that the storeroom module supplies its own initial choice. */
function opensStoreroom(): void {
  const opened = startSession(demoModule);
  expect(opened.state.currentRoomId).toBeNull();
  expect(opened.events).toContainEqual({
    type: 'actionOffered', actionId: 'enter-storeroom', label: 'Enter Storeroom',
  });
  const entered = selectAction(opened.state, 'enter-storeroom', demoModule);
  expect(entered.state.currentRoomId).toBe('storeroom');
  expect(entered.events).toContainEqual(expect.objectContaining({
    type: 'rollOffered', diceExpression: '1d6',
  }));
}

/** Verifies that Neighborhood Watch installs initial data before entering its first room. */
function opensNeighborhoodWatch(): void {
  const opened = startSession(neighborhoodWatchModule);
  expect(opened.state.currentRoomId).toBe('AA');
  expect(opened.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', diceExpression: '1d10',
  }));
  expect(() => selectAction(opened.state, 'move', neighborhoodWatchModule))
    .toThrow('Finish the pending roll');
  const completed = submitRoll(opened.state, [4], neighborhoodWatchModule);
  expect(completed.state.moduleState).toMatchObject({ discoveredLocations: { AA: 'Store' } });
}

test('Storeroom Demo offers an action that the engine sends back to the module', opensStoreroom);
test('Neighborhood Watch supplies its state, starting room, and required roll', opensNeighborhoodWatch);
