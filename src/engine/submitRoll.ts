import type { EngineResult } from './applyModuleRequests';
import { runSessionRequest } from './session';
import type { GameModule } from './gameModule';
import type { GameState } from './gameState';
import { getDiceShape } from './diceExpression';

/**
 * Validates a pending roll and passes the individual faces to the module.
 *
 * @param state - The current state, which must have a pending roll.
 * @param faces - The die values in the order rolled. Each must be an integer.
 * @param gameModule - The active module that interprets the roll.
 * @returns The updated state and any text output requested by the module.
 * @throws {Error} If there is no pending roll or its expression is unsupported.
 * @throws {RangeError} If the number or value of the dice is invalid.
 */
export function submitRoll(
  state: GameState,
  faces: readonly number[],
  gameModule: GameModule,
): EngineResult {
  const { pendingRoll } = state;

  if (pendingRoll === null) {
    throw new Error('There is no roll waiting for a result.');
  }

  const { diceExpression } = pendingRoll;
  const { diceCount, sides } = getDiceShape(diceExpression);

  if (faces.length !== diceCount) {
    throw new RangeError(`Expected ${diceCount} die result(s).`);
  }

  for (const face of faces) {
    if (!Number.isInteger(face) || face < 1 || face > sides) {
      throw new RangeError(`Each die result must be an integer from 1 to ${sides}.`);
    }
  }

  const nextState = { ...state, pendingRoll: null };
  return runSessionRequest(gameModule, {
    type: 'rollCompleted',
    actionId: pendingRoll.actionId,
    faces,
    state: nextState,
  });
}
