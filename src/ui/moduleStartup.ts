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
 * Resolves the preferred startup target without guessing a module ID.
 * @param choice - The player's startup preference.
 * @returns The target ID, or null when a picker is required.
 */
export function getStartupTarget(choice: StartupChoice): string | null {
  if (choice === 'picker') {
    return null;
  }
  if (choice.startsWith('module:')) {
    return choice.slice('module:'.length);
  }
  try {
    return window.localStorage.getItem(lastUsedKey);
  } catch {
    return null;
  }
}

/**
 * Remembers a module after its entry point and session both open successfully.
 * @param id - The successfully opened module ID.
 */
export function rememberModule(id: string): void {
  window.localStorage.setItem(lastUsedKey, id);
}
