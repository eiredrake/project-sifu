import type { GameModule } from './gameModule';

/** The appearance resolved by the host application. */
export type Appearance = 'light' | 'dark';

/** Colors for module-authored content. The host must scope them to that content. */
export type ModuleColors = {
  readonly surface?: string;
  readonly text?: string;
  readonly accent?: string;
};

/**
 * Asks the active module for colors for the resolved appearance.
 * @param gameModule - The active module, or null when no module is loaded.
 * @param appearance - The resolved light or dark appearance.
 * @returns A fresh set of scoped colors. Only six-digit hex colors are accepted.
 * @throws {TypeError} If appearance is invalid.
 */
export function getModuleColors(
  gameModule: GameModule | null,
  appearance: Appearance,
): ModuleColors {
  if (appearance !== 'light' && appearance !== 'dark') {
    throw new TypeError('appearance must be light or dark.');
  }

  const requests = gameModule?.handleRequest?.({ type: 'appearanceChanged', appearance }) ?? [];
  const colors: Partial<Record<keyof ModuleColors, string>> = {};
  for (const request of requests) {
    if (request.type !== 'setContentColors') {
      continue;
    }

    for (const token of ['surface', 'text', 'accent'] as const) {
      const value = request.colors?.[token];
      if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) {
        colors[token] = value;
      }
    }
  }

  return colors;
}
