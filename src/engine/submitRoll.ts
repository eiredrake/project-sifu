import type { EngineEvent } from './engineEvents';
import type { GameModule } from './gameModule';
import type { GameState } from './gameState';
import { fromFormula } from '@diegesis/dice-notation';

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
): { readonly state: GameState; readonly events: readonly EngineEvent[] } {
  const { pendingRoll } = state;

  if (pendingRoll === null) {
    throw new Error('There is no roll waiting for a result.');
  }

  const { diceExpression } = pendingRoll;
  const parsed = fromFormula(diceExpression);
  let dice = parsed;
  
  if (typeof parsed === 'object' && '+' in parsed && Number.isSafeInteger(parsed['+'][1])) {
    dice = parsed['+'][0];
  } else if (typeof parsed === 'object' && '-' in parsed && Number.isSafeInteger(parsed['-'][1])) {
    dice = parsed['-'][0];
  }
  
  if (typeof dice !== 'object' || !('type' in dice) || dice.type !== 'die') {
    throw new Error(`Unsupported dice expression: ${diceExpression}`);
  }
  
  if (dice.faces.kind !== 'number' || dice.modifiers?.length) {
    throw new Error(`Unsupported dice expression: ${diceExpression}`);
  }
  
  const diceCount = dice.count;
  const sides = dice.faces.value;

  if (faces.length !== diceCount) {
    throw new RangeError(`Expected ${diceCount} die result(s).`);
  }

  for (const face of faces) {
    if (!Number.isInteger(face) || face < 1 || face > sides) {
      throw new RangeError(`Each die result must be an integer from 1 to ${sides}.`);
    }
  }

  const nextState = { ...state, pendingRoll: null };
  const requests = gameModule.handleRequest?.({
    type: 'rollCompleted',
    actionId: pendingRoll.actionId,
    faces,
    state: nextState,
  }) ?? [];

  const events: EngineEvent[] = [];
  for (const request of requests) {
    if (request.type === 'showText') {
      events.push({ ...request, type: 'textOutput' });
    }
  }

  return { state: nextState, events };
}