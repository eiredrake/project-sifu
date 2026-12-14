import type { GameState } from '../../engine/gameState';
import type { NeighborhoodWatchState } from './state';

/** Sets the balance in unrelated test fixtures without buying gameplay attributes. */
export function withCreationPoints(state: GameState, points = 0): GameState {
  const session = state.moduleState as NeighborhoodWatchState;
  return { ...state, moduleState: { ...session, character: { ...session.character, fields: {
    ...session.character.fields, unspentPoints: points,
  } } } };
}
