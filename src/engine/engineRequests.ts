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
    }
    | {
      /** Asks the module to interpret the completed roll. */
      readonly type: 'rollCompleted';
  
      /** The module's ID for the action that requested this roll. */
      readonly actionId: string;
  
      /** The individual die results, in the order rolled. */
      readonly faces: readonly number[];
  
      /** The current state after clearing the pending roll. */
      readonly state: GameState;
    };