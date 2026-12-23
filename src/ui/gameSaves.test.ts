import { establishHome } from '../modules/neighborhoodWatch/world';
import { achievementKey } from '../engine/achievements';
import { withCreationPoints } from '../modules/neighborhoodWatch/creationTestFixtures';
import { expect, test } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../engine/session';
import type { NeighborhoodWatchState } from '../modules/neighborhoodWatch/state';
import { neighborhoodWatchModule as module } from '../modules/neighborhoodWatch/module';
import { exportGame, importCharacter, importGame, importGameToLibrary, moduleNarrationPreferences, withoutTransientEffects, renameGame, resumeTarget, updateGame, type SavedGame } from './gameSaves';

/** Creates a named save awaiting its first location roll. */
function makeGame(): SavedGame {
  const initial = startSession(module);
  const created = submitForm(withCreationPoints(initial.state), 'create-character', { name: 'Bubba' }, module);
  const game = updateGame({
    id: 'original', moduleId: 'neighborhood-watch', title: 'New Game',
    useCharacterTitle: true, snapshot: initial,
  }, created, module);
  expect(game.title).toBe('Bubba');
  const arrived = selectAction(selectAction(game.snapshot.state, 'AA', module).state, 'begin', module);
  return updateGame(game, arrived, module);
}

test('renames a game and its character independently', () => {
  const game = renameGame(makeGame(), ' Bubba in Wonderland ');
  expect(module.gameViews?.character(game.snapshot.state)?.name).toBe('Bubba');
  const state = module.gameViews!.renameCharacter(game.snapshot.state, '  Morgan  ');
  const renamed = updateGame(game, { ...game.snapshot, state }, module);
  expect(renamed.title).toBe('Bubba in Wonderland');
  expect(module.gameViews?.character(renamed.snapshot.state)?.name).toBe('Morgan');
  expect(renamed.snapshot.state.pendingRoll).toEqual(game.snapshot.state.pendingRoll);
});

test('character exports carry separate portraits and gallery images into an empty matching slot', () => {
  const game = makeGame();
  const empty = { ...game, snapshot: startSession(module), useCharacterTitle: true };
  const sheet = module.gameViews?.character(game.snapshot.state);
  const gallery = ['data:image/png;base64,AAAA', 'data:image/gif;base64,AAAB'];
  const document = { format: 'sifu.character', version: 1, moduleId: game.moduleId,
    data: { ...(sheet?.data as object), gallery, icon: '★', image: '/sifu-192.png' } };
  expect(() => importCharacter(document, game, module)).toThrow('empty character slot');
  expect(() => importCharacter({ ...document, moduleId: 'different' }, empty, module))
    .toThrow('different module');
  const restored = importCharacter(JSON.parse(JSON.stringify(document)), empty, module);
  expect(module.gameViews?.character(restored.snapshot.state)).toMatchObject({
    gallery, icon: '★', image: '/sifu-192.png', name: 'Bubba', description: '',
  });
  expect(restored.snapshot.events).toContainEqual(expect.objectContaining({ type: 'mapRequested' }));
});

test('validates and preserves physical stats and character tags in saved games', () => {
  const game = makeGame();
  const state = game.snapshot.state.moduleState as NeighborhoodWatchState;
  expect(state.character.fields).toMatchObject({ strength: 1, dexterity: 1 });
  const document = exportGame(game);
  const withFields = (fields: object) => ({ ...document, snapshot: { ...document.snapshot,
    state: { ...document.snapshot.state, moduleState: { ...state, character: {
      ...state.character, fields, tags: ['neighborhood-watch:hardened'],
    } } },
  } });
  for (const stat of ['strength', 'dexterity']) {
    for (const value of [0, 6, 2.5, '2', null]) {
      expect(() => importGame(withFields({ ...state.character.fields, [stat]: value }),
        game.moduleId, module, [], 'invalid')).toThrow();
    }
  }
  const legacy = { ...state.character.fields, dexterity: 5 };
  delete legacy.strength;
  const imported = importGame(withFields(legacy), game.moduleId, module, [], 'legacy');
  const resumed = restoreSession(imported.snapshot, module);
  expect(resumed.state.moduleState).toMatchObject({ character: { fields: { strength: 2, dexterity: 5 } } });
  const sheet = module.gameViews?.character(resumed.state);
  expect(sheet?.fields).toContainEqual({
    id: 'tags', label: 'Tags', value: 'neighborhood-watch:hardened', readOnlyTextbox: true,
  });
  expect(sheet?.fields).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: 'Strength', rating: expect.objectContaining({ value: 2 }) }),
    expect.objectContaining({ label: 'Notice', rating: expect.objectContaining({ value: 0, unranked: 0 }) }),
    expect.objectContaining({ label: 'Health Pool', value: '10/10' }),
  ]));
  expect(sheet?.data).toMatchObject({ fields: { strength: 2, dexterity: 5 },
    tags: ['neighborhood-watch:hardened'] });
});

