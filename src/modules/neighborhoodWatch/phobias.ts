import type { Taggable } from '../../engine/tags';
import type { CreationTrait } from './creationTraits';
import type { NeighborhoodWatchState } from './state';

const targets = ['animal', 'predator', 'humanoid', 'animated', 'magical', 'spectral', 'spider'];
const grades = ['Minor', 'Major'] as const;
type Grade = typeof grades[number];

/** Puts the selected target directly in the saved trait ID. */
export const phobiaTraits: readonly CreationTrait[] = grades.flatMap((grade) => targets.map((target) => ({
  id: grade.toLowerCase() + '-phobia-' + target,
  name: grade + ' Phobia (' + target + ')',
  kind: 'banes',
  points: grade === 'Minor' ? 1 : 3,
  description: grade === 'Minor' ? '−2 to attacks against targets tagged ' + target + '.'
    : 'You must flee targets tagged ' + target + ' when an exit is available. Otherwise, take −2 to attacks.',
})));

/** Matches one active phobia to the defender's saved module tags. */
export function phobiaAgainst(session: NeighborhoodWatchState, enemy?: Taggable): Grade | undefined {
  const fields = session.character.fields;
  const ids = new Set([...(fields.banes ?? []).map((bane) => typeof bane === 'string' ? bane : bane.id),
    ...(fields.insanityBanes ?? [])]);
  return [...grades].reverse().find((grade) => enemy?.tags?.some((tag) => {
    const key = tag.replace(/^neighborhood-watch:/, '');
    return ids.has(grade.toLowerCase() + '-phobia-' + key) || ids.has(grade + ' Phobia (' + key + ')') ||
      (grade === 'Minor' && key === 'spectral' && ids.has('Phobia: Shadows'));
  }));
}

/** Names an acquired phobia from the current threat, with a supernatural fallback. */
export function acquiredPhobia(enemy?: Taggable): string {
  const tag = targets.find((target) => enemy?.tags?.some((tag) => tag === 'neighborhood-watch:' + target)) ?? 'magical';
  return 'Minor Phobia (' + tag + ')';
}
