import type { GameState } from './gameState';

/** A request the engine sends to the active module. */
export type EngineRequest =
  | {
      /** Asks what to show as the player enters the destination room. */
      readonly type: 'enteringRoom';
      readonly roomId: string;
      readonly state: GameState;
    }
  | {
      /** Asks what to offer after the player has entered the room. */
      readonly type: 'roomEntered';
      readonly roomId: string;
      readonly state: GameState;
    };