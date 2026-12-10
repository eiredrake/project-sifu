import { expect, test } from 'vitest';
import type { GameModule } from './gameModule';
import { neighborhoodWatchModule } from '../modules/neighborhoodWatch/module';
import { selectAction, startSession } from './session';
import { submitRoll } from './submitRoll';

/** Verifies that a module supplies its own initial choice. */
function opensModuleWithActions(): void {
  const gameModule: GameModule = {
    roomIds: ['test-room'],
    handleRequest(request) {
      if (request.type === 'sessionStarted') {
        return [{ type: 'offerAction', actionId: 'enter', label: 'Enter test room' }];
      }
      if (request.type === 'actionSelected' && request.actionId === 'enter') {
        return [{ type: 'enterRoom', roomId: 'test-room' }];
      }
      return [];
    },
  };
  const opened = startSession(gameModule);
  expect(opened.state.currentRoomId).toBeNull();
  expect(opened.events).toContainEqual({
    type: 'actionOffered', actionId: 'enter', label: 'Enter test room',
  });
  const entered = selectAction(opened.state, 'enter', gameModule);
  expect(entered.state.currentRoomId).toBe('test-room');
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

test('sends a module-authored action back to its module', opensModuleWithActions);
test('Neighborhood Watch supplies its state, starting room, and required roll', opensNeighborhoodWatch);
