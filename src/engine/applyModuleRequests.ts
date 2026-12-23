import { updateAchievement, type AchievementCatalog } from './achievements';
import { isNarration } from './controls/narration/narration';
import type { EngineEvent } from './engineEvents';
import type { GameState } from './gameState';
import { isModuleMap } from './controls/mapgrid/mapModel';
import type { ModuleRequest } from './moduleRequests';

/** A transition in the shared game engine. */
export type EngineResult = { readonly state: GameState; readonly events: readonly EngineEvent[] };

/**
 * Applies text, state, action, and roll requests shared by engine transitions.
 * @param result - The state and events accumulated so far.
 * @param requests - The module's instructions in order.
 * @returns The updated transition.
 */
export function applyModuleRequests(
  result: EngineResult,
  requests: readonly ModuleRequest[],
  catalog?: AchievementCatalog,
  restoring = false,
): EngineResult {
  let { state } = result;
  const events = [...result.events];
  for (const request of requests) {
    switch (request.type) {
      case 'updateAchievement': {
        if (restoring) break;
        const update = updateAchievement(catalog, state.achievements, request);
        if (update.history !== state.achievements) state = { ...state, achievements: update.history };
        if (update.unlocked) events.push({ type: 'achievementUnlocked', achievement: update.unlocked });
        break;
      }
      case 'requestAchievements':
        if (!restoring && catalog) events.push({ type: 'achievementsRequested' });
        break;
      case 'playSound':
      case 'controlSound':
        if (!restoring) events.push({ type: 'audioRequested', request });
        break;
      case 'requestNarration':
        if (!isNarration(request.narration)) throw new TypeError('The module requested invalid narration.');
        events.push({ type: 'narrationRequested', narration: request.narration });
        break;
      case 'showToast':
        events.push({ type: 'toastRequested', toast: request.toast });
        break;
      case 'showText':
        events.push({ ...request, type: 'textOutput' });
        break;
      case 'replaceModuleState':
        state = { ...state, moduleState: request.moduleState };
        break;
      case 'requestMap':
        if (request.map !== null && !isModuleMap(request.map)) {
          throw new TypeError('The module requested an invalid map.');
        }
        events.push({ type: 'mapRequested', map: request.map });
        break;
      case 'requestForm':
        events.push({ type: 'formRequested', form: request.form });
        break;
      case 'offerAction':
        events.push({ ...request, type: 'actionOffered' });
        break;
      case 'cancelRoll':
        if (state.pendingRoll?.actionId === request.actionId) state = { ...state, pendingRoll: null };
        break;
      case 'requestRoll': {
        const { actionId, label, diceExpression, mode, owner } = request;
        if (mode === 'optional') {
          events.push({
            type: 'rollOffered', actionId, label, diceExpression, ...(owner ? { owner } : {}),
            ...(request.allowManual === undefined ? {} : { allowManual: request.allowManual }),
          });
        } else if (mode === 'required') {
          if (state.pendingRoll !== null) {
            throw new Error('Finish the pending roll before starting another.');
          }
          state = { ...state, pendingRoll: { actionId, diceExpression, ...(owner ? { owner } : {}) } };
          events.push({ type: 'rollRequested', diceExpression, label,
            ...(request.continuation ? { continuation: true } : {}) });
        }
        break;
      }
    }
  }
  return { state, events };
}
