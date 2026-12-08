import type { EngineRequest } from './engineRequests';
import type { ModuleRequest } from './moduleRequests';

/** The game content the engine needs to handle room entry */
export type GameModule = {
  /** ROom IDs defined by this module. Each ID must be unique within the module */
  readonly roomIds: readonly string[];
  /** The dice expression to use when the player searches a room. */
  readonly searchDiceExpression: string;

  /** Handles an engine request and returns the instructions to carry out in order. */
  readonly handleRequest?: (request: EngineRequest) => readonly ModuleRequest[];
};
