import { useEffect, useState } from 'react';
import { starterPackages } from 'virtual:sifu-starter-packages';
import { startSession } from '../engine/session';
import { discoverModules, installModule, loadModule, seedModules } from './moduleStorage';
import type { ModuleManifest } from './moduleStorage';
import {
  getStartupTarget, readStartupChoice, rememberModule, saveStartupChoice,
  type StartupChoice,
} from './moduleStartup';

type OpenedModule = Awaited<ReturnType<typeof openSession>>;

/**
 * Loads an installed package and starts its session before exposing it to the UI.
 * @param id - The installed module ID.
 * @returns The loaded module and its initial transition.
 */
async function openSession(id: string) {
  const loaded = await loadModule(id);
  return { ...loaded, initial: startSession(loaded.gameModule) };
}

/**
 * Reports a browser or package error without requiring the caller to know its type.
 * @param error - The thrown value.
 * @returns A readable reason for the failure.
 */
function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error.';
}

/**
 * Persists a successfully opened ID while keeping its session usable if storage is blocked.
 * @param opened - The completed load and startup.
 * @returns A notice when the preference could not be saved.
 */
function saveLastUsed(opened: OpenedModule): string {
  try {
    rememberModule(opened.manifest.id);
    return '';
  } catch {
    return 'The module opened, but the browser could not save it as last used.';
  }
}

/** Manages the installed catalog, startup fallback, and successful module selection. */
export function useModuleLibrary() {
  const [modules, setModules] = useState<readonly ModuleManifest[]>([]);
  const [opened, setOpened] = useState<OpenedModule | null>(null);
  const [startup, setStartup] = useState(readStartupChoice);
  const [isBusy, setIsBusy] = useState(true);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let isCurrent = true;

    /** Seeds and discovers packages, then honors the startup preference. */
    async function initialize(): Promise<void> {
      try {
        await seedModules(starterPackages);
        const installed = await discoverModules();
        if (!isCurrent) {
          return;
        }
        setModules(installed);
        const target = getStartupTarget(readStartupChoice(), installed.map(({ id }) => id));
        if (target === null) {
          return;
        }
        const manifest = installed.find((candidate) => candidate.id === target);
        if (!manifest) {
          setNotice(`Startup module "${target}" is missing or has an invalid manifest. Choose a module.`);
          return;
        }
        try {
          const session = await openSession(target);
          if (isCurrent) {
            setOpened(session);
            setNotice(saveLastUsed(session));
          }
        } catch (error) {
          if (isCurrent) {
            setNotice(`Could not open ${manifest.name} at startup. ${describeError(error)} Choose a module.`);
          }
        }
      } catch (error) {
        if (isCurrent) {
          setNotice(`Could not open module storage. ${describeError(error)}`);
        }
      } finally {
        if (isCurrent) {
          setIsBusy(false);
        }
      }
    }

    void initialize();
    return () => { isCurrent = false; };
  }, []);

  /** Refreshes the picker from disk when it opens. */
  async function refresh(): Promise<void> {
    try {
      setModules(await discoverModules());
    } catch (error) {
      setNotice(`Could not list installed modules. ${describeError(error)}`);
    }
  }

  /**
   * Opens a selected package and keeps the existing session if the load fails.
   * @param id - The installed ID selected by the player.
   */
  async function select(id: string): Promise<void> {
    if (isBusy || opened?.manifest.id === id) {
      return;
    }
    setIsBusy(true);
    try {
      const session = await openSession(id);
      setOpened(session);
      setNotice(saveLastUsed(session));
    } catch (error) {
      const displayName = modules.find((module) => module.id === id)?.name ?? id;
      setNotice(`Could not open ${displayName}. ${describeError(error)}`);
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Installs a trusted package selected from the device and refreshes discovery.
   * @param file - The player's local package file.
   */
  async function install(file: File): Promise<void> {
    if (isBusy) {
      return;
    }
    setIsBusy(true);
    try {
      const manifest = await installModule(JSON.parse(await file.text()));
      setModules(await discoverModules());
      setNotice(`${manifest.name} installed.`);
    } catch (error) {
      setNotice(`Could not install module. ${describeError(error)}`);
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Saves the startup choice without interrupting the current game.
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

  return { modules, opened, startup, isBusy, notice, refresh, select, install, changeStartup };
}
