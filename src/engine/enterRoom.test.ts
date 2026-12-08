import { expect, test } from 'vitest';
import { enterRoom } from './enterRoom';
import type { GameState } from './gameState';

test ('entering a valid room updates the player location and emits an event', () => {
  const startingState: GameState = {currentRoomId: null, pendingRoll: null};

  const result = enterRoom(
    startingState, 
    { type: 'enterRoom', roomId: 'storeroom'},
    { roomIds: ['storeroom'], searchDiceExpression: '1d6'},
  );

  expect(result.state.currentRoomId).toBe("storeroom");
  expect(result.events).toEqual([{ type: 'roomEntered', roomId: 'storeroom'}]);
  expect(startingState.currentRoomId).toBeNull();
});

test('rejects a room that the active module does not define', () => {
  const startingState: GameState = { currentRoomId: null, pendingRoll: null};

  expect(() =>
    enterRoom(startingState, 
      { type: 'enterRoom', roomId: 'attic'}, 
      { roomIds: ['storeroom'], searchDiceExpression: '1d6'}),
  ).toThrow(RangeError);

  expect(startingState.currentRoomId).toBeNull();
});