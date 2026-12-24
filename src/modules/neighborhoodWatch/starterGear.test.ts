import { validateSnapshot } from '../../ui/gameSaves';
import { afterEach, expect, test, vi } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { neighborhoodWatchModule as module } from './module';
import { withCreationPoints } from './creationTestFixtures';
import type { NeighborhoodWatchState } from './state';

afterEach(() => vi.restoreAllMocks());

/** Reads the saved character and combat state. */
function stateOf(result: EngineResult): NeighborhoodWatchState {
  return result.state.moduleState as NeighborhoodWatchState;
}

/** Selects Street Fighter, reloads the draft, and finalizes it. */
function create(): EngineResult {
  const draft = startSession(module);
  const picked = selectAction(draft.state, 'creation:kit:street-fighter', module);
  expect(stateOf(picked)).toMatchObject({ starterKitId: 'street-fighter',
    character: { fields: { unspentPoints: 50 } },
    inventory: [{ itemId: 'food', quantity: 3 }, { itemId: 'water', quantity: 3 }],
  });
  const resumed = restoreSession(JSON.parse(JSON.stringify(picked)), module);
  expect(resumed.events.find((event) => event.type === 'formRequested')?.form.fields).toContainEqual(
    expect.objectContaining({ id: 'extra-starting-gear',
      counter: { primary: '$60 remaining', secondary: '4/10 slots used' } }),
  );
  return submitForm(withCreationPoints(resumed.state), 'create-character', { name: 'Barry' }, module);
}

test('a kit survives draft reload and grants its contents exactly once', () => {
  const created = create();
  const state = stateOf(created);
  expect(state.inventory.map(({ itemId }) => itemId)).toEqual([
    'food', 'water', 'baseball-bat', 'money',
  ]);
  expect(module.gameViews?.character(created.state)?.inventoryRows).toContainEqual(
    expect.objectContaining({ name: 'Baseball Bat', quantity: 1 }),
  );
  expect(() => submitForm(created.state, 'create-character', { name: 'Barry' }, module)).toThrow();
  expect(stateOf(restoreSession(JSON.parse(JSON.stringify(created)), module)).inventory).toEqual(state.inventory);
});

test('a carried weapon can be equipped for free in combat and persists into the next fight', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const created = create();
  const entered = selectAction(selectAction(created.state, 'AA', module).state, 'begin', module);
  const store = submitRoll(entered.state, [53], module);
  const spawned = selectAction(store.state, 'melee:spawn:AA:0:opponent', module);
  const turn = submitRoll(submitRoll(spawned.state, [8], module).state, [1], module);
  expect(stateOf(turn).scenes?.AA?.melee?.fighters.player.weapon.name).toBe('fists');
  expect(turn.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', label: 'Inventory',
  }));
  const combatPicker = turn.events.find((event) =>
    event.type === 'actionOffered' && event.actionId === 'melee:equip');
  const combatChoice = combatPicker?.type === 'actionOffered' &&
    combatPicker.choices?.find(({ label }) => label === 'Baseball Bat');
  const sheet = module.gameViews?.character(turn.state);
  const sheetChoice = sheet?.inventoryRows?.flatMap(({ commands }) => commands).find(({ label }) => label === 'Equip Baseball Bat');
  if (!combatChoice || !sheetChoice) throw new Error('Missing baseball bat equip choice.');
  expect(combatChoice.actionId).toBe(sheetChoice.id);
  const equipped = selectAction(turn.state, sheetChoice.id, module);
  expect(stateOf(equipped).scenes?.AA?.melee).toMatchObject({
    phase: 'turn', round: 1, acting: 'player',
    fighters: { player: { weapon: { name: 'Baseball Bat' } } },
  });
  expect(equipped.events.filter((event) => event.type === 'actionOffered' &&
    event.actionId === 'melee:attack')).toHaveLength(1);
  expect(equipped.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', label: 'Attack!',
  }));
  const attack = selectAction(equipped.state, 'melee:attack', module);
  expect(stateOf(attack).scenes?.AA?.melee?.fighters.player.weapon.damage).toBe(2);
  expect(() => selectAction(attack.state, 'inventory:weapon:unarmed', module)).toThrow('pending roll');
  expect(stateOf(attack).equippedWeaponId).toBe('baseball-bat');

  const fled = submitRoll(selectAction(equipped.state, 'melee:flee:random', module).state, [9], module);
  const restored = restoreSession(JSON.parse(JSON.stringify(fled)), module);
  const next = submitRoll(restored.state, [53], module);
  const fight = selectAction(next.state, 'melee:spawn:BA:0:opponent', module);
  expect(stateOf(fight)).toMatchObject({ equippedWeaponId: 'baseball-bat',
    scenes: { BA: { melee: { fighters: { player: { weapon: { name: 'Baseball Bat' } } } } } },
  });
});

