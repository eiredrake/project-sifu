import type { GameState } from '../../engine/gameState';
import type { NeighborhoodWatchState } from './state';

/** Prepares older playthrough fixtures with an exact balance and their original location flow. */
export function withCreationPoints(state: GameState, points = 0): GameState {
  const session = state.moduleState as NeighborhoodWatchState;
  return { ...state, moduleState: { ...session, world: undefined, character: { ...session.character, fields: {
    ...session.character.fields, unspentPoints: points,
  } } } };
}

/** Places a regular Scarecrow encounter in a test scene without using a test spawn. */
export function withScarecrowEncounter(state: GameState): GameState {
  const session = state.moduleState as NeighborhoodWatchState;
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  if (!scene) throw new Error('Discover a location before placing its encounter.');
  return { ...state, moduleState: { ...session, scenes: { ...session.scenes,
    [id]: { ...scene, encounter: { id: 'scarecrow', statBlockId: 'scarecrow', kind: 'monster' } },
  } } };
}
