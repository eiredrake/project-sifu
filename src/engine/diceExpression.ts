import { fromFormula } from '@diegesis/dice-notation';

/** Extracts the supported dice count and faces from a pending roll expression. */
export function getDiceShape(expression: string) {
  const parsed = fromFormula(expression);
  let dice = parsed;
  if (typeof parsed === 'object' && '+' in parsed && Number.isSafeInteger(parsed['+'][1])) {
    dice = parsed['+'][0];
  } else if (typeof parsed === 'object' && '-' in parsed && Number.isSafeInteger(parsed['-'][1])) {
    dice = parsed['-'][0];
  }
  if (typeof dice !== 'object' || !('type' in dice) || dice.type !== 'die' ||
      dice.faces.kind !== 'number' || dice.modifiers?.length ||
      typeof dice.count !== 'number' || !Number.isSafeInteger(dice.count) || dice.count < 1) {
    throw new Error('Unsupported dice expression: ' + expression);
  }
  return { diceCount: dice.count, sides: dice.faces.value };
}