test('older characters can equip carried weapons and fall back when the last copy is discarded', () => {
  const created = create();
  const legacy = { ...created.state, moduleState: { ...stateOf(created), starterKitId: undefined, starterKitCost: undefined,
    inventory: [{ itemId: 'macaronico', quantity: 1 }],
  } };
  const equipped = selectAction(legacy, 'inventory:weapon:macaronico', module);
  expect(stateOf(equipped).equippedWeaponId).toBe('cheap-katana');
  const view = module.gameViews?.character(equipped.state);
  const action = view?.inventoryRows?.flatMap(({ commands }) => commands).find(({ label }) => label === 'Discard Macaronico ×1');
  if (!action) throw new Error('Missing inventory action.');
  const confirmation = selectAction(equipped.state, action.id, module);
  expect(stateOf(confirmation).equippedWeaponId).toBe('cheap-katana');
  const discarded = submitForm(confirmation.state, action.id, {}, module);
  expect(stateOf(discarded).equippedWeaponId).toBeUndefined();
  expect(module.gameViews?.character(discarded.state)?.inventoryRows?.some(
    (row) => row.status === 'Equipped')).toBe(false);
});

test.each([
  ['scavenger', 0, 5, ['small-bag', 'flashlight', 'batteries'], undefined],
  ['street-fighter', 0, 4, ['baseball-bat'], 'leather-jacket'],
  ['firefighter', 2, 6, ['ax', 'two-way-radio'], 'fire-resistant-jacket'],
  ['gang-member', 1, 5, ['kitchen-knife', 'small-pistol'], 'leather-jacket'],
  ['police-officer', 3, 8, ['small-pistol', 'two-way-radio', 'handcuffs', 'first-aid-kit'], 'civilian-vest'],
  ['emt', 3, 6, ['first-aid-kit', 'medicine', 'antitoxin'], undefined],
] as const)('%s previews and grants the correct gear for %i points', (id, cost, slots, items, worn) => {
  const draft = startSession(module);
  expect(draft.events.find((event) => event.type === 'formRequested')?.form.fields)
    .toContainEqual(expect.objectContaining({ id: 'starter-kit', kind: 'choice-select',
      selected: 'creation:kit:scavenger' }));
  const picked = selectAction(withCreationPoints(draft.state, cost), 'creation:kit:' + id, module);
  const snapshot = JSON.parse(JSON.stringify(picked));
  validateSnapshot(snapshot, module);
  const saved = restoreSession(snapshot, module);
  expect(stateOf(saved)).toMatchObject({ starterKitId: id, starterKitCost: cost,
    character: { fields: { unspentPoints: 0 } } });
  const fields = saved.events.find((event) => event.type === 'formRequested')?.form.fields;
  expect(fields).toContainEqual(expect.objectContaining({ id: 'starter-kit', selected: 'creation:kit:' + id,
    options: expect.arrayContaining([expect.objectContaining({ actionId: 'creation:kit:' + id, preview:
      cost === 0 ? 'Free' : cost + (cost === 1 ? ' point' : ' points') })]),
  }));
  expect(fields).toContainEqual(expect.objectContaining({ id: 'extra-starting-gear',
    counter: { primary: '$60 remaining', secondary: slots + (id === 'police-officer' ? '/15 slots used' : '/10 slots used') } }));
  const finished = submitForm(saved.state, 'create-character', { name: 'Barry' }, module);
  const character = stateOf(restoreSession(JSON.parse(JSON.stringify(finished)), module));
  const ammo = id === 'gang-member' || id === 'police-officer'
    ? [{ itemId: 'pistol-ammunition', quantity: id === 'police-officer' ? 10 : 6 }] : [];
  expect(character.inventory).toEqual([
    { itemId: 'food', quantity: 3 },
    { itemId: 'water', quantity: 3 },
    ...items.map((itemId) => ({ itemId, quantity: 1 })),
    ...ammo, { itemId: 'money', quantity: 60 },
  ]);
  expect(character.capacityGear).toMatchObject({
    top: { itemId: 'top' }, pants: { itemId: 'pants' }, footwear: { itemId: 'footwear' },
  });
  expect(character.capacityGear?.outerLayer?.itemId).toBe(worn);
  if (id === 'firefighter') expect(character.capacityGear?.head?.itemId).toBe('civilian-helmet');
  expect(() => submitForm(finished.state, 'create-character', { name: 'Barry' }, module)).toThrow();
});

