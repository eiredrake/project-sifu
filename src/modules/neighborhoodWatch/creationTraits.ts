import type { ModuleForm } from '../../engine/moduleForm';
import type { NeighborhoodWatchState, RatedTrait } from './state';
import { spendPoints } from './customization';

export type CreationTrait = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly points: number;
  readonly unavailable?: string;
  readonly kind: 'boons' | 'banes';
};

export const traitActionPrefix = 'creation:trait:';
const baneAwardCap = 10;

/** Checks authored trait definitions before offering them in character creation. */
export function validateCreationTraits(catalog: readonly CreationTrait[]): void {
  const ids = new Set<string>();
  for (const trait of catalog) {
    if (!/^[a-z0-9-]+$/.test(trait.id) || ids.has(trait.id) || !trait.name.trim() ||
        !trait.description.trim() || !Number.isSafeInteger(trait.points) || trait.points < 1 ||
        (trait.kind !== 'boons' && trait.kind !== 'banes')) {
      throw new TypeError('Invalid or duplicate creation trait: ' + trait.id);
    }
    ids.add(trait.id);
  }
}

/** Reads a string or rated trait's stable ID. */
function traitId(trait: RatedTrait): string {
  return typeof trait === 'string' ? trait : trait.id;
}

/** Matches a selected trait in either of the supported save representations. */
export function hasCreationTrait(session: NeighborhoodWatchState, kind: CreationTrait['kind'],
  id: string): boolean {
  return session.character.fields[kind]?.some((item) => traitId(item) === id) ?? false;
}

/** Builds both lists without applying any trait effects. */
export function traitLists(session: NeighborhoodWatchState, catalog: readonly CreationTrait[]):
  ModuleForm['fields'] {
  return (['boons', 'banes'] as const).map((kind) => ({
    id: kind, label: kind === 'boons' ? 'Boons' : 'Banes', kind: 'trait-list',
    items: catalog.filter((trait) => trait.kind === kind).map((trait) => {
      const selected = hasCreationTrait(session, kind, trait.id);
      return { id: trait.id, label: trait.name, description: trait.description, selected,
        unavailable: trait.unavailable,
        points: (kind === 'boons' ? 'Cost: ' : 'Awards ') + trait.points + (trait.points === 1 ? ' point' : ' points'),
        actionLabel: (kind === 'boons' ? selected ? 'Sell Back' : 'Buy' : selected ? 'Remove Bane' : 'Take Bane') +
          ' (' + ((kind === 'boons') === selected ? '+' : '−') + trait.points +
          (trait.points === 1 ? ' point)' : ' points)'),
        actionId: traitActionPrefix + (selected ? 'remove:' : 'add:') + trait.id };
    }),
  }));
}

/** Applies a current trait toggle and its matching point change in one state update. */
export function changeTrait(session: NeighborhoodWatchState, actionId: string,
  catalog: readonly CreationTrait[]): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const [verb, id, ...rest] = actionId.slice(traitActionPrefix.length).split(':');
  const trait = catalog.find((option) => option.id === id);
  if (!trait || rest.length) throw new RangeError('That character creation choice is unavailable.');
  const fields = session.character.fields;
  const existing = fields[trait.kind] ?? [];
  const selected = existing.some((item) => traitId(item) === id);
  if (verb !== (selected ? 'remove' : 'add')) throw new Error('That trait choice has already changed.');

  if (!selected && trait.unavailable) throw new RangeError(trait.unavailable);

  const isBane = trait.kind === 'banes';
  if (isBane && !selected) {
    const awarded = catalog.filter((option) => option.kind === 'banes' &&
      existing.some((item) => traitId(item) === option.id))
      .reduce((total, option) => total + option.points, 0);
    if (awarded + trait.points > baneAwardCap) throw new RangeError('Banes can award at most 10 points.');
  }
  if (isBane && selected && fields.unspentPoints < trait.points) {
    const shortfall = trait.points - fields.unspentPoints;
    throw new RangeError('Free up ' + shortfall + (shortfall === 1 ? ' point' : ' points') +
      ' before removing ' + trait.name + '.');
  }
  const cost = trait.points * (isBane === selected ? 1 : -1);
  const unspentPoints = spendPoints(fields.unspentPoints, cost);
  const choices = selected ? existing.filter((item) => traitId(item) !== id) : [...existing, id];
  return { ...session, character: { ...session.character, fields: {
    ...fields, [trait.kind]: choices, unspentPoints,
  } } };
}

/** Explains why a draft cannot finalize, or returns no message at exactly zero. */
export function unspentPointsMessage(points: number): string | undefined {
  if (points > 0) return 'You still have ' + points + ' points to spend';
  if (points < 0) return 'You have spent ' + -points + ' points too many';
  return undefined;
}
