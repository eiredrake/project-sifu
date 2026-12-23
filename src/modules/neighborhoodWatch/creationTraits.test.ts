import { expect, test } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { createNeighborhoodWatchModule } from './module';
import type { NeighborhoodWatchState } from './state';
import type { CreationTrait } from './creationTraits';
import { withCreationPoints } from './creationTestFixtures';

const catalog = [
  { id: 'test-boon', name: 'Test Boon', description: 'Boon description', kind: 'boons', points: 4 },
  { id: 'test-bane-six', name: 'Six', description: 'Six description', kind: 'banes', points: 6 },
  { id: 'test-bane-four', name: 'Four', description: 'Four description', kind: 'banes', points: 4 },
  { id: 'test-bane-one', name: 'One', description: 'One description', kind: 'banes', points: 1 },
] as const satisfies readonly CreationTrait[];

test('fixture traits charge and refund fixed values, reject duplicates, and cap awards at ten', () => {
  const module = createNeighborhoodWatchModule(catalog);
  const initial = startSession(module);
  const bought = selectAction(initial.state, 'creation:trait:add:test-boon', module);
  expect(bought.state.moduleState).toMatchObject({
    character: { fields: { boons: ['test-boon'], unspentPoints: 46 } },
  });
  expect(() => selectAction(bought.state, 'creation:trait:add:test-boon', module)).toThrow('already changed');
  const traitLabels = (result: typeof initial) => result.events.flatMap((event) =>
    event.type === 'formRequested' ? event.form.fields.flatMap((field) =>
      field.kind === 'trait-list' ? field.items.map(({ actionLabel }) => actionLabel) : []) : []);
  expect(traitLabels(initial)).toContain('Buy (−4 points)');
  expect(traitLabels(bought)).toContain('Sell Back (+4 points)');
  expect(traitLabels(initial)).toContain('Take Bane (+6 points)');
  const refunded = selectAction(bought.state, 'creation:trait:remove:test-boon', module);
  const capped = ['test-bane-six', 'test-bane-four'].reduce((result, id) =>
    selectAction(result.state, 'creation:trait:add:' + id, module), refunded);
  expect(capped.state.moduleState).toMatchObject({
    character: { fields: { boons: [], banes: ['test-bane-six', 'test-bane-four'], unspentPoints: 60 } },
  });
  expect(traitLabels(capped)).toContain('Remove Bane (−6 points)');
  const rejected = selectAction(capped.state, 'creation:trait:add:test-bane-one', module);
  expect(rejected.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'error', message: 'Banes can award at most 10 points.' } });
  const withShortfall = withCreationPoints(capped.state, 2);
  const shortfall = selectAction(withShortfall, 'creation:trait:remove:test-bane-six', module);
  expect(shortfall.state).toEqual(withShortfall);
  expect(shortfall.events).toContainEqual(expect.objectContaining({ type: 'toastRequested',
    toast: expect.objectContaining({ message: expect.stringContaining('Free up 4 points') }) }));
  expect(withShortfall.moduleState).toMatchObject({
    character: { fields: { banes: ['test-bane-six', 'test-bane-four'], unspentPoints: 2 } },
  });
  const resumed = restoreSession(JSON.parse(JSON.stringify(capped)), module);
  const removed = selectAction(resumed.state, 'creation:trait:remove:test-bane-six', module);
  expect(removed.state.moduleState).toMatchObject({
    character: { fields: { banes: ['test-bane-four'], unspentPoints: 54 } },
  });
});

test('an empty fixture catalog stays empty and only a zero balance can finalize', () => {
  const module = createNeighborhoodWatchModule();
  const initial = startSession(module);
  const form = initial.events.find((event) => event.type === 'formRequested')?.form;
  expect(form?.fields).toEqual(expect.arrayContaining([
    { id: 'boons', label: 'Boons', kind: 'trait-list', items: [] },
    { id: 'banes', label: 'Banes', kind: 'trait-list', items: [] },
  ]));
  const submit = (points: number) =>
    submitForm(withCreationPoints(initial.state, points), 'create-character', { name: 'Barry' }, module);
  expect(() => submit(50)).toThrow('You still have 50 points to spend');
  expect(() => submit(-2)).toThrow('You have spent 2 points too many');
  expect(submit(0).state.moduleState).toMatchObject({ isCharacterCreated: true });
});

test('finalization locks selected traits and preserves them after reload', () => {
  const module = createNeighborhoodWatchModule(catalog);
  const draft = selectAction(startSession(module).state, 'creation:trait:add:test-boon', module);
  const finalized = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Barry' }, module);
  const restored = restoreSession(JSON.parse(JSON.stringify(finalized)), module);
  expect(restored.state.moduleState).toMatchObject({
    isCharacterCreated: true, character: { fields: { boons: ['test-boon'], unspentPoints: 0 } },
  });
  expect(() => selectAction(restored.state, 'creation:trait:remove:test-boon', module)).toThrow('locked');
});


test('randomization retains the draft profile and does not finalize the character', () => {
  const module = createNeighborhoodWatchModule(catalog);
  const draft = startSession(module);
  const session = draft.state.moduleState as NeighborhoodWatchState;
  const character = { ...session.character, name: 'Keeper', gallery: ['portrait.png'] };
  const randomized = selectAction({ ...draft.state, moduleState: { ...session, character } },
    'creation:randomize', module);
  const updated = randomized.state.moduleState as NeighborhoodWatchState;
  expect(updated.isCharacterCreated).toBe(false);
  expect(updated.character).toMatchObject({ name: 'Keeper', gallery: ['portrait.png'] });
  expect(updated.character.fields.unspentPoints).toBeGreaterThanOrEqual(0);
  expect(updated.character.fields.unspentPoints).toBeLessThan(50);
  expect(updated.starterKitId).toBeTruthy();
  expect(randomized.events.some(({ type }) => type === 'formRequested')).toBe(true);
});

test('positive points require Create Anyway, while a negative balance blocks confirmation', () => {
  const module = createNeighborhoodWatchModule(catalog);
  const draft = startSession(module);
  const values = { name: 'Confirmed' };
  expect(module.formControls?.('create-character', values, draft.state).primary).toMatchObject({
    disabled: false, confirmation: { accept: 'Create Anyway', cancel: 'Keep Editing' },
  });
  const created = submitForm(draft.state, 'create-character', values, module, 'create-anyway');
  expect(created.state.moduleState).toMatchObject({ isCharacterCreated: true,
    character: { fields: { unspentPoints: 50 } } });
  const negative = withCreationPoints(draft.state, -1);
  expect(module.formControls?.('create-character', values, negative).primary?.disabled).toBe(true);
  expect(() => submitForm(negative, 'create-character', values, module, 'create-anyway')).toThrow();
});
