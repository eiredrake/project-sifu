import { defaultModuleId, retiredDemoId } from './moduleDefaults';

export type StartupChoice = 'last-used' | 'picker' | `module:${string}`;

const startupKey = 'sifu.startupModule';
const lastUsedKey = 'sifu.lastModule';

/** Reads a startup preference and defaults to the last successfully opened module. */
export function readStartupChoice(): StartupChoice {
  try {
    const choice = window.localStorage.getItem(startupKey);
    if (choice === 'picker' || choice?.startsWith('module:')) {
      return choice as StartupChoice;
    }
  } catch {
    // The picker remains available when browser preference storage is unavailable.
  }
  return 'last-used';
}

/**
 * Saves the player's startup preference.
 * @param choice - Last used, picker, or a specific installed module ID.
 */
export function saveStartupChoice(choice: StartupChoice): void {
  window.localStorage.setItem(startupKey, choice);
}

/**
 * Resolves the startup target, defaulting to Neighborhood Watch when appropriate.
 * @param choice - The player's startup preference.
 * @param installedIds - The IDs currently offered by discovery.
 * @returns The target ID, or null when the player requests the picker.
 */
export function getStartupTarget(
  choice: StartupChoice,
  installedIds: readonly string[],
): string | null {
  if (choice === 'picker') {
    return null;
  }

  let id: string | null = null;
  if (choice.startsWith('module:')) {
    id = choice.slice('module:'.length);
  } else {
    try {
      id = window.localStorage.getItem(lastUsedKey);
    } catch {
      // A browser without preference storage still opens the default module.
    }
  }
  if (id === null || (id === retiredDemoId && !installedIds.includes(id))) {
    return defaultModuleId;
  }
  return id;
}

/**
 * Remembers a module after its entry point and session both open successfully.
 * @param id - The successfully opened module ID.
 */
export function rememberModule(id: string): void {
  window.localStorage.setItem(lastUsedKey, id);
}
