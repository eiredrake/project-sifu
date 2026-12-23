import { applyModuleRequests, type EngineResult } from './applyModuleRequests';
import { isRuntimeEvent } from './engineEvents';
import { enterRoom } from './enterRoom';
import type { EngineRequest } from './engineRequests';
import type { GameModule } from './gameModule';
import type { GameState } from './gameState';
import { isItemActionType, type ItemActionType } from './actionableItems';

type SessionRequest = Extract<EngineRequest, { type: 'sessionStarted' | 'sessionRestored' |
  'actionSelected' | 'formSubmitted' | 'performAction' | 'rollCompleted' }>;

/** Routes one selected item action to the active module. */
export function performAction(
  state: GameState, itemId: string, actionType: ItemActionType, gameModule: GameModule,
): EngineResult {
  if (typeof itemId !== 'string' || !itemId.trim() || !isItemActionType(actionType)) {
    throw new TypeError('Expected a nonblank item ID and a supported action type.');
  }
  return runSessionRequest(gameModule, { type: 'performAction', itemId, actionType, state });
}

/**
 * Handles startup and action instructions, including room transitions in request order.
 * @param gameModule - The active module.
 * @param request - The lifecycle request and current state.
 * @returns The resulting session and events.
 */
export function runSessionRequest(gameModule: GameModule, request: SessionRequest): EngineResult {
  let result: EngineResult = { state: request.state, events: [] };
  const restoring = request.type === 'sessionRestored';
  const instructions = gameModule.handleRequest?.(request) ?? [];
  for (const instruction of instructions) {
    if (instruction.type === 'enterRoom') {
      const entry = enterRoom(result.state, instruction, gameModule, restoring);
      result = { state: entry.state, events: [...result.events, ...entry.events] };
    } else {
      result = applyModuleRequests(result, [instruction], gameModule.achievements, restoring);
    }
  }
  return result;
}

/**
 * Asks a newly opened module to initialize the session.
 * @param gameModule - The module being opened.
 * @returns Initial state and module-selected startup events.
 */
export function startSession(gameModule: GameModule): EngineResult {
  return runSessionRequest(gameModule, {
    type: 'sessionStarted',
    state: { currentRoomId: null, pendingRoll: null },
  });
}

/**
 * Lets a module refresh controls for a persisted session, including older saves.
 * @param snapshot - The saved state and presentation.
 * @param gameModule - The module being resumed.
 * @returns The existing snapshot or the refreshed module response.
 */
export function restoreSession(snapshot: EngineResult, gameModule: GameModule): EngineResult {
  if (snapshot.events.some(isRuntimeEvent)) snapshot = { ...snapshot, events: snapshot.events.filter((event) => !isRuntimeEvent(event)) };
  const result = runSessionRequest(gameModule, { type: 'sessionRestored', state: snapshot.state });
  if (result.events.length === 0 && result.state === snapshot.state) return snapshot;
  if (result.events.length === 0) return { ...snapshot, state: result.state };
  return { ...result, events: result.events.map((event) => {
    if (event.type !== 'formRequested') return event;
    const saved = [...snapshot.events].reverse().find((previous) =>
      previous.type === 'formRequested' && previous.form.id === event.form.id);
    if (saved?.type !== 'formRequested') return event;
    const draft = new Map(saved.form.fields.flatMap((field) =>
      field.kind === 'text' ? [[field.id, field.value] as const] : []));
    return { ...event, form: { ...event.form, fields: event.form.fields.map((field) =>
      field.kind === 'text' ? { ...field, value: draft.get(field.id) ?? field.value } : field) } };
  }) };
}

/**
 * Sends an offered action back to the module.
 * @param state - The current session state.
 * @param actionId - The ID of the selected action.
 * @param gameModule - The module handling the action.
 * @returns The resulting state and events.
 */
export function selectAction(state: GameState, actionId: string, gameModule: GameModule): EngineResult {
  if (typeof actionId !== 'string' || !actionId.trim()) {
    throw new TypeError('actionId must be a non-blank string.');
  }
  if (state.pendingRoll !== null && !gameModule.canActDuringRoll?.(actionId, state)) {
    throw new Error('Finish the pending roll before selecting another action.');
  }
  return runSessionRequest(gameModule, { type: 'actionSelected', actionId, state });
}

/**
 * Returns string inputs to the active module for validation and processing.
 * @param state - The current session state.
 * @param formId - The ID of the submitted module form.
 * @param values - Submitted text keyed by field ID.
 * @param gameModule - The module that owns the form.
 * @param actionId - The selected page control, if the module supplies explicit controls.
 * @returns The next state and events.
 */
export function submitForm(
  state: GameState,
  formId: string,
  values: Readonly<Record<string, string>>,
  gameModule: GameModule,
  actionId?: string,
): EngineResult {
  if (typeof formId !== 'string' || !formId.trim()) {
    throw new TypeError('formId must be a non-blank string.');
  }
  if (typeof values !== 'object' || values === null || Array.isArray(values) ||
      Object.values(values).some((value) => typeof value !== 'string')) {
    throw new TypeError('values must be field IDs mapped to strings.');
  }
  if (actionId !== undefined && (typeof actionId !== 'string' || !actionId.trim())) {
    throw new TypeError('actionId must be a non-blank string.');
  }
  if (actionId !== undefined && gameModule.formControls) {
    const { back, next, primary } = gameModule.formControls(formId, values, state);
    const action = [back, next, primary].find((control) => control?.id === actionId);
    if (!action || action.disabled) {
      throw new Error('This form action is unavailable.');
    }
  }
  return runSessionRequest(gameModule, {
    type: 'formSubmitted', state, formId, values, ...(actionId === undefined ? {} : { actionId }),
  });
}
