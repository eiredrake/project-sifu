import { loadNameProfiles } from '../engine/naming';
import type { Narration } from '../engine/controls/narration/narration';
import { isRuntimeEvent, type EngineEvent, type RuntimeEvent } from '../engine/engineEvents';
import { isNarrationPreferences, type NarrationPreferences } from './narrationPreferences';
import { download } from './download';
import type { CharacterImageTarget } from '../engine/characterImages';
import { useEffect, useState } from 'react';
import { starterPackages } from 'virtual:sifu-starter-packages';
import type { EngineResult } from '../engine/applyModuleRequests';
import { restoreSession, selectAction, startSession, submitForm } from '../engine/session';
import {
  importCharacter, importGameToLibrary, moduleNarrationPreferences, readGames, renameGame, replaceGame,
  resumeTarget, updateGame, validateSnapshot, withoutTransientEffects, writeGames, type GameLibrary, type SavedGame,
} from './gameSaves';
import { discoverModules, installModule, loadModule, seedModules } from './moduleStorage';
import type { ModuleManifest } from './moduleStorage';
import {
  getStartupTarget, readStartupChoice, rememberModule, saveStartupChoice, type StartupChoice,
} from './moduleStartup';

export type LiveGameEvent = { readonly id: string; readonly gameId: string; readonly event: RuntimeEvent };

type OpenedGame = Awaited<ReturnType<typeof loadModule>> & { readonly gameId: string };

/**
 * Describes a failed library operation.
 * @param error - The thrown value.
 * @returns A readable notice.
 */
function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error.';
}

