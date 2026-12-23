import { inventoryCommands } from '../engine/gameViews';
import { defaultNarrationPreferences, isNarrationPreferences, type NarrationPreferences } from './narrationPreferences';
import type { EngineResult } from '../engine/applyModuleRequests';
import { isModuleMap } from '../engine/controls/mapgrid/mapModel';
import type { GameModule } from '../engine/gameModule';
import { isRuntimeEvent, type EngineEvent } from '../engine/engineEvents';
import { validAchievementHistory } from '../engine/achievements';
import { restoreSession } from '../engine/session';
import { isItemActionType } from '../engine/actionableItems';

export type SavedGame = {
  readonly id: string;
  readonly moduleId: string;
  readonly title: string;
  readonly useCharacterTitle: boolean;
  readonly showMap?: boolean;
  readonly showButtonLabels?: boolean;
  readonly snapshot: EngineResult;
};

export type GameLibrary = {
  readonly games: readonly SavedGame[];
  readonly active: Readonly<Record<string, string>>;
  readonly narration?: Readonly<Record<string, NarrationPreferences>>;
};

const storageKey = 'sifu.games.v1';
const exportFormat = 'sifu.game';

/** Reads version-one game records and their per-module resume selections. */
export function readGames(): GameLibrary {
  const value = window.localStorage.getItem(storageKey);
  if (value === null) return { games: [], active: {} };
  const parsed: unknown = JSON.parse(value);
  if (!isRecord(parsed) || !Array.isArray(parsed.games) || !isRecord(parsed.active) ||
      !Object.values(parsed.active).every((id) => typeof id === 'string') ||
      !parsed.games.every((game: unknown) => isRecord(game) && typeof game.id === 'string' &&
        typeof game.moduleId === 'string' && typeof game.title === 'string' &&
        typeof game.useCharacterTitle === 'boolean' &&
        (game.showButtonLabels === undefined || typeof game.showButtonLabels === 'boolean') &&
        (game.showMap === undefined || typeof game.showMap === 'boolean') && isRecord(game.snapshot))) {
    throw new TypeError('The saved game catalog is invalid.');
  }
  if (parsed.narration !== undefined && (!isRecord(parsed.narration) ||
      !Object.values(parsed.narration).every(isNarrationPreferences))) {
    throw new TypeError('The saved module narration preferences are invalid.');
  }
  return parsed as GameLibrary;
}

/**
 * Writes the entire library in one storage operation.
 * @param library - The next library and resume selections.
 */
export function writeGames(library: GameLibrary): void {
  window.localStorage.setItem(storageKey, JSON.stringify(library));
}

/**
 * Resolves the last active game for the requested module only.
 * @param library - The saved library.
 * @param moduleId - The selected module.
 * @returns Its saved playthrough, if present.
 */
export function resumeTarget(library: GameLibrary, moduleId: string): SavedGame | undefined {
  return library.games.find((game) => game.moduleId === moduleId && game.id === library.active[moduleId]);
}

/** Resolves one module's narration settings, including defaults for older games. */
export function moduleNarrationPreferences(library: GameLibrary, moduleId: string): NarrationPreferences {
  return library.narration && Object.hasOwn(library.narration, moduleId)
    ? library.narration[moduleId] : defaultNarrationPreferences;
}

/** Keeps reader requests, audio, and achievement celebrations out of saves. */
export function withoutTransientEffects(snapshot: EngineResult): EngineResult {
  const persistent = (event: EngineEvent) => event.type !== 'narrationRequested' && !isRuntimeEvent(event);
  return snapshot.events.every(persistent) ? snapshot : { ...snapshot, events: snapshot.events.filter(persistent) };
}

/**
 * Replaces one saved playthrough.
 * @param library - The current library.
 * @param game - The replacement record.
 * @returns The updated library.
 */
export function replaceGame(library: GameLibrary, game: SavedGame): GameLibrary {
  return { ...library, games: library.games.map((saved) => saved.id === game.id ? game : saved) };
}

/**
 * Updates a snapshot, using the first completed character name as its title.
 * @param game - The stored game.
 * @param snapshot - The new play state and display events.
 * @param module - The active game module.
 * @returns The updated save.
 */
