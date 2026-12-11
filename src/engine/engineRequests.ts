import type { GameState } from './gameState';
import type { ItemActionType, itemActionLabels } from './actionableItems';
import type { Appearance } from './moduleAppearance';
import type { ModulePreferences } from './modulePreferences';

/** A request the engine sends to the active module. */
export type EngineRequest =
  | { readonly type: 'performAction'; readonly itemId: string;
      readonly actionType: ItemActionType; readonly state: GameState }
  | {
      readonly type: 'formSubmitted';
      readonly actionId?: string;
      readonly formId: string;
      readonly values: Readonly<Record<string, string>>;
      readonly state: GameState;
    }
  | {
      /** Supplies the resolved appearance on activation and when it changes. */
      readonly type: 'appearanceChanged';
      readonly appearance: Appearance;
    }
  | { readonly type: 'preferencesChanged'; readonly preferences: ModulePreferences; readonly state: GameState }
  | {
      /** Asks what to show as the player enters the destination room. */
      readonly type: 'enteringRoom';
      readonly roomId: string;
      readonly state: GameState;
    }
  | {
      /** Asks what to offer after the player has entered the room. */
      readonly type: 'roomEntered';
      readonly actionTypes: typeof itemActionLabels;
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
    }
    | {
      /** Asks the active module how a new game begins. */
      readonly type: 'sessionStarted' | 'sessionRestored';
      readonly state: GameState;
    }
  | {
      readonly type: 'actionSelected';
      readonly actionId: string;
      readonly state: GameState;
    };