test('kit switches debit only the difference and reject an unaffordable switch atomically', () => {
  const draft = startSession(module);
  const budget = withCreationPoints(draft.state, 2);
  const firefighter = selectAction(budget, 'creation:kit:firefighter', module);
  const snapshot = JSON.stringify(firefighter.state);
  const rejected = selectAction(firefighter.state, 'creation:kit:police-officer', module);
  expect(rejected.state).toEqual(firefighter.state);
  expect(rejected.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'error', message: 'Not enough customization points.' } });
  expect(JSON.stringify(firefighter.state)).toBe(snapshot);
  const gang = selectAction(firefighter.state, 'creation:kit:gang-member', module);
  expect(stateOf(gang)).toMatchObject({ starterKitCost: 1, character: { fields: { unspentPoints: 1 } } });
  expect(() => submitForm(gang.state, 'create-character', { name: 'Barry' }, module)).toThrow();
  const free = selectAction(gang.state, 'creation:kit:scavenger', module);
  expect(stateOf(free)).toMatchObject({ starterKitCost: 0, character: { fields: { unspentPoints: 2 } } });
  expect(stateOf(free).inventory).toEqual(stateOf(draft).inventory);
});

test('an overloaded draft cannot select a kit that exceeds its carrying capacity', () => {
  const draft = startSession(module);
  const state = { ...draft.state, moduleState: { ...stateOf(draft),
    inventory: [...stateOf(draft).inventory, { itemId: 'rope', quantity: 2 }, { itemId: 'rifle', quantity: 2 }],
  } };
  const rejected = selectAction(state, 'creation:kit:police-officer', module);
  expect(rejected.state).toEqual(state);
  expect(rejected.events).toContainEqual({ type: 'toastRequested', toast: { kind: 'error', message: 'Free up 3 slots.' } });
  expect(state.moduleState.starterKitId).toBeUndefined();
  expect(state.moduleState.character.fields.unspentPoints).toBe(50);
  });
