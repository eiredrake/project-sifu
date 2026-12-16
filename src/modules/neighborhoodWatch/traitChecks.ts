import { hasCreationTrait } from './creationTraits';
import type { Check } from './savingThrows';
import type { NeighborhoodWatchState } from './state';

/** Returns the bonus only for traits that match the current check and trigger. */
export function traitCheckBonus(session: NeighborhoodWatchState, check: Check,
  context?: 'dirty-water' | 'supernatural'): number {
  const { ability } = check;
  if (ability.kind === 'save' && ability.id === 'avoid') {
    return hasCreationTrait(session, 'boons', 'master-martial-artist') ? 2 : 0;
  }
  if (ability.kind === 'skill' && ['notice', 'investigation'].includes(ability.id)) {
    return 2 * (Number(hasCreationTrait(session, 'boons', 'eagle-eyes')) -
      Number(hasCreationTrait(session, 'banes', 'poor-eyesight')));
  }
  if (ability.id === 'toughness' && ability.kind === 'save' && context === 'dirty-water') {
    return 2 * (Number(hasCreationTrait(session, 'boons', 'iron-stomach')) -
      Number(hasCreationTrait(session, 'banes', 'weak-stomach')));
  }
  return context === 'supernatural' && ability.kind === 'save' && ability.id === 'sanitySave' &&
    session.seenWorseDay !== (session.time?.day ?? 1) &&
    hasCreationTrait(session, 'boons', 'seen-worse') ? 2 : 0;
}
