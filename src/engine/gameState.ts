export type RollOwner = 'player' | 'adversary';

/** The current state of the play session */
export type GameState<ModuleState = unknown> = {
  /** The current room's module-defined ID, or NULL before the player enters the room */
  readonly currentRoomId: string | null;
  /** The roll awaiting a result, or null when no roll is pending. */
  readonly pendingRoll: {readonly actionId: string; readonly diceExpression: string; readonly owner?: RollOwner } | null;
  /** Session data owned by the active module. */
  readonly moduleState?: ModuleState;
  readonly achievements?: import('./achievements').AchievementHistory;
};