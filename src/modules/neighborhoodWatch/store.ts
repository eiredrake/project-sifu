import type { ActionableItem } from '../../engine/actionableItems';
import type { ModuleForm } from '../../engine/moduleForm';
import { requireSpace } from './capacity';
import { inMelee } from './meleeFlow';
import type { NeighborhoodWatchState } from './state';

export const storeFoodStock = 4;
const foodPrice = 2;
export const openStoreAction = 'world:buy';
export const buyFoodAction = 'world:buy-food';

/** Returns an operating shop that can currently serve the player. */
function storeAtPlayer(session: NeighborhoodWatchState) {
  const id = session.currentLocationId;
  const place = session.world?.locations[id];
  const scene = session.scenes?.[id];
  if (place?.type !== 'Store' || place.condition !== 'active' || place.safehouse || place.danger ||
      inMelee(scene) || (scene?.encounter && !scene.melee)) return undefined;
  return place;
}

/** Identifies the shopkeeper as the same merchant offered by the Dashboard. */
export function shopkeeper(session: NeighborhoodWatchState): ActionableItem | undefined {
  if (!storeAtPlayer(session)) return undefined;
  return { id: 'shopkeeper:' + session.currentLocationId, phrase: 'shopkeeper', actions: ['buy-supplies'] };
}

/** Shows the shop's current stock and prices using the shared choice prompt. */
export function shopPrompt(session: NeighborhoodWatchState): ModuleForm {
  const place = storeAtPlayer(session);
  if (!place) throw new Error('The shop is currently unavailable.');
  const stock = place.foodStock ?? storeFoodStock;
  const funds = session.inventory.reduce((sum, stack) => sum + (stack.itemId === 'money' ? stack.quantity : 0), 0);
  return { id: openStoreAction, title: place.name + ' Supplies', presentation: 'prompt', submitLabel: '',
    fields: [
      { kind: 'display', id: 'stock', label: '', value: 'Food in stock: ' + stock + ' · Cash: $' + funds },
      ...(stock > 0 ? [{ kind: 'choice' as const, id: 'food', label: 'Food', description: 'One ration',
        preview: '$' + foodPrice, action: { id: buyFoodAction, label: 'Buy Food ($' + foodPrice + ')',
          disabled: funds < foodPrice } }] : []),
    ] };
}

/** Buys one ration and saves its payment, inventory, and stock together. */
export function buyFood(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const place = storeAtPlayer(session);
  const stock = place?.foodStock ?? storeFoodStock;
  const world = session.world;
  if (!place || !world || stock <= 0) throw new Error('Food is currently unavailable.');
  let remaining = foodPrice;
  const inventory = session.inventory.flatMap((stack) => {
    if (stack.itemId !== 'money' || !remaining) return [stack];
    const paid = Math.min(stack.quantity, remaining);
    remaining -= paid;
    return paid === stack.quantity ? [] : [{ ...stack, quantity: stack.quantity - paid }];
  });
  if (remaining) throw new Error('You need $' + foodPrice + ' to buy Food.');
  const firstFood = inventory.findIndex(({ itemId }) => itemId === 'food');
  if (firstFood < 0) inventory.push({ itemId: 'food', quantity: 1 });
  else inventory[firstFood] = { ...inventory[firstFood], quantity: inventory[firstFood].quantity + 1 };
  const bought = { ...session, inventory, world: { ...world, locations: { ...world.locations,
    [session.currentLocationId]: { ...place, foodStock: stock - 1 },
  } } };
  requireSpace(bought);
  return bought;
}
