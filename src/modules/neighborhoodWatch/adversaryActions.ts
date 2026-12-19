import type { ActionableItem, ItemActionType } from '../../engine/actionableItems';
import { sceneAdversary } from './melee';
import { meleeControls, openingAnnouncement } from './meleeFlow';
import { interactionPrompt, isProtectedChild } from './encounterInteractions';
import type { NeighborhoodWatchScene, NeighborhoodWatchState } from './state';

/** Supplies one action list for both ways to interact with the encounter. */
export function adversaryInteraction(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  pending: boolean) {
  const encounter = scene.encounter;
  if (!encounter || pending || session.gameOver || scene.hiddenFromEncounter ||
      isProtectedChild(scene) || interactionPrompt(scene)) return undefined;
  const adversary = sceneAdversary(encounter);
  if (!adversary) return undefined;
  const actions: ItemActionType[] = ['examine'];
  if (meleeControls(session, scene).some((request) =>
    request.type === 'offerAction' && request.actionId === 'melee:start')) {
    actions.push('attack', 'flee');
    if (openingAnnouncement(scene)) actions.push('stealth');
  }
  const looter = encounter.id === 'looters';
  const item: ActionableItem = {
    id: 'adversary:' + scene.locationId + ':' + encounter.id + ':' + (scene.spawnSequence ?? 0),
    phrase: looter ? 'looter' : adversary.name, actions,
  };
  return { before: looter ? 'A ' : 'You see ', after: looter ? ' is here.' : '.', item };
}