/** Manages the installed catalog, persisted playthroughs, and active selection. */
export function useModuleLibrary() {
  const [modules, setModules] = useState<readonly ModuleManifest[]>([]);
  const [saved, setSaved] = useState<GameLibrary>({ games: [], active: {} });
  const [opened, setOpened] = useState<OpenedGame | null>(null);
  const [startup, setStartup] = useState(readStartupChoice);
  const [startupModule, setStartupModule] = useState<string>();
  const [isInitializing, setIsInitializing] = useState(true);
  const [isBusy, setIsBusy] = useState(true);
  const [notice, setNotice] = useState('');
  const [readers, setReaders] = useState<readonly {
    id: string; moduleId: string; narration: Narration;
  }[]>([]);

  const namingModule = opened?.gameModule;
  const namingScope = opened?.manifest.id;
  useEffect(() => {
    if (!namingScope || !namingModule?.registerNames) return;
    return loadNameProfiles(namingScope, namingModule.registerNames);
  }, [namingModule, namingScope]);

  const [runtime, setRuntime] = useState<readonly LiveGameEvent[]>([]);

  /** Publishes one-use effects only after their gameplay transition has committed. */
  function queueRuntime(gameId: string, events: readonly EngineEvent[]): void {
    const entries = events.filter(isRuntimeEvent).map((event) => ({ id: crypto.randomUUID(), gameId, event }));
    if (entries.length) setRuntime((queue) => [...queue, ...entries]);
  }

  function consumeRuntime(ids: readonly string[]): void {
    setRuntime((queue) => queue.filter(({ id }) => !ids.includes(id)));
  }

  /** Queues live reading requests after their originating transition has been saved. */
  function queueNarration(moduleId: string, events: readonly EngineEvent[], introduction?: Narration): void {
    const content = [...(introduction ? [introduction] : []),
      ...events.flatMap((event) => event.type === 'narrationRequested' ? [event.narration] : [])];
    if (!content.length) return;
    const next = content.map((narration) => ({ narration, moduleId, id: crypto.randomUUID() }));
    setReaders((queue) => [...queue, ...next]);
  }

  /** Removes the completed reading request while preserving any queued titles. */
  function closeNarration(id: string): void {
    setReaders((queue) => queue.filter((entry) => entry.id !== id));
  }

  useEffect(() => {
    let isCurrent = true;

    /** Reads the local catalogs and resumes the configured module's saved playthrough. */
    async function initialize(): Promise<void> {
      try {
        await seedModules(starterPackages);
        const installed = await discoverModules();
        const library = readGames();
        if (!isCurrent) return;
        setSaved(library);
        setModules(installed);
        const target = getStartupTarget(readStartupChoice(), installed.map(({ id }) => id));
        if (target === null) return;
        const manifest = installed.find(({ id }) => id === target);
        if (!manifest) {
          setNotice(`Startup module "${target}" is missing or invalid. Choose a module.`);
          return;
        }
        setStartupModule(target);
        const game = resumeTarget(library, target);
        if (game) {
          const loaded = await loadModule(target);
          validateSnapshot(game.snapshot, loaded.gameModule);
          if (isCurrent) {
            const snapshot = withoutTransientEffects(restoreSession(game.snapshot, loaded.gameModule));
            if (snapshot !== game.snapshot) {
              const updated = replaceGame(readGames(), { ...game, snapshot });
              writeGames(updated);
              setSaved(updated);
            }
            setOpened({ ...loaded, gameId: game.id });
          }
        }
      } catch (error) {
        if (isCurrent) setNotice(`Could not open the saved game library. ${describeError(error)}`);
      } finally {
        if (isCurrent) {
          setIsInitializing(false);
          setIsBusy(false);
        }
      }
    }

    void initialize();
    return () => { isCurrent = false; };
  }, []);

  /**
   * Commits a library mutation before publishing it to the UI.
   * @param change - Applies a change against the current stored library.
   */
  function commit(change: (current: GameLibrary) => GameLibrary): void {
    const next = change(readGames());
    writeGames(next);
    setSaved(next);
  }

  /**
   * Runs an operation with a busy state and a player-facing error.
   * @param operation - The library work to perform.
   * @param onFailure - Optional notification handler for a gameplay action.
   * @returns Whether the operation succeeded.
   */
  async function run(operation: () => Promise<void>, onFailure?: (message: string) => void): Promise<boolean> {
    if (isBusy) return false;
    setIsBusy(true);
    setNotice('');
    try {
      await operation();
      return true;
    } catch (error) {
      const message = describeError(error);
      if (onFailure) onFailure(message);
      else setNotice(message);
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  /** Refreshes the module catalog from disk. */
  async function refresh(): Promise<void> {
    try {
      setModules(await discoverModules());
    } catch (error) {
      setNotice(`Could not list installed modules. ${describeError(error)}`);
    }
  }

  /**
   * Installs a trusted package and publishes it to the module catalog immediately.
   * @param readPackage - Reads the package document from a local file or a download.
   */
  async function install(readPackage: () => Promise<unknown>): Promise<boolean> {
    return run(async () => {
      const manifest = await installModule(await readPackage());
      setModules(await discoverModules());
      setNotice(`${manifest.name} installed.`);
    });
  }

  /**
   * Creates or resumes one game, then activates it after it is safely stored.
   * @param moduleId - The selected module.
   * @param gameId - An existing game, or omitted to create one.
   */
  async function activate(moduleId: string, gameId?: string): Promise<boolean> {
    return run(async () => {
      const loaded = await loadModule(moduleId);
      const initial = gameId ? undefined : startSession(loaded.gameModule);
      const nextId = gameId ?? crypto.randomUUID();
      commit((current) => {
        const existing = current.games.find((game) => game.id === nextId && game.moduleId === moduleId);
        const game = initial ? updateGame({
          id: nextId, moduleId, title: 'New Game', useCharacterTitle: Boolean(loaded.gameModule.gameViews), snapshot: initial,
        }, initial, loaded.gameModule) : existing;
        if (!game) throw new Error('That game is no longer available.');
        validateSnapshot(game.snapshot, loaded.gameModule);
        return {
          ...current,
          games: existing ? replaceGame(current, {
            ...game, snapshot: withoutTransientEffects(restoreSession(game.snapshot, loaded.gameModule)),
          }).games : [...current.games, game],
          active: { ...current.active, [moduleId]: nextId },
        };
      });
      setOpened({ ...loaded, gameId: nextId });
      setReaders([]);
      setRuntime([]);
      if (initial) {
        queueRuntime(nextId, initial.events);
        const settings = moduleNarrationPreferences(readGames(), moduleId);
        queueNarration(moduleId, initial.events,
          settings.showIntroduction ? loaded.gameModule.introduction : undefined);
      }
      try {
        rememberModule(moduleId);
      } catch {
        setNotice('The game opened, but the browser could not save the last-used module.');
      }
    });
  }

  /**
   * Persists an active gameplay transition.
   * @param snapshot - The next game and UI presentation state.
   */
  function saveProgress(snapshot: EngineResult): void {
    if (!opened) throw new Error('No game is active.');
    commit((current) => {
      const game = current.games.find(({ id }) => id === opened.gameId);
      if (!game) throw new Error('This save no longer exists.');
      return replaceGame(current, updateGame(game, snapshot, opened.gameModule));
    });
    queueNarration(opened.manifest.id, snapshot.events);
    queueRuntime(opened.gameId, snapshot.events);
  }

  /** Persists a narration preference for the selected module. */
  function changeNarration(moduleId: string, changes: Partial<NarrationPreferences>): void {
    try {
      commit((current) => {
        const preference = { ...moduleNarrationPreferences(current, moduleId), ...changes };
        if (!isNarrationPreferences(preference)) throw new RangeError('Invalid narration settings.');
        return { ...current, narration: { ...current.narration, [moduleId]: preference } };
      });
    } catch (error) {
      setNotice(describeError(error));
    }
  }

  /**
   * Imports a full game into the selected module without activating it.
   * @param moduleId - The selected module.
   * @param file - The exported game file.
   */
  async function loadGameFile(moduleId: string, file: File): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(moduleId);
      const data: unknown = JSON.parse(await file.text());
      commit((current) => importGameToLibrary(current, data, moduleId, gameModule, crypto.randomUUID()));
      setNotice('Game imported and ready to resume.');
    });
  }

  /**
   * Renames or deletes a playthrough without changing other saves.
   * @param game - The selected record.
   * @param title - New title, or omitted for a confirmed deletion.
   */
  async function editGame(game: SavedGame, title?: string): Promise<boolean> {
    return run(async () => {
      commit((current) => {
        const existing = current.games.find(({ id }) => id === game.id);
        if (!existing) throw new Error('That game is no longer available.');
        if (title !== undefined) return replaceGame(current, renameGame(existing, title));
        const active = { ...current.active };
        if (active[existing.moduleId] === existing.id) delete active[existing.moduleId];
        return { ...current, active, games: current.games.filter(({ id }) => id !== existing.id) };
      });
      if (title === undefined && opened?.gameId === game.id) {
        setOpened(null);
        setRuntime([]);
      }
    });
  }

  /**
   * Applies the module's character-name validation to a selected playthrough.
   * @param game - The selected record.
   * @param name - The proposed name.
   */
  async function renameCharacter(game: SavedGame, name: string): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(game.moduleId);
      const views = gameModule.gameViews;
      if (!views) throw new Error('This module does not provide a character sheet.');
      commit((current) => {
        const existing = current.games.find(({ id }) => id === game.id);
        if (!existing) throw new Error('That game is no longer available.');
        const state = views.renameCharacter(existing.snapshot.state, name);
        return replaceGame(current, { ...existing, snapshot: { ...existing.snapshot, state } });
      });
    });
  }

  /** Commits one image edit against the latest saved character. */
  async function saveCharacterImage(game: SavedGame, target: CharacterImageTarget, source?: string): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(game.moduleId);
      const views = gameModule.gameViews;
      commit((current) => {
        const existing = current.games.find(({ id }) => id === game.id);
        if (!existing) throw new Error('That game is no longer available.');
        const state = existing.snapshot.state;
        const character = views?.characterImages?.(state) ?? views?.character(state);
        if (!character) throw new Error('That character is no longer available.');
        let next;
        if (target.kind === 'gallery') {
          const gallery = [...(character.gallery ?? [])];
          if (target.index === undefined) {
            if (source === undefined) throw new Error('Choose an image first.');
            gallery.push(source);
          } else {
            if (gallery[target.index] !== target.previous || target.previous === undefined) {
              throw new Error('That gallery entry has changed. Reopen it and try again.');
            }
            if (source === undefined) gallery.splice(target.index, 1);
            else gallery[target.index] = source;
          }
          next = views?.updateCharacterGallery?.(state, gallery);
        } else {
          if (character[target.kind] !== target.previous) throw new Error('That image has changed.');
          next = views?.updateCharacterImage?.(state, target.kind, source);
        }
        if (!next) throw new Error('This module does not support editing that image.');
        return replaceGame(current, { ...existing, snapshot: { ...existing.snapshot, state: next } });
      });
    });
  }

  /** Reads a character export and imports it into the selected empty slot. */
  async function importCharacterFile(game: SavedGame, file: File): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(game.moduleId);
      const data: unknown = JSON.parse(await file.text());
      commit((current) => {
        const existing = current.games.find(({ id }) => id === game.id);
        if (!existing) throw new Error('That game is no longer available.');
        return replaceGame(current, importCharacter(data, existing, gameModule));
      });
    });
  }

  /** Persists a display preference for one playthrough. */
  function setGameDisplay(gameId: string, preference: 'showMap' | 'showButtonLabels', value: boolean): boolean {
    try {
      commit((current) => {
        const game = current.games.find(({ id }) => id === gameId);
        if (!game) throw new Error('That game is no longer available.');
        return replaceGame(current, { ...game, [preference]: value });
      });
      return true;
    } catch (error) {
      setNotice(describeError(error));
      return false;
    }
  }

  /** Exports the selected map and reports errors after the menu closes. */
  async function exportGameMap(game: SavedGame): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(game.moduleId);
      const map = gameModule.gameViews?.map(game.snapshot.state);
      if (!map) throw new Error('This module does not provide a map view.');
      download('map.json', { format: 'sifu.map', version: 1, moduleId: game.moduleId, data: map.data });
    });
  }

  /** Passes one view action to the module for the latest saved state. */
  async function selectViewAction(game: SavedGame, actionId: string,
    onPrompt?: (form: import('../engine/moduleForm').ModuleForm) => void,
    onToast?: (toast: import('../engine/controls/toast/toast').ToastMessage) => void): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(game.moduleId);
      let liveEvents: readonly EngineEvent[] = [];
      commit((current) => {
        const existing = current.games.find(({ id }) => id === game.id);
        if (!existing) throw new Error('That game is no longer available.');
        const { state, events } = selectAction(existing.snapshot.state, actionId, gameModule);
        liveEvents = events;
        for (const event of events) if (event.type === 'toastRequested') onToast?.(event.toast);
        const prompt = events.find((event) => event.type === 'formRequested' && event.form.presentation === 'prompt');
        const viewPrompt = prompt?.type === 'formRequested' && onPrompt ? prompt : undefined;
        if (viewPrompt) onPrompt?.(viewPrompt.form);
        const savedEvents = events.filter((event) => event !== viewPrompt && event.type !== 'toastRequested');
        if (state === existing.snapshot.state && viewPrompt && !savedEvents.length) return current;
        const replacesControls = savedEvents.some(({ type }) =>
          type === 'actionOffered' || type === 'rollRequested' || type === 'rollOffered' ||
          type === 'formRequested');
        const previous = existing.snapshot.events.filter((event) => {
          if (event.type === 'textOutput') return !events.some((next) => next.type === 'textOutput' &&
            next.target === event.target && next.display === 'replace');
          // A new action set owns the whole control region, including actions it no longer offers.
          if (event.type === 'mapRequested') return !events.some(({ type }) => type === 'mapRequested');
          return !replacesControls;
        });
        return replaceGame(current, { ...existing, snapshot: withoutTransientEffects({
          state, events: [...previous, ...savedEvents],
        }) });
      });
      queueNarration(game.moduleId, liveEvents);
      if (opened?.gameId === game.id) queueRuntime(game.id, liveEvents);
    }, onToast && ((message) => onToast({ kind: 'error', message })));
  }

  /** Submits a view prompt against the latest saved state for the selected game. */
  async function submitViewPrompt(
    game: SavedGame, formId: string, values: Readonly<Record<string, string>>,
  ): Promise<boolean> {
    return run(async () => {
      const { gameModule } = await loadModule(game.moduleId);
      let liveEvents: readonly EngineEvent[] = [];
      commit((current) => {
        const existing = current.games.find(({ id }) => id === game.id);
        if (!existing) throw new Error('That game is no longer available.');
        const { state, events } = submitForm(existing.snapshot.state, formId, values, gameModule);
        liveEvents = events;
        const replacesActions = events.some(({ type }) => type === 'actionOffered');
        const previous = existing.snapshot.events.filter((event) => !replacesActions || event.type !== 'actionOffered');
        return replaceGame(current, { ...existing, snapshot: withoutTransientEffects({ state, events: [...previous, ...events] }) });
      });
      queueNarration(game.moduleId, liveEvents);
      if (opened?.gameId === game.id) queueRuntime(game.id, liveEvents);
    });
  }

  /**
   * Saves a startup preference without interrupting the current game.
   * @param choice - The selected startup preference.
   */
  function changeStartup(choice: StartupChoice): void {
    try {
      saveStartupChoice(choice);
      setStartup(choice);
    } catch {
      setNotice('The browser could not save your startup choice.');
    }
  }

  return {
    modules, opened, startup, startupModule, isInitializing, isBusy, notice, saved,
    reader: readers[0], closeNarration, changeNarration, runtime, consumeRuntime,
    showAchievements: (gameId: string) => queueRuntime(gameId, [{ type: 'achievementsRequested' }]),
    refresh, install, activate, saveProgress, loadGameFile, editGame, renameCharacter, changeStartup,
    submitViewPrompt, selectViewAction, setGameDisplay, exportGameMap, saveCharacterImage, importCharacterFile,
  };
}

export type ModuleLibrary = ReturnType<typeof useModuleLibrary>;
