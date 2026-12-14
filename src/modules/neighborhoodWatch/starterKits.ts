import type { ModuleForm } from '../../engine/moduleForm';
import { carryingCapacity, requireSpace } from './capacity';
import { gearTable, type GearId } from './gear';
import type { NeighborhoodWatchState } from './state';

export const starterKitActionPrefix = 'creation:kit:';
const kits = {
  scavenger: { name: 'Scavenger', items: ['small-bag', 'flashlight', 'batteries'] },
  'street-fighter': { name: 'Street Fighter', items: ['baseball-bat', 'leather-jacket'] },
} as const satisfies Record<string, { name: string; items: readonly GearId[] }>;

export type StarterKitId = keyof typeof kits;

/** Checks for a stable starter-kit ID. */
export function isStarterKitId(id: unknown): id is StarterKitId {
  return typeof id === 'string' && Object.hasOwn(kits, id);
}

/** Adds the selected kit to existing supplies, topping up the two existing starter rations. */
function loadout(session: NeighborhoodWatchState, id: StarterKitId) {
  const rations = (['food', 'water'] as const).filter((itemId) =>
    !session.inventory.some((stack) => stack.itemId === itemId));
  return [...session.inventory, ...[...kits[id].items, 'top', 'pants', 'footwear', ...rations]
    .map((itemId) => ({ itemId, quantity: 1 }))];
}

/** Previews the selected loadout without granting it to the draft. */
export function previewStarterKit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  return { ...session, inventory: loadout(session, session.starterKitId ?? 'scavenger') };
}

/** Offers the free kits with their contents and the resulting inventory load. */
export function starterKitFields(session: NeighborhoodWatchState): ModuleForm['fields'] {
  return (Object.keys(kits) as StarterKitId[]).map((id) => {
    const kit = kits[id];
    const selected = (session.starterKitId ?? 'scavenger') === id;
    const { used, total } = carryingCapacity({ ...session, inventory: loadout(session, id) });
    return { id, label: kit.name, kind: 'choice',
      description: [...kit.items.map((item) => gearTable[item].name),
        'Top, Pants, Footwear, 1 Food, 1 Water'].join(', '),
      preview: used + ' / ' + total + ' slots used · Free',
      action: { id: starterKitActionPrefix + id, label: selected ? 'Selected' : 'Select', disabled: selected },
    };
  });
}

/** Persists a kit choice without granting any items to the draft. */
export function selectStarterKit(session: NeighborhoodWatchState, actionId: string): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const id = actionId.slice(starterKitActionPrefix.length);
  if (!isStarterKitId(id)) throw new Error('That starter kit is unavailable.');
  return { ...session, starterKitId: id };
}

/** Grants the draft's selected gear as part of the finalization transaction. */
export function grantStarterKit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const starterKitId = session.starterKitId ?? 'scavenger';
  const inventory = loadout(session, starterKitId);
  requireSpace({ inventory, capacityGear: session.capacityGear });
  return { ...session, starterKitId, inventory };
}