test('assigns new IDs and successive copy titles within the module', () => {
  const original = renameGame(makeGame(), 'Bubba in Wonderland');
  const document = exportGame(original);
  const copy = importGame(document, original.moduleId, module, [original], 'copy');
  const withLabels = exportGame({ ...original, showButtonLabels: true });
  expect(importGame(withLabels, original.moduleId, module, [], 'labels').showButtonLabels).toBe(true);
  expect(copy.showButtonLabels).toBeUndefined();
  expect(() => importGame({ ...withLabels, showButtonLabels: 'yes' }, original.moduleId, module, [], 'bad'))
    .toThrow('Show button labels');
  const another = importGame(document, original.moduleId, module, [original, copy], 'another');
  expect([copy.id, another.id]).toEqual(['copy', 'another']);
  expect([copy.title, another.title]).toEqual([
    'Copy of Bubba in Wonderland', 'Copy 2 of Bubba in Wonderland',
  ]);
  expect(module.gameViews?.character(another.snapshot.state)?.name).toBe('Bubba');
});

test('rejects standalone, malformed, and incompatible documents without modifying saves', () => {
  const game = makeGame();
  const existing = [game];
  const before = structuredClone(existing);
  const document = exportGame(game);
  for (const bad of [
    { ...document, format: 'sifu.character' },
    { ...document, moduleId: 'different' },
    { ...document, snapshot: { ...game.snapshot, state: { ...game.snapshot.state, moduleState: {} } } },
  ]) {
    expect(() => importGame(bad, game.moduleId, module, existing, 'new')).toThrow();
  }
  expect(existing).toEqual(before);
});

test('resolves the exact selected save and retains its pending roll', () => {
  const first = makeGame();
  const second = importGame(exportGame(first), first.moduleId, module, [first], 'other');
  const library = { games: [first, second], active: { [second.moduleId]: second.id } };
  expect(resumeTarget(library, second.moduleId)).toBe(second);
  expect(resumeTarget(library, second.moduleId)?.snapshot.state.pendingRoll)
    .toEqual({ actionId: 'reveal-location', diceExpression: '1d100' });
  expect(resumeTarget(library, 'other-module')).toBeUndefined();
});


test('identifies the setup step from module state, independent of the saved title', () => {
  const initial = startSession(module);
  expect(module.setupStatus?.(initial.state)).toBe('Character creation is incomplete.');
  const named = submitForm(withCreationPoints(initial.state), 'create-character', { name: 'Bubba' }, module);
  expect(module.setupStatus?.(named.state)).toBe('Starting location has not been confirmed.');
  const ready = renameGame(makeGame(), 'Unfinished game');
  expect(module.setupStatus?.(ready.snapshot.state)).toBeNull();
});