export function updateGame(game: SavedGame, snapshot: EngineResult, module: GameModule): SavedGame {
  const name = game.useCharacterTitle ? module.gameViews?.character(snapshot.state)?.name : undefined;
  const stored = withoutTransientEffects(snapshot);
  return name ? { ...game, snapshot: stored, title: name, useCharacterTitle: false } : { ...game, snapshot: stored };
}

/**
 * Changes the game title independently of the character data.
 * @param game - The saved playthrough.
 * @param title - A nonblank user-supplied title.
 * @returns The updated metadata and original snapshot.
 */
export function renameGame(game: SavedGame, title: string): SavedGame {
  if (typeof title !== 'string' || !title.trim()) {
    throw new TypeError('Enter a game title.');
  }
  return { ...game, title: title.trim(), useCharacterTitle: false };
}

/**
 * Checks whether a value can be treated as a JSON object.
 * @param value - Unknown JSON data.
 * @returns Whether the value is a record.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates the engine envelope and asks the module to validate game data.
 * @param snapshot - Untrusted snapshot data.
 * @param module - The installed module that owns the game.
 * @throws {TypeError} If the data is invalid.
 */
export function validateSnapshot(snapshot: unknown, module: GameModule): asserts snapshot is EngineResult {
  if (!isRecord(snapshot) || !isRecord(snapshot.state) || !Array.isArray(snapshot.events)) {
    throw new TypeError('Invalid game snapshot.');
  }
  const { currentRoomId, pendingRoll } = snapshot.state;
  if ((currentRoomId !== null && (typeof currentRoomId !== 'string' ||
        !module.roomIds.includes(currentRoomId))) ||
      (pendingRoll !== null && (!isRecord(pendingRoll) ||
        typeof pendingRoll.actionId !== 'string' || !pendingRoll.actionId.trim() ||
        (pendingRoll.owner !== undefined && pendingRoll.owner !== 'player' && pendingRoll.owner !== 'adversary') ||
        typeof pendingRoll.diceExpression !== 'string' || !pendingRoll.diceExpression.trim())) ||
      !validAchievementHistory(snapshot.state.achievements) || !snapshot.events.every(validEvent)) {
    throw new TypeError('Invalid saved room, roll, or game controls.');
  }
  module.gameViews?.validate((snapshot as EngineResult).state);
}

/**
 * Checks saved display instructions before they can reach the UI.
 * @param event - Unknown serialized event.
 * @returns Whether the event can be presented.
 */
