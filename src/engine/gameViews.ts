import type { GameState } from './gameState';
import type { ActionableItem } from './actionableItems';
import type { GridMap } from './controls/mapgrid/mapModel';

/** A module-owned view and the portable data it exposes. */
export type GameView = {
  readonly fields: readonly { readonly label: string; readonly value: string | number;
    readonly readOnlyTextbox?: boolean }[];
  readonly grid?: {
    readonly columns: number;
    readonly cells: readonly { readonly label: string; readonly description: string;
      readonly current: boolean; readonly displayName?: string; readonly edit?: ActionableItem }[];
  };
  readonly data: unknown;
  readonly liveMap?: GridMap;
};

/** Optional game-data contract provided by an installed module. */
export type GameViews = {
  readonly validate: (state: GameState) => void;
  readonly character: (state: GameState) => (GameView & { readonly name: string }) | null;
  readonly map: (state: GameState) => GameView;
  readonly renameCharacter: (state: GameState, name: string) => GameState;
};