test('Barry buys a Cheap Katana, keeps it equipped and renamed, and discards only part of Water', () => {
  const draft = startSession(module);
  const bought = selectAction(draft.state, 'creation:extra-gear:add:cheap-katana', module);
  const boughtState = stateOf(bought);
  expect(boughtState.character.fields.unspentPoints).toBe(stateOf(draft).character.fields.unspentPoints);
  expect(boughtState.inventory.some(({ itemId }) => itemId === 'cheap-katana')).toBe(false);
  const refunded = selectAction(bought.state, 'creation:extra-gear:remove:cheap-katana', module);
  expect(stateOf(refunded).extraStartingGear).toEqual([]);
  const listing = (result: EngineResult) => result.events.find((event) => event.type === 'formRequested')
    ?.form.fields.find(({ kind }) => kind === 'inventory-list');
  expect(listing(refunded)).toEqual(listing(draft));
  expect(listing(bought)).toMatchObject({ counter: { primary: '$30 remaining', secondary: '7/10 slots used' },
    rows: expect.arrayContaining([expect.objectContaining({ id: 'cheap-katana', quantity: 1,
      commands: expect.arrayContaining([expect.objectContaining({ kind: 'Sell Back' })]) })]) });
  const examined = selectAction(bought.state, 'creation:extra-gear:examine:cheap-katana', module);
  expect(examined.state).toEqual(bought.state);
  expect(examined.events).toContainEqual(expect.objectContaining({ type: 'formRequested',
    form: expect.objectContaining({ title: 'Cheap Katana', presentation: 'prompt', submitLabel: '' }) }));
  const savedAtDifferentPrice = { ...bought, state: { ...bought.state,
    moduleState: { ...boughtState, extraStartingGearPrices: { 'cheap-katana': 24 } } } };
  const restored = restoreSession(JSON.parse(JSON.stringify(savedAtDifferentPrice)), module);
  expect(listing(restored)).toMatchObject({ counter: { primary: '$36 remaining' } });
  expect(listing(selectAction(restored.state, 'creation:extra-gear:remove:cheap-katana', module)))
    .toEqual(listing(draft));
  const confirmed = restoreSession(JSON.parse(JSON.stringify(bought)), module);
  const barry = submitForm(withCreationPoints(confirmed.state), 'create-character', { name: 'Barry' }, module);
  expect(stateOf(barry).inventory.filter(({ itemId }) => itemId === 'cheap-katana')).toHaveLength(1);

  const rows = (current: EngineResult) => module.gameViews?.character(current.state)?.inventoryRows ?? [];
  const command = (current: EngineResult, name: string, type: string) =>
    rows(current).find((row) => row.name === name)?.commands.find(({ kind }) => kind === type)?.id;
  const equip = command(barry, 'Cheap Katana', 'Equip')!;
  const equipped = selectAction(barry.state, equip, module);
  const rename = command(equipped, 'Cheap Katana', 'Rename')!;
  const named = restoreSession(JSON.parse(JSON.stringify(
    submitForm(equipped.state, rename, { name: 'Macaronico' }, module))), module);
  expect(rows(named)).toContainEqual(expect.objectContaining({ name: 'Macaronico', status: 'Equipped' }));
  expect(rows(named).some(({ status }) => status === 'Worn')).toBe(true);

  const discard = command(named, 'Water', 'Discard')!;
  const confirmation = selectAction(named.state, discard, module);
  expect(stateOf(confirmation)).toEqual(stateOf(named));
  expect(() => submitForm(confirmation.state, discard, { quantity: '4' }, module)).toThrow();
  const reduced = submitForm(confirmation.state, discard, { quantity: '2' }, module);
  expect(rows(reduced)).toContainEqual(expect.objectContaining({ name: 'Water', quantity: 1 }));
  expect(() => submitForm(reduced.state, discard, { quantity: '1' }, module)).toThrow('changed');
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const started = selectAction(selectAction(reduced.state, 'AA', module).state, 'begin', module);
  const found = submitRoll(started.state, [1], module);
  const fight = selectAction(found.state, 'melee:spawn:AA:0:opponent', module);
  expect(stateOf(fight).scenes?.AA?.melee?.fighters.player.weapon.name).toBe('Macaronico');
});