function validEvent(event: unknown): boolean {
  if (!isRecord(event)) {
    return false;
  }
  switch (event.type) {
    case 'roomEntered':
      return typeof event.roomId === 'string';
    case 'textOutput':
      return typeof event.text === 'string' &&
        (event.actionableItems === undefined || (Array.isArray(event.actionableItems) &&
          event.actionableItems.every((item: unknown) => isRecord(item) &&
            typeof item.id === 'string' && Boolean(item.id.trim()) &&
            typeof item.phrase === 'string' && Boolean(item.phrase.trim()) &&
            Array.isArray(item.actions) && item.actions.length > 0 &&
            item.actions.every(isItemActionType)))) &&
        ['narration', 'locationDescription', 'sceneLog', 'status', 'dicePrompt', 'questLog', 'gameLog']
          .includes(String(event.target)) &&
        (event.format === 'plain' || event.format === 'markdown') &&
        (event.display === 'append' || event.display === 'replace');
    case 'mapRequested':
      return event.map === null || isModuleMap(event.map);
    case 'formRequested':
      return isRecord(event.form) && typeof event.form.id === 'string' &&
        typeof event.form.title === 'string' && typeof event.form.submitLabel === 'string' &&
        (event.form.primaryPlacement === undefined || event.form.primaryPlacement === 'tabs') &&
        (event.form.header === undefined || (isRecord(event.form.header) &&
          typeof event.form.header.titleField === 'string' &&
          typeof event.form.header.counterField === 'string')) &&
        (event.form.panels === undefined || (Array.isArray(event.form.panels) &&
          event.form.panels.every((panel: unknown) => isRecord(panel) &&
            typeof panel.title === 'string' && Array.isArray(panel.rows) &&
            panel.rows.every((row: unknown) => Array.isArray(row) &&
              row.every((fieldId: unknown) => typeof fieldId === 'string'))))) &&
        Array.isArray(event.form.fields) && event.form.fields.every((field: unknown) =>
          isRecord(field) && typeof field.id === 'string' && typeof field.label === 'string' &&
          ((field.kind === 'text' && typeof field.value === 'string') ||
          (field.kind === 'file' && (field.accept === undefined || typeof field.accept === 'string')) ||
          (field.kind === 'inventory-list' && isRecord(field.counter) &&
            typeof field.counter.primary === 'string' && typeof field.counter.secondary === 'string' &&
            Array.isArray(field.rows) && field.rows.every((row: unknown) =>
              isRecord(row) && typeof row.id === 'string' && typeof row.name === 'string' &&
              typeof row.quantity === 'number' && Number.isSafeInteger(row.quantity) && row.quantity >= 0 &&
              (row.detail === undefined || typeof row.detail === 'string') &&
              (row.status === undefined || row.status === 'Equipped' || row.status === 'Worn') &&
              Array.isArray(row.commands) && row.commands.every((command: unknown) =>
                isRecord(command) && typeof command.id === 'string' && typeof command.label === 'string' &&
                inventoryCommands.some((kind) => kind === command.kind)))) ||
          (field.kind === 'trait-list' && Array.isArray(field.items) &&
            field.items.every((item: unknown) => isRecord(item) && typeof item.id === 'string' &&
              typeof item.label === 'string' && typeof item.description === 'string' &&
              typeof item.points === 'string' && typeof item.selected === 'boolean' &&
              typeof item.actionId === 'string' &&
              (item.actionLabel === undefined || typeof item.actionLabel === 'string') &&
              (item.unavailable === undefined || typeof item.unavailable === 'string'))) ||
          (field.kind === 'choice-select' && typeof field.selected === 'string' &&
            Array.isArray(field.options) &&
            field.options.every((option: unknown) => isRecord(option) &&
              typeof option.actionId === 'string' && typeof option.label === 'string' &&
              typeof option.description === 'string' && typeof option.preview === 'string') &&
            field.options.some((option: { actionId: string }) => option.actionId === field.selected)) ||
          (field.kind === 'choice' && typeof field.description === 'string' &&
            typeof field.preview === 'string' && isRecord(field.action) &&
            typeof field.action.id === 'string' && typeof field.action.label === 'string' &&
            (field.action.disabled === undefined || typeof field.action.disabled === 'boolean')) ||
          (field.kind === 'display' && (field.items === undefined || (Array.isArray(field.items) &&
            field.items.every((item: unknown) => typeof item === 'string'))) &&
            (typeof field.value === 'string' ||
            (typeof field.value === 'number' && Number.isFinite(field.value))))));
    case 'actionOffered':
      return typeof event.actionId === 'string' && typeof event.label === 'string' &&
        (event.directionUnavailable === undefined || typeof event.directionUnavailable === 'boolean') &&
        (event.direction === undefined || (typeof event.direction === 'string' &&
          ['NW', 'N', 'NE', 'W', 'Up', 'Down', 'E', 'SW', 'S', 'SE'].includes(event.direction))) &&
        (event.actionImage === undefined || typeof event.actionImage === 'string') &&
        (event.placement === undefined || event.placement === 'encounter') &&
        (event.actionSymbol === undefined || event.actionSymbol === 'combat' ||
          event.actionSymbol === 'flee' || event.actionSymbol === 'loot') &&
        (event.opens === undefined || event.opens === 'inventory') &&
        (event.startsRoll === undefined || typeof event.startsRoll === 'boolean') &&
        (event.items === undefined || (Array.isArray(event.items) &&
          event.items.every((item: unknown) => typeof item === 'string'))) &&
        (event.choices === undefined || (Array.isArray(event.choices) &&
          event.choices.every((choice: unknown) => isRecord(choice) &&
            typeof choice.actionId === 'string' && typeof choice.label === 'string')));
    case 'rollOffered':
    case 'rollRequested':
      return typeof event.diceExpression === 'string' &&
        (event.label === null || typeof event.label === 'string') &&
        (event.type === 'rollRequested' || (typeof event.actionId === 'string' &&
          (event.allowManual === undefined || typeof event.allowManual === 'boolean')));
    default:
      return false;
  }
}

