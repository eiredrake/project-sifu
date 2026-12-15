import { useState } from 'react';

export type DicePreferences = {
  readonly autoRollAdversary: boolean;
  readonly durationSeconds: number;
  readonly playerColor: string;
  readonly adversaryColor: string;
};

export const defaultDicePreferences: DicePreferences = {
  autoRollAdversary: true, durationSeconds: 10, playerColor: '#2e8555', adversaryColor: '#b53a42',
};

type Settings = { global: DicePreferences; modules: Record<string, Partial<DicePreferences>> };
const storageKey = 'sifu.dice-settings';

/** Reads only valid preference values, leaving missing values available for inheritance. */
export function diceOverrides(value: unknown): Partial<DicePreferences> {
  if (typeof value !== 'object' || value === null) return {};
  const data = value as Partial<DicePreferences>;
  const isColor = (color: unknown) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
  return {
    ...(typeof data.autoRollAdversary === 'boolean' ? { autoRollAdversary: data.autoRollAdversary } : {}),
    ...(typeof data.durationSeconds === 'number' && Number.isInteger(data.durationSeconds) &&
      data.durationSeconds >= 1 && data.durationSeconds <= 60 ? { durationSeconds: data.durationSeconds } : {}),
    ...(isColor(data.playerColor) ? { playerColor: data.playerColor } : {}),
    ...(isColor(data.adversaryColor) ? { adversaryColor: data.adversaryColor } : {}),
  };
}

/** Reads app and module preferences from browser storage. */
function readSettings(): Settings {
  try {
    const saved = JSON.parse((typeof window === 'undefined' ? null : window.localStorage.getItem(storageKey)) ?? '{}') as Partial<Settings>;
    return { global: { ...defaultDicePreferences, ...diceOverrides(saved.global) },
      modules: Object.fromEntries(Object.entries(saved.modules ?? {}).map(([id, value]) => [id, diceOverrides(value)])) };
  } catch {
    return { global: defaultDicePreferences, modules: {} };
  }
}

/** Resolves a module's overrides over the global settings. */
export function moduleDicePreferences(settings: Settings, moduleId?: string): DicePreferences {
  return { ...settings.global, ...(moduleId && Object.hasOwn(settings.modules, moduleId)
    ? settings.modules[moduleId] : {}) };
}

/** Initializes a module once from the current global settings. */
export function initializeModuleDice(settings: Settings, moduleId: string): Settings {
  return Object.hasOwn(settings.modules, moduleId) ? settings
    : { ...settings, modules: { ...settings.modules, [moduleId]: { ...settings.global } } };
}

/** Persists shared dice preferences and provides per-module editing. */
export function useDicePreferences() {
  const [settings, setSettings] = useState(readSettings);

  /** Stores the next preferences and refreshes the UI. */
  function save(next: Settings): void {
    if (next === settings) return;
    localStorage.setItem(storageKey, JSON.stringify(next));
    setSettings(next);
  }

  return { settings,
    setGlobal: (changes: Partial<DicePreferences>) =>
      save({ ...settings, global: { ...settings.global, ...diceOverrides(changes) } }),
    setModule: (id: string, changes: Partial<DicePreferences>) =>
      save({ ...settings, modules: { ...settings.modules,
        [id]: { ...settings.modules[id], ...diceOverrides(changes) } } }),
    inherit: (id: string) => save({ ...settings, modules: { ...settings.modules, [id]: {} } }),
    initialize: (id: string) => save(initializeModuleDice(settings, id)),
  };
}

export type DiceSettingsApi = ReturnType<typeof useDicePreferences>;
