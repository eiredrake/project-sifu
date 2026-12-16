import { changeRating, customizationRatings } from './customization';
import { changeCreationOption, poolField } from './creationOptions';
import { changeTrait, traitActionPrefix, type CreationTrait } from './creationTraits';
import { selectStarterKit, starterKitFields } from './starterKits';
import { createInitialState, type NeighborhoodWatchState } from './state';

export const randomizeCharacterAction = 'creation:randomize';

/** Rebuilds the editable choices from the standard budget while retaining the existing profile. */
export function randomizeCharacter(session: NeighborhoodWatchState,
  catalog: readonly CreationTrait[], random = Math.random): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const fresh = createInitialState(session.character.name ?? '');
  let draft: NeighborhoodWatchState = { ...session, character: { ...session.character, fields: fresh.character.fields },
    starterKitId: undefined, starterKitCost: undefined, ratingFloors: undefined,
    skillRankPayments: undefined };

  const kits = starterKitFields(draft).flatMap((field) =>
    field.kind === 'choice' ? [field.action.id] : []);
  const kitOffset = Math.floor(random() * kits.length);
  for (const action of [...kits.slice(kitOffset), ...kits.slice(0, kitOffset)]) {
    try {
      draft = selectStarterKit(draft, action);
      break;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }

  for (const trait of catalog) {
    if (trait.unavailable || random() >= 0.3) continue;
    try {
      draft = changeTrait(draft, traitActionPrefix + 'add:' + trait.id, catalog);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }

  const remaining = Math.floor(random() * 5);
  while (draft.character.fields.unspentPoints > remaining) {
    const ratings = customizationRatings(draft).map(({ rating }) => rating);
    const pools = (['health', 'power', 'sanity'] as const).flatMap((pool) => {
      const field = poolField(draft.character.fields, pool, pool);
      return field.kind === 'display' && field.rating ? [field.rating] : [];
    });
    const upgrades = [...ratings, ...pools].flatMap((rating) => {
      const next = rating.value + 1;
      return rating.actionPrefix && next <= rating.max && rating.choices?.[next]?.disabled === false
        ? [rating.actionPrefix + ':' + next] : [];
    });
    if (!upgrades.length) break;
    const choice = upgrades[Math.floor(random() * upgrades.length)];
    draft = choice.startsWith('creation:')
      ? changeCreationOption(draft, choice) : changeRating(draft, choice);
  }
  return draft;
}
