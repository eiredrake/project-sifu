import type { ToastMessage } from './controls/toast/toast';
import type { RollOwner } from './gameState';
import type { ModuleMap } from './controls/mapgrid/mapModel';
import type { ActionableItem } from './actionableItems';
import type { ModuleForm } from './moduleForm';
import type { TextRegion } from './screenRegions';
import type { EnterRoomCommand } from './commands';
import type { ModuleColors } from './moduleAppearance';

/** An instruction the active module asks the engine to carry out. */
export type ModuleRequest =
  | import('./achievements').AchievementUpdate
  | import('./audio/audioRequests').PlaySound
  | import('./audio/audioRequests').ControlSound
  | { readonly type: 'requestAchievements' }
  | { readonly type: 'requestNarration'; readonly narration: import('./controls/narration/narration').Narration }
  | { readonly type: 'showToast'; readonly toast: ToastMessage }
  | { readonly type: 'requestMap'; readonly map: ModuleMap | null }
  | { readonly type: 'requestForm'; readonly form: ModuleForm }
  | { readonly type: 'cancelRoll'; readonly actionId: string }
  | EnterRoomCommand
  | {
      readonly type: 'offerAction';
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
      /** Overrides colors within module-authored content. */
      readonly type: 'setContentColors';
      readonly colors: ModuleColors;
    }
  | {
    /** Sends text to a named area of the UI. */
    readonly type: 'showText';

    /** The area that receives the text. */
    readonly target: TextRegion;

    /** The text supplied by the module. */
    readonly text: string;
    readonly actionableItems?: readonly ActionableItem[];
      readonly logDivider?: boolean;
      readonly emphasis?: 'highlight' | 'warning';

    /** How the UI interprets the text. */
    readonly format: 'plain' | 'markdown';

    /** Whether to add to the area's contents or replace them. */
    readonly display: 'append' | 'replace';
  }
  | {
      /** Offers a button the player can select to start a roll. */
      readonly type: 'requestRoll';
      readonly owner?: RollOwner;
      readonly continuation?: boolean;
      readonly allowManual?: boolean;

      /** The module-defined ID returned with the roll result. */
      readonly actionId: string;

      /** The text displayed on the button. */
      readonly label: string | null;

      /** The dice to roll when the player selects the button. */
      readonly diceExpression: string;

      /** Controls whether the player sees a given roll, who controls */
      readonly mode: 'optional' | 'required' | 'automatic';
    }
  | {
    /** Replaces the active module's session data with its next state. */
    readonly type: 'replaceModuleState';
    readonly moduleState: unknown;
  };
