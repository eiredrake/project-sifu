import type { ModuleForm } from '../../engine/moduleForm';
import { isInterior } from './map';
import { requireSpace } from './capacity';
import { inMelee } from './meleeFlow';
import type { NeighborhoodWatchState } from './state';

export const storeFoodStock = 4;
const foodPrice = 2;
export const openStoreAction = 'world:buy';
export const buyFoodAction = 'world:buy-food';
export const buyMaterialsAction = 'world:buy-materials';
const materialStock = 12;
const materialPrice = 3;
const sleepingItems = { bedroll: 'Bedroll', 'sleeping-bag': 'Sleeping Bag' } as const;
type SleepingItem = keyof typeof sleepingItems;
export const buySleepingPrefix = 'world:buy-sleeping:';

/** Checks a shop command's sleeping-gear identifier. */
export function isSleepingItem(id: string): id is SleepingItem {
  return Object.hasOwn(sleepingItems, id);
}

export function isHardwareStore(session: NeighborhoodWatchState): boolean {
  const id = session.currentLocationId;
  const place = session.world?.locations[id];
  return place?.type === 'Store' && place.name !== 'Bodega' &&
    (id.charCodeAt(0) + id.charCodeAt(1)) % 3 === 0;
}

/** Returns an operating shop that can currently serve the player. */
export function storeAtPlayer(session: NeighborhoodWatchState) {
  const id = session.currentLocationId;
  const place = session.world?.locations[id];
  const scene = session.scenes?.[id];
  if (!isInterior(id) || place?.type !== 'Store' || place.condition !== 'active' || place.safehouse || place.danger ||
      inMelee(scene) || (scene?.encounter && !scene.melee)) return undefined;
  return place;
}

/** Shows the shop's current stock and prices using the shared choice prompt. */
export function shopPrompt(session: NeighborhoodWatchState): ModuleForm {
  const place = storeAtPlayer(session);
  if (!place) throw new Error('The shop is currently unavailable.');
  const stock = place.foodStock ?? storeFoodStock;
  const materials = isHardwareStore(session) ? place.materialStock ?? materialStock : 0;
  const funds = session.inventory.reduce((sum, stack) => sum + (stack.itemId === 'money' ? stack.quantity : 0), 0);
  return { id: openStoreAction, title: place.name + ' Supplies', presentation: 'prompt', submitLabel: '',
    fields: [
      { kind: 'display', id: 'stock', label: '', value: 'Food in stock: ' + stock + ' · Cash: $' + funds },
      ...(stock > 0 ? [{ kind: 'choice' as const, id: 'food', label: 'Food', description: 'One ration',
        preview: '$' + foodPrice, action: { id: buyFoodAction, label: 'Buy Food ($' + foodPrice + ')',
          disabled: funds < foodPrice } }] : []),
      ...Object.entries(sleepingItems).filter(([id]) => (place.sleepingStock?.[id as SleepingItem] ?? 1) > 0)
        .map(([id, label]) => ({ kind: 'choice' as const, id, label, description: '', preview: '$8',
          action: { id: buySleepingPrefix + id, label: 'Buy ' + label + ' ($8)', disabled: funds < 8 },
        })),
      ...(isHardwareStore(session) ? [{ kind: 'display' as const, id: 'materials-stock', label: '',
        value: 'Building Materials in stock: ' + materials }] : []),
      ...(materials > 0 ? [{ kind: 'choice' as const, id: 'materials', label: 'Building Materials', description: 'One unit',
        preview: '$' + materialPrice, action: { id: buyMaterialsAction,
          label: 'Buy Building Materials ($' + materialPrice + ')', disabled: funds < materialPrice } }] : []),
    ] };
}

/** Buys one unit and saves its payment, inventory, and stock together. */
export function buyStoreItem(session: NeighborhoodWatchState, itemId: 'food' | 'building-materials' | SleepingItem): NeighborhoodWatchState {
  const place = storeAtPlayer(session);
  const food = itemId === 'food';
  const sleeping = isSleepingItem(itemId);
  const stock = sleeping ? place?.sleepingStock?.[itemId] ?? 1 : food ? place?.foodStock ?? storeFoodStock
    : isHardwareStore(session) ? place?.materialStock ?? materialStock : 0;
  const price = sleeping ? 8 : food ? foodPrice : materialPrice;
  const label = sleeping ? sleepingItems[itemId] : food ? 'Food' : 'Building Materials';
  const world = session.world;
  if (!place || !world || stock <= 0) throw new Error(label + ' is currently unavailable.');
  let remaining = price;
  const inventory = session.inventory.flatMap((stack) => {
    if (stack.itemId !== 'money' || !remaining) return [stack];
    const paid = Math.min(stack.quantity, remaining);
    remaining -= paid;
    return paid === stack.quantity ? [] : [{ ...stack, quantity: stack.quantity - paid }];
  });
  if (remaining) throw new Error('You need $' + price + ' to buy ' + label + '.');
  const index = inventory.findIndex((stack) => stack.itemId === itemId);
  if (index < 0) inventory.push({ itemId, quantity: 1 });
  else inventory[index] = { ...inventory[index], quantity: inventory[index].quantity + 1 };
  const bought = { ...session, inventory, world: { ...world, locations: { ...world.locations,
    [session.currentLocationId]: { ...place, ...(sleeping ? { sleepingStock: { ...place.sleepingStock, [itemId]: stock - 1 } }
      : food ? { foodStock: stock - 1 } : { materialStock: stock - 1 }) },
  } } };
  requireSpace(bought);
  return bought;
}