test('saved character image changes survive reload and export with independent slots', () => {
  const game = makeGame();
  const views = module.gameViews!;
  const icon = 'data:image/png;base64,AAAA';
  const image = 'data:image/webp;base64,AAAB';
  const gallery = ['data:image/gif;base64,AAAC'];
  const withIcon = views.updateCharacterImage!(game.snapshot.state, 'icon', icon);
  const portrait = views.updateCharacterImage!(withIcon, 'image', image);
  const state = views.updateCharacterGallery!(portrait, gallery);
  expect(() => views.updateCharacterImage!(state, 'icon', 'invalid')).toThrow('Invalid character image');
  const loaded = restoreSession(JSON.parse(JSON.stringify({ ...game.snapshot, state })), module);
  expect(views.character(loaded.state)).toMatchObject({ icon, image, gallery });
  const empty = { ...game, snapshot: startSession(module) };
  const document = { format: 'sifu.character', version: 1, moduleId: game.moduleId,
    data: views.character(loaded.state)?.data };
  const imported = importCharacter(JSON.parse(JSON.stringify(document)), empty, module);
  expect(views.character(imported.snapshot.state)).toMatchObject({ icon, image, gallery });
  const cleared = views.character(views.updateCharacterImage!(loaded.state, 'icon'));
  expect(cleared?.icon).toBeUndefined();
  expect(cleared).toMatchObject({ image, gallery });
});

test('full-game narration preferences apply to the imported module and survive serialization', () => {
  const moduleId = 'fixture';
  const game: SavedGame = { id: 'original', moduleId, title: 'Fixture', useCharacterTitle: false,
    snapshot: startSession(module) };
  const settings = { speed: 72, showIntroduction: false };
  const previous = { games: [], active: {}, narration: { other: { speed: 24, showIntroduction: true } } };
  const imported = importGameToLibrary(previous, exportGame(game, settings), moduleId, module, 'copy');
  const reloaded = JSON.parse(JSON.stringify(imported));
  expect(moduleNarrationPreferences(reloaded, moduleId)).toEqual(settings);
  expect(moduleNarrationPreferences(reloaded, 'other')).toEqual(previous.narration.other);
  expect(moduleNarrationPreferences(previous, moduleId).showIntroduction).toBe(true);
  expect(importGameToLibrary(imported, exportGame(game), moduleId, module, 'legacy').narration)
    .toBe(imported.narration);
  expect(() => importGameToLibrary(previous, { ...exportGame(game), narration: { speed: 999 } },
    moduleId, module, 'invalid')).toThrow('Invalid narration preferences');
});

test('a reader opened by a module action does not get recorded in the game snapshot', () => {
  const snapshot = startSession(module);
  const live = withoutTransientEffects({ ...snapshot, events: [...snapshot.events, {
    type: 'narrationRequested', narration: { mode: 'scroll', title: 'A note',
      blocks: [{ kind: 'text', text: 'The message.' }] },
  }] });
  expect(live).toEqual(snapshot);
});

test('resident quest progress and an unlocked achievement survive a full game round trip', () => {
  let game = makeGame();
  const session = establishHome({ ...game.snapshot.state.moduleState as NeighborhoodWatchState,
    world: { locations: {}, missions: {} } });
  const catalog = module.achievements!;
  const ids = ['food:AA', 'repair:AA', 'water:AA'];
  game = { ...game, snapshot: { ...game.snapshot, state: { ...game.snapshot.state, pendingRoll: null, moduleState: {
    ...session, inventory: [{ itemId: 'food', quantity: 2 }, { itemId: 'water', quantity: 2 },
      { itemId: 'repair-supplies', quantity: 1 }],
    character: { ...session.character, fields: { ...session.character.fields, skills: [{ id: 'mechanical', rating: 1 }] } },
    world: { ...session.world!, missions: Object.fromEntries(ids.map((id) => [id, { home: 'AA', status: 'accepted' }])) },
  } } } };
  for (const [index, id] of ids.entries()) {
    const result = selectAction(game.snapshot.state, 'mission:complete:' + id, module);
    expect(result.events.filter(({ type }) => type === 'achievementUnlocked')).toHaveLength(index === 2 ? 1 : 0);
    game = updateGame(game, result, module);
    const copy = importGame(JSON.parse(JSON.stringify(exportGame(game))), game.moduleId, module, [], 'import');
    game = { ...copy, snapshot: restoreSession(copy.snapshot, module) };
    expect(game.snapshot.events.some(({ type }) => type === 'achievementUnlocked')).toBe(false);
    expect(game.snapshot.state.achievements?.[achievementKey(catalog, 'help-the-neighborhood')].progress).toBe(index + 1);
  }
  expect(game.snapshot.state.achievements?.[achievementKey(catalog, 'help-the-neighborhood')].unlockDate)
    .toEqual(expect.any(String));
});
