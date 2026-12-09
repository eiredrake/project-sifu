declare module '@3d-dice/dice-box' {
  export default class DiceBox {
    constructor(options: { container: string; assetPath: string; scale?: number });
    init(): Promise<void>;
    roll(notation: string): Promise<{ readonly value: number }[]>;
  }
}