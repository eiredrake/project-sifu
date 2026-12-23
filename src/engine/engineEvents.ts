import type { ToastMessage } from './controls/toast/toast';
import type { RollOwner } from './gameState';
import type { ModuleMap } from './controls/mapgrid/mapModel';
import type { ModuleForm } from './moduleForm';
import type { TextRegion } from './screenRegions';
import type { ActionableItem } from './actionableItems';

/** An outcome or request produced by the game engine. */
/** A one-use UI effect, excluded from saved presentation. */
export type RuntimeEvent =
  | { readonly type: 'achievementUnlocked'; readonly achievement: import('./achievements').Achievement }
  | { readonly type: 'achievementsRequested' }
  | { readonly type: 'audioRequested'; readonly request: import('./audio/audioRequests').PlaySound | import('./audio/audioRequests').ControlSound };

export type EngineEvent = RuntimeEvent
  | { readonly type: 'narrationRequested'; readonly narration: import('./controls/narration/narration').Narration }
  | { readonly type: 'toastRequested'; readonly toast: ToastMessage }
  | { readonly type: 'mapRequested'; readonly map: ModuleMap | null }
  | { readonly type: 'formRequested'; readonly form: ModuleForm }
  | {
      readonly type: 'actionOffered';
      readonly startsRoll?: boolean;
      readonly opens?: 'inventory';
      readonly items?: readonly string[];
      readonly choices?: readonly { readonly actionId: string; readonly label: string }[];
      readonly icon?: 'lock' | 'barrier';
      readonly dashboardIcon?: string;
      readonly actionImage?: string;
      readonly directionUnavailable?: boolean;
      readonly direction?: import('./controls/directionGrid/directionGrid').GridDirection;
      readonly placement?: 'encounter';
      readonly actionSymbol?: 'combat' | 'flee' | 'loot';
      readonly description?: string;
      readonly actionId: string;
      readonly label: string;
    }
  | {
      /** Confirms that the player entered a room. */
      readonly type: 'roomEntered';

      /** The ID of the room the player entered. */
      readonly roomId: string;
    }
  | {
      /** Asks the player to roll a die. */
      readonly type: 'rollRequested';
      readonly continuation?: boolean;
      readonly label: string | null;

      /** The dice expression the module asks the player to roll, such as '1d6'. */
      readonly diceExpression: string;
    }
    | {
      /** Delivers module-authored text to the UI. */
      readonly type: 'textOutput';
      readonly target: TextRegion;
      readonly text: string;
      readonly actionableItems?: readonly ActionableItem[];
      readonly logDivider?: boolean;
      readonly emphasis?: 'highlight' | 'warning';
      readonly format: 'plain' | 'markdown';
      readonly display: 'append' | 'replace';
    }
    | {
      /** Tells the UI it can offer the player an optional roll. */
      readonly type: 'rollOffered';
      readonly owner?: RollOwner;
      readonly allowManual?: boolean;
      readonly actionId: string;
      readonly label: string | null;
      readonly diceExpression: string;
    }    
    ;

export function isRuntimeEvent(event: EngineEvent): event is RuntimeEvent {
  return event.type === 'achievementUnlocked' || event.type === 'achievementsRequested' || event.type === 'audioRequested';
}
