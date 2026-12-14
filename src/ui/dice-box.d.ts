declare module '@3d-dice/dice-box' {
  export default class DiceBox {
    constructor(options: { container: string; assetPath: string; scale?: number; offscreen?: boolean });
    init(): Promise<void>;
    clear(): void;
    roll(notation: string, options?: { themeColor?: string }): Promise<{ readonly value: number }[]>;
  }
}
