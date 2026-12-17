import type { RatingModel } from '../../engine/controls/rating/ratingModel';
import { brawlingSkill, canonicalSkillId } from './skillIds';
import { characterFields, type NeighborhoodWatchState } from './state';

const stats = [
  ['strength', 'Strength'], ['dexterity', 'Dexterity'], ['reaction', 'Reaction'],
  ['avoid', 'Avoid'], ['toughness', 'Toughness'], ['sanitySave', 'Sanity Save'],
] as const;

const skills = new Map([
  ['notice', 'Notice'], ['lockpick', 'Lockpick'], ['dodge', 'Dodge'], ['blades', 'Blades'],
  [brawlingSkill, 'Brawling'], ['clubs', 'Blunt'], ['stealth', 'Stealth'], ['projectiles', 'Projectiles'],
  ['drive', 'Drive'], ['mechanical', 'Mechanical'], ['electronics', 'Electronics'],
]);

export const ratingActionPrefix = 'customize:';

/** Returns each displayed rating, retaining uncatalogued skills from existing saves. */
function ratings(session: NeighborhoodWatchState) {
  const fields = characterFields(session.character.fields);
  const skillEntries = new Map([...skills].map(([id, label]) => [id, { label, value: 0 }]));
  for (const skill of fields.skills) {
    const id = typeof skill === 'string' ? skill : skill.id;
    skillEntries.set(id, { label: skills.get(id) ?? id,
      value: typeof skill === 'string' ? 0 : skill.rating });
  }
  return [
    ...stats.map(([id, label]) => ({ id, label, value: fields[id], field: id, skill: false as const })),
    ...[...skillEntries].map(([id, entry]) => ({
      ...entry, id: 'skill:' + id, skill: true as const, field: id,
    })),
  ];
}

/** Returns a signed price for crossing every level between two ratings. */
function statPrice(from: number, to: number): number {
  const total = (level: number) => level * (level + 3) / 2;
  return total(to) - total(from);
}

/** Describes a signed customization cost and the resulting shared balance. */
export function pointPreview(points: number, cost: number): string {
  const label = cost > 0 ? 'Cost: ' + cost + ' points.' : 'Refund: ' + -cost + ' points.';
  return label + (points < cost ? ' Not enough customization points.'
    : ' Points remaining after applying: ' + (points - cost) + '.');
}

/** Signals a customization purchase that exceeds the available balance. */
export class InsufficientCustomizationPoints extends RangeError {}

/** Applies a signed charge only when the resulting balance is valid. */
export function spendPoints(points: number, cost: number): number {
  if (points < cost) throw new InsufficientCustomizationPoints('Not enough customization points.');
  return points - cost;
}

/** Applies a rating charge and identifies the proposed change when it is unaffordable. */
export function spendRatingPoints(points: number, cost: number, label: string, from: number,
  to: number): number {
  if (points < cost) {
    throw new InsufficientCustomizationPoints('Not enough customization points. ' +
      label + ' ' + from + ' → ' + to + ' costs ' + cost + (cost === 1 ? ' point.' : ' points.'));
  }
  return spendPoints(points, cost);
}

/** Legacy drafts may contain free ratings above the current starting baseline. */
function minimum(session: NeighborhoodWatchState, id: string, value: number): number {
  const floor = session.ratingFloors?.[id];
  return typeof floor === 'number' && Number.isInteger(floor) && floor >= 0 && floor <= value
    ? floor : value;
}

/** Quotes the crossed ranks and records what they cost for future draft refunds. */
function skillPrice(session: NeighborhoodWatchState, id: string, from: number, to: number) {
  const floor = minimum(session, id, from);
  const saved = session.skillRankPayments?.[id];
  const previous = Array.from({ length: from }, (_, index) =>
    index < floor ? 0 : saved?.[index] ?? index + 2);
  if (to < from) {
    const cost = -previous.slice(to).reduce((total, amount) => total + amount, 0);
    return { cost, payments: previous.slice(0, to) };
  }
  const purchased = Array.from({ length: to - from }, (_, index) => from + index + 1);
  return { cost: purchased.reduce((total, amount) => total + amount, 0),
    payments: [...previous, ...purchased] };
}

