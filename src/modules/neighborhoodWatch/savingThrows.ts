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

/** Totals a valid exploding d10 sequence, or awaits another die after a natural 10. */
export function explodingTotal(dice: readonly number[], bonus: number): number | null {
  if (!dice.length || dice.some((face, index) => !Number.isInteger(face) || face < 1 ||
      face > 10 || (index < dice.length - 1 && face !== 10))) {
    throw new RangeError('Roll one d10, with another die after each natural 10.');
  }
  return dice.at(-1) === 10 ? null : dice.reduce((sum, face) => sum + face, bonus);
}

/** Evaluates one check. A trailing natural 10 means another die is required. */
export function resolveCheck(dice: readonly number[], ratings: Ratings, check: Check, traitBonus = 0):
  { readonly dice: readonly number[]; readonly total: number; readonly success: boolean } | null {
  const modifier = check.modifier ?? 0;
  if (!Number.isInteger(modifier) || modifier < -2 || modifier > 2 || !Number.isSafeInteger(check.tn)) {
    throw new RangeError('A check needs an integer TN and an integer modifier from -2 to +2.');
  }
  const { ability } = check;
  const skill = ability.kind === 'skill' ? ratings.skills?.find((trait) =>
    typeof trait !== 'string' && trait.id === ability.id) : undefined;
  const rating = ability.kind === 'save' ? ratings[ability.id] ?? defaultSaveRatings[ability.id]
    : typeof skill === 'object' ? skill.rating : 0;
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) throw new RangeError('Invalid check rating.');
  if (!Number.isSafeInteger(traitBonus)) throw new RangeError('Invalid check trait bonus.');
  const total = explodingTotal(dice, rating + modifier + traitBonus);
  if (total === null) return null;
  return { dice: [...dice], total, success: total >= 15 || (total >= 1 && total >= check.tn) };
}
