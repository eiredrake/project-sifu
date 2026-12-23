import { expect, test, vi } from 'vitest';
import { formatName, createNameRegistry } from '../../engine/naming';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { modernHumanName, readNameCsv, registerHumanNames } from './humanNames';
import { neighborhoodWatchModule as module } from './module';
import { createInitialState, type NeighborhoodWatchState } from './state';

test('bundled profiles validate, preserve accents and keep Vietnamese surnames first', () => {
  const names = createNameRegistry();
  registerHumanNames((profile) => names.registerNameProfile('neighborhood-watch', profile));
  expect(names.listNameProfiles()).toHaveLength(5);
  const vietnamese = names.generateName('neighborhood-watch:vietnamese-modern', 'feminine', () => 0);
  expect(vietnamese.order).toEqual(['surname', 'given']);
  expect(formatName(vietnamese)).toBe(vietnamese.parts.surname + ' ' + vietnamese.parts.given);
  expect(formatName(vietnamese)).toMatch(/[^ -~]/);
  expect(() => readNameCsv('profile_id,name,form\nenglish-modern, ,single')).toThrow('row 2');
  const constant = vi.fn(() => 0);
  const first = modernHumanName(new Set(), constant);
  expect(modernHumanName(new Set([first.toLowerCase()]), constant)).toBe(first);
  expect(constant).toHaveBeenCalledTimes(39);
});

test('reroll changes only the draft name and typed names finalize', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const start = startSession(module);
    const before = start.state.moduleState as NeighborhoodWatchState;
    random.mockReturnValue(.95);
    const reroll = selectAction(start.state, 'creation:reroll-name', module);
    const after = reroll.state.moduleState as NeighborhoodWatchState;
    expect(after.character.name).not.toEqual(before.character.name);
    expect(after).toEqual({ ...before, character: { ...before.character, name: after.character.name } });
    expect(reroll.events).toContainEqual(expect.objectContaining({ type: 'formRequested',
      form: expect.objectContaining({ fields: expect.arrayContaining([
        expect.objectContaining({ id: 'name', value: after.character.name, replaceDraft: true }),
      ]) }) }));
    const loaded = restoreSession(JSON.parse(JSON.stringify(reroll)), module);
    expect(loaded.state.moduleState).toEqual(after);
    const final = submitForm(loaded.state, 'create-character', { name: 'Ánh Nguyễn' }, module, 'create-anyway');
    expect(final.state.moduleState).toMatchObject({ character: { name: 'Ánh Nguyễn' } });
  } finally {
    random.mockRestore();
  }
});

test('NPC names persist through restoration and avoid an already-used name', () => {
  const base = createInitialState('Tester');
  const state = { currentRoomId: 'BA', pendingRoll: null, moduleState: { ...base, currentLocationId: 'BA',
    isCharacterCreated: true, world: { missions: {}, locations: {
      AA: { name: 'Home', type: 'House', condition: 'active', safehouse: 'open', occupant: {
        id: 'occupant:AA', name: 'James Smith',
      } }, BA: { name: 'Bodega', type: 'Store', condition: 'active' },
    }, startingSafehouseId: 'AA' } } };
  const random = vi.spyOn(Math, 'random').mockReturnValue(.95)
    .mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(0);
  try {
    const loaded = restoreSession({ state, events: [] }, module);
    const places = (loaded.state.moduleState as NeighborhoodWatchState).world?.locations;
    expect(places?.AA?.occupant?.name).toBe('James Smith');
    expect(places?.BA?.occupant?.name).toMatch(/[^ -~]/);
    expect(places?.BA?.occupant?.name).not.toBe('James Smith');
    random.mockReturnValue(.2);
    const reloaded = restoreSession(JSON.parse(JSON.stringify(loaded)), module);
    expect((reloaded.state.moduleState as NeighborhoodWatchState).world?.locations).toEqual(places);
  } finally {
    random.mockRestore();
  }
});