/** Builds module-owned prices and available edits for the shared Rating renderer. */
export function customizationRatings(session: NeighborhoodWatchState) {
  const fields = characterFields(session.character.fields);
  const advancing = session.isCharacterCreated;
  const remainingXp = fields.xp - fields.xpSpent;
  return ratings(session).map(({ id, label, value, skill, field }) => {
    const floor = minimum(session, id, value);
    const model: RatingModel = {
      label, value, min: 1, max: 5, keyStyle: 'typewriter',
      ...(skill || value === 0 ? { unranked: 0 } : {}),
      ...(!advancing || remainingXp > 0 ? { actionPrefix: ratingActionPrefix + id,
        appearance: 'pips', commit: 'immediate', arrows: 'step',
        stepFloor: advancing ? value : Math.max(skill ? 0 : 1, floor) } : {}),
      ...(!advancing ? { choices: Object.fromEntries(Array.from({ length: 6 }, (_, target) => {
        const cost = skill ? skillPrice(session, id, value, target).cost : statPrice(value, target);
        const disabled = target === value || target < floor ||
          (session.isCharacterCreated && target < value) ||
          cost > session.character.fields.unspentPoints;
        const points = session.character.fields.unspentPoints;
        const description = cost === 0 ? 'Current rating.'
          : disabled && points >= cost ? 'This rating cannot be lowered to that level.'
          : pointPreview(points, cost);
        return [target, { disabled, description }];
      })) } : {}),
    };
    return { id: field === 'sanitySave' ? 'sanity-save' : id, skill, label, value, rating: model };
  });
}

/** Validates an action against the latest state and commits its rating and points together. */
export function changeRating(session: NeighborhoodWatchState, actionId: string): NeighborhoodWatchState {
  const split = actionId.lastIndexOf(':');
  const selected = actionId.slice(ratingActionPrefix.length, split);
  const id = selected.startsWith('skill:') ? 'skill:' + canonicalSkillId(selected.slice(6)) : selected;
  const targetText = actionId.slice(split + 1);
  const entries = ratings(session);
  const entry = entries.find((rating) => rating.id === id);
  if (!entry || !/^[0-5]$/.test(targetText)) throw new RangeError('Invalid customization rating.');
  const target = Number(targetText);
  if (target === entry.value) return session;
  if (target < minimum(session, id, entry.value) ||
      (session.isCharacterCreated && target < entry.value)) {
    throw new RangeError('This rating cannot be lowered to that level.');
  }
  const fields = characterFields(session.character.fields);
  const quote = entry.skill ? skillPrice(session, id, entry.value, target) : undefined;
  const cost = quote?.cost ?? statPrice(entry.value, target);
  const advancing = session.isCharacterCreated;
  if (advancing && cost > fields.xp - fields.xpSpent) {
    throw new InsufficientCustomizationPoints('Not enough XP. ' + entry.label + ' ' +
      entry.value + ' → ' + target + ' costs ' + cost + ' XP.');
  }
  const balance = advancing ? { xpSpent: fields.xpSpent + cost } : {
    unspentPoints: spendRatingPoints(fields.unspentPoints, cost, entry.label, entry.value, target),
  };
  const previousSkill = fields.skills.find((skill) =>
    typeof skill !== 'string' && skill.id === entry.field);
  const updated = entry.skill ? {
    skills: [...fields.skills.filter((skill) =>
      (typeof skill === 'string' ? skill : skill.id) !== entry.field),
    ...(target ? [{ id: entry.field, rating: target,
      ...(typeof previousSkill === 'object' ? { tags: previousSkill.tags } : {}) }] : [])],
  } : { [entry.field]: target };
  return {
    ...session,
    ...(quote && !session.isCharacterCreated ? {
      skillRankPayments: { ...session.skillRankPayments, [id]: quote.payments },
    } : {}),
    ...(!session.isCharacterCreated && !session.ratingFloors ? {
      ratingFloors: Object.fromEntries(entries.map((rating) => [rating.id, rating.value])),
    } : {}),
    character: { ...session.character, fields: { ...fields, ...updated, ...balance } },
  };
}
