import type { Mission } from './missions';
import type { Narration } from './controls/narration/narration';
import type { ActionableItem } from './actionableItems';
import type { ModuleFormControls } from './moduleForm';
import type { GameState, RollOwner } from './gameState';
import type { GameViews } from './gameViews';
import type { EngineRequest } from './engineRequests';
import type { ModuleRequest } from './moduleRequests';

/** A saved log entry supplied by a module. */
export type GameLogEntry = {
  readonly text: string;
  readonly location?: string;
  readonly emphasis?: 'highlight' | 'warning';
};

/** The game content the engine needs to handle room entry */
export type GameModule = {
  /** Optional reader content shown when starting a new playthrough. */
  readonly introduction?: Narration;
  readonly registerNames?: import('./naming').RegisterModuleNames;
  readonly achievements?: import('./achievements').AchievementCatalog;
  readonly missions?: (state: GameState) => readonly Mission[];
  /** Identifies actions that can be used without interrupting a pending roll. */
  readonly canActDuringRoll?: (actionId: string, state: GameState) => boolean;
  /** Identifies the actor for older saved rolls without ownership metadata. */
  readonly pendingRollOwner?: (state: GameState) => RollOwner | undefined;
  /** ROom IDs defined by this module. Each ID must be unique within the module */
  readonly gameViews?: GameViews;
  /** Reads recorded playthrough history from the saved state without replaying events. */
  readonly gameLog?: (state: GameState) => readonly GameLogEntry[];
  /** Describes the next unfinished setup step, or null once play can begin. */
  readonly setupStatus?: (state: GameState) => string | null;
  /** Returns the controls for a form page and its current draft values. */
  readonly formControls?: (
    formId: string, values: Readonly<Record<string, string>>, state: GameState,
  ) => ModuleFormControls;
  /** Provides the current terminal outcome and optional recovery action for the host dialog. */
  readonly gameOver?: (state: GameState) => {
    readonly message: string;
    readonly recoveryAction: string;
    readonly unavailable?: string;
  } | undefined;
  /** Supplies a persistent, module-authored prompt around the current action controls. */
  readonly scenePrompt?: (state: GameState) => {
    readonly title: string;
    readonly detail?: string;
    readonly actionableItem?: ActionableItem;
    readonly backgroundRoll?: boolean;
    /** Keeps the narration visible during manual entry and ahead of the previous roll result. */
    readonly narratesRoll?: boolean;
    readonly placement?: 'encounter';
    readonly unavailableActions?: readonly string[];
    readonly facts?: readonly string[];
    readonly actionRows?: readonly (readonly string[])[];
  } | undefined;
  readonly roomIds: readonly string[];
  /** Handles an engine request and returns the instructions to carry out in order. */
  readonly handleRequest?: (request: EngineRequest) => readonly ModuleRequest[];
};