test('extra starting gear rejects purchases over budget without changing the draft', () => {
  const draft = startSession(module);
  const sword = selectAction(draft.state, 'creation:extra-gear:add:cheap-katana', module);
  const vest = selectAction(sword.state, 'creation:extra-gear:add:civilian-vest', module);
  const rejected = selectAction(vest.state, 'creation:extra-gear:add:kitchen-knife', module);
  expect(rejected.state).toEqual(vest.state);
  expect(rejected.events).toContainEqual(expect.objectContaining({
    type: 'toastRequested', toast: expect.objectContaining({ message: 'Not enough starting funds.' }),
  }));
});

test('extra gear cannot exceed the selected kit’s projected carrying capacity', () => {
  const draft = startSession(module);
  const state = { ...draft.state, moduleState: { ...stateOf(draft),
    inventory: [{ itemId: 'rifle', quantity: 1 }],
  } };
  const filled = selectAction(state, 'creation:extra-gear:add:cheap-katana', module);
  const rejected = selectAction(filled.state, 'creation:extra-gear:add:kitchen-knife', module);
  expect(rejected.state).toEqual(filled.state);
  expect(rejected.events).toContainEqual(expect.objectContaining({
    type: 'toastRequested', toast: expect.objectContaining({ message: 'Free up 1 slot.' }),
  }));
});

test('purchased Food and Water stack with the kit rations and survive draft reload', () => {
  const draft = startSession(module);
  const food = selectAction(draft.state, 'creation:extra-gear:add:food', module);
  const bought = selectAction(food.state, 'creation:extra-gear:add:water', module);
  const snapshot = JSON.parse(JSON.stringify(bought));
  validateSnapshot(snapshot, module);
  const resumed = restoreSession(snapshot, module);
  expect(resumed.events.find((event) => event.type === 'formRequested')?.form.fields)
    .toContainEqual(expect.objectContaining({ id: 'extra-starting-gear',
      counter: { primary: '$56 remaining', secondary: '5/10 slots used' } }));
  const refunded = selectAction(resumed.state, 'creation:extra-gear:remove:water', module);
  expect(refunded.events.find((event) => event.type === 'formRequested')?.form.fields)
    .toContainEqual(expect.objectContaining({ id: 'extra-starting-gear',
      counter: { primary: '$58 remaining', secondary: '5/10 slots used' } }));
  const finished = submitForm(withCreationPoints(resumed.state), 'create-character', { name: 'Barry' }, module);
  expect(stateOf(finished).inventory.filter(({ itemId }) => itemId === 'food' || itemId === 'water'))
    .toEqual([{ itemId: 'food', quantity: 4 }, { itemId: 'water', quantity: 4 }]);
});

test('the separate ration caps survive a kit switch and refunded cash becomes the saved wallet', () => {
  let state = startSession(module).state;
  for (const item of ['food', 'water']) {
    for (let quantity = 0; quantity < 2; quantity += 1) {
      state = selectAction(state, 'creation:extra-gear:add:' + item, module).state;
    }
    const rejected = selectAction(state, 'creation:extra-gear:add:' + item, module);
    expect(rejected.state).toEqual(state);
    expect(rejected.events).toContainEqual(expect.objectContaining({
      toast: expect.objectContaining({ message: expect.stringContaining('up to 2 extra') }),
    }));
  }
  state = selectAction(state, 'creation:kit:police-officer', module).state;
  expect(selectAction(state, 'creation:extra-gear:add:water', module).state).toEqual(state);
  state = selectAction(state, 'creation:extra-gear:remove:food', module).state;
  const finalized = submitForm(withCreationPoints(state), 'create-character', { name: 'Barry' }, module);
  const resumed = restoreSession(JSON.parse(JSON.stringify(finalized)), module);
  expect(stateOf(resumed).inventory).toEqual(expect.arrayContaining([
    { itemId: 'food', quantity: 4 }, { itemId: 'water', quantity: 5 }, { itemId: 'money', quantity: 54 },
    { itemId: 'pistol-ammunition', quantity: 10 },
  ]));
  expect(stateOf(resumed).capacityGear?.belt).toMatchObject({ itemId: 'duty-belt' });
});