/**
 * Creates a portable full-game export without local identity metadata.
 * @param game - The game to export.
 * @returns The versioned export document.
 */
export function exportGame(game: SavedGame, narration?: NarrationPreferences) {
  return {
    format: exportFormat, version: 1, moduleId: game.moduleId,
    title: game.title, snapshot: game.snapshot,
    ...(narration ? { narration } : {}),
    ...(game.showButtonLabels === undefined ? {} : { showButtonLabels: game.showButtonLabels }),
  };
}

/**
 * Validates an import before creating a new, independently named save.
 * @param data - Parsed export JSON.
 * @param moduleId - The selected module ID.
 * @param module - The installed module.
 * @param games - Existing game metadata.
 * @param id - A fresh local save ID.
 * @returns The new record, ready to persist and resume.
 */
export function importGame(
  data: unknown, moduleId: string, module: GameModule, games: readonly SavedGame[], id: string,
): SavedGame {
  if (!isRecord(data) || data.format !== exportFormat || data.version !== 1) {
    throw new TypeError('Choose a version 1 full game export.');
  }
  if (data.moduleId !== moduleId) {
    throw new TypeError('This game belongs to a different module.');
  }
  if (!module.gameViews) {
    throw new Error('This module does not support validating game imports.');
  }
  readExportedNarration(data);
  validateSnapshot(data.snapshot, module);
  const base = (typeof data.title === 'string' && data.title.trim()) ||
    module.gameViews.character(data.snapshot.state)?.name || 'Imported Game';
  const titles = new Set(games.filter((game) => game.moduleId === moduleId).map((game) => game.title));
  let title = base;
  for (let copy = 1; titles.has(title); copy += 1) {
    title = copy === 1 ? `Copy of ${base}` : `Copy ${copy} of ${base}`;
  }
  if (data.showButtonLabels !== undefined && typeof data.showButtonLabels !== 'boolean') {
    throw new TypeError('The saved Show button labels setting is invalid.');
  }
  return { id, moduleId, title, snapshot: data.snapshot, useCharacterTitle: false,
    ...(data.showButtonLabels === undefined ? {} : { showButtonLabels: data.showButtonLabels }) };
}

/** Returns validated module preferences attached to a full-game export. */
export function readExportedNarration(value: unknown): NarrationPreferences | undefined {
  if (!isRecord(value) || value.narration === undefined) return undefined;
  if (!isNarrationPreferences(value.narration)) throw new TypeError('Invalid narration preferences in the game export.');
  return value.narration;
}

/** Commits a full-game import and any portable module narration preferences together. */
export function importGameToLibrary(
  current: GameLibrary, data: unknown, moduleId: string, module: GameModule, id: string,
): GameLibrary {
  const game = importGame(data, moduleId, module, current.games, id);
  const preference = readExportedNarration(data);
  return { ...current, games: [...current.games, game],
    ...(preference ? { narration: { ...current.narration, [moduleId]: preference } } : {}),
  };
}

/** Imports a module-matched character into an empty slot and rebuilds its presentation. */
export function importCharacter(
  document: unknown, game: SavedGame, module: GameModule,
): SavedGame {
  if (!isRecord(document) || document.format !== 'sifu.character' || document.version !== 1) {
    throw new TypeError('Choose a version 1 character export.');
  }
  if (document.moduleId !== game.moduleId) throw new Error('This character belongs to a different module.');
  if (!module.gameViews?.importCharacter) throw new Error('This module does not support character imports.');
  if (module.gameViews.character(game.snapshot.state)) throw new Error('Choose an empty character slot.');
  const state = module.gameViews.importCharacter(game.snapshot.state, document.data);
  const snapshot = restoreSession({ ...game.snapshot, state }, module);
  validateSnapshot(snapshot, module);
  return updateGame(game, snapshot, module);
}
