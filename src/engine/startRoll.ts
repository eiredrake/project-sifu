import type { EngineEvent } from './engineEvents';
import type { GameState } from './gameState';

/**
 * Starts a roll the engine offered to the player.
 *
 * @param state - The current game state. No roll may already be pending.
 * @param offer - The selected roll offer from the engine.
 * @returns The next state, with the requested roll pending.
 * @throws {Error} If a roll is already pending.
 */
export function startRoll(
  state: GameState,
  offer: Extract<EngineEvent, { type: 'rollOffered' }>,
): GameState {
  if (state.pendingRoll !== null) {
    throw new Error('Finish the pending roll before starting another.');
  }

  return {
    ...state,
    pendingRoll: {
      actionId: offer.actionId,
      diceExpression: offer.diceExpression,
      ...(offer.owner ? { owner: offer.owner } : {}),
    },
  };
}