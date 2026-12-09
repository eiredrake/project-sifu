import { expect, test, vi } from 'vitest';
import type { GameState } from './gameState';
import { submitRoll } from './submitRoll';

test('passes the raw dice faces to the module in the order rolled', () => {
  const state: GameState = {
    currentRoomId: 'storeroom',
    pendingRoll: { actionId: 'search-storeroom', diceExpression: '2d6+1' },
  };
  const handleRequest = vi.fn(() => []);
  const gameModule = { roomIds: ['storeroom'], handleRequest };

  const result = submitRoll(state, [2, 5], gameModule);

  expect(result.state.pendingRoll).toBeNull();
  expect(handleRequest).toHaveBeenCalledWith({
    type: 'rollCompleted',
    actionId: 'search-storeroom',
    faces: [2, 5],
    state: result.state,
  });
});