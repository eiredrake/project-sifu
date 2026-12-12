import type { Taggable } from '../../engine/tags';

export const saveLabels = { avoid: 'Avoid', toughness: 'Toughness', sanitySave: 'Sanity Save' } as const;
export type SaveRating = keyof typeof saveLabels;
export type SaveRatings = Readonly<Record<SaveRating, number>>;
export const defaultSaveRatings: SaveRatings = { avoid: 2, toughness: 2, sanitySave: 2 };

export type RatedTrait = string | (Taggable & { readonly id: string; readonly rating: number });
export type Check = {
  readonly ability: { readonly kind: 'skill'; readonly id: string } |
    { readonly kind: 'save'; readonly id: SaveRating };
  readonly tn: number;
  readonly modifier?: number;
};
type Ratings = Partial<SaveRatings> & { readonly skills?: readonly RatedTrait[] };

/** Evaluates one check. A trailing natural 10 means another die is required. */
export function resolveCheck(dice: readonly number[], ratings: Ratings, check: Check):
  { readonly dice: readonly number[]; readonly total: number; readonly success: boolean } | null {
  const modifier = check.modifier ?? 0;
  if (!Number.isInteger(modifier) || modifier < -2 || modifier > 2 || !Number.isSafeInteger(check.tn)) {
    throw new RangeError('A check needs an integer TN and an integer modifier from -2 to +2.');
  }
  if (!dice.length || dice.some((face, index) => !Number.isInteger(face) || face < 1 ||
      face > 10 || (index < dice.length - 1 && face !== 10))) {
    throw new RangeError('Roll one d10, with another die after each natural 10.');
  }
  const { ability } = check;
  const skill = ability.kind === 'skill' ? ratings.skills?.find((trait) =>
    typeof trait !== 'string' && trait.id === ability.id) : undefined;
  const rating = ability.kind === 'save' ? ratings[ability.id] ?? defaultSaveRatings[ability.id]
    : typeof skill === 'object' ? skill.rating : 0;
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) throw new RangeError('Invalid check rating.');
  if (dice.at(-1) === 10) return null;
  const total = dice.reduce((sum, face) => sum + face, rating + modifier);
  return { dice: [...dice], total, success: total >= 15 || (total >= 1 && total >= check.tn) };
}
