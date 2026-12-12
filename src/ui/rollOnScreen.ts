import type DiceBox from '@3d-dice/dice-box';

let diceBoxReady: Promise<DiceBox> | undefined;

/**
 * Animates a roll in the dice tray and returns the individual die values.
 * @param diceExpression - Dice notation supported by Dice Box, such as '1d6'.
 * @returns The settled die values and whether Dice Box created a visible renderer.
 */
export async function rollOnScreen(diceExpression: string): Promise<{
  faces: number[];
  hasCanvas: boolean;
}> {
  diceBoxReady ??= import('@3d-dice/dice-box').then(async ({ default: DiceBox }) => {
    const diceBox = new DiceBox({
      container: '#dice-tray', assetPath: '/assets/', scale: 10, offscreen: false,
    });
    await diceBox.init();
    return diceBox;
  }).catch((error: unknown) => {
    diceBoxReady = undefined;
    throw error;
  });

  const diceBox = await diceBoxReady;
  const diceResults = await diceBox.roll(diceExpression);
  return {
    faces: diceResults.map((die) => die.value),
    hasCanvas: Boolean(document.querySelector('#dice-tray canvas')),
  };
}
