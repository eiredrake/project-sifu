import { useEffect, useState } from 'react';
import type { Appearance } from '../engine/moduleAppearance';

export const palettes = {
  light: { parchment: 'Parchment', mist: 'Blue Mist' },
  dark: { forest: 'Green & Gold', dusk: 'Indigo Dusk' },
} as const;

export type ThemeMode = Appearance | 'system';
export type ThemePreferences = {
  readonly mode: ThemeMode;
  readonly light: keyof typeof palettes.light;
  readonly dark: keyof typeof palettes.dark;
};

const storageKey = 'sifu.theme';
const systemQuery = '(prefers-color-scheme: dark)';
const defaults: ThemePreferences = { mode: 'dark', light: 'parchment', dark: 'forest' };

/** Reads saved choices and falls back to defaults for unavailable or invalid storage. */
function readPreferences(): ThemePreferences {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const saved = JSON.parse(raw ?? 'null') as Partial<ThemePreferences> | null;
    return {
      mode: saved?.mode === 'system' || saved?.mode === 'light' ? saved.mode : defaults.mode,
      light: saved?.light === 'mist' ? saved.light : defaults.light,
      dark: saved?.dark === 'dusk' ? saved.dark : defaults.dark,
    };
  } catch {
    return defaults;
  }
}

/** Tracks appearance, applies the active palette, and persists player preferences. */
export function useTheme() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [systemIsDark, setSystemIsDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(systemQuery).matches,
  );
  const appearance: Appearance = preferences.mode === 'system'
    ? (systemIsDark ? 'dark' : 'light')
    : preferences.mode;
  const palette = preferences[appearance];

  useEffect(() => {
    const media = window.matchMedia(systemQuery);
    /** Updates the resolved appearance when the device preference changes. */
    function updateSystemAppearance(): void {
      setSystemIsDark(media.matches);
    }

    media.addEventListener('change', updateSystemAppearance);
    updateSystemAppearance();
    return () => media.removeEventListener('change', updateSystemAppearance);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
  }, [palette]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(preferences));
    } catch {
      // The active palette still works when storage is disabled.
    }
  }, [preferences]);

  return { appearance, preferences, setPreferences };
}
