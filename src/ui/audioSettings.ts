import { useEffect, useState } from 'react';
import { AudioService } from '../engine/audio/audioService';

const storageKey = 'sifu.audio.settings';
const defaults = { volume: 0.65, muted: false };

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (saved && typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1 &&
        typeof saved.muted === 'boolean') return { volume: saved.volume as number, muted: saved.muted as boolean };
  } catch { /* Use the default if storage is unavailable. */ }
  return defaults;
}

/** Applies persistent master settings and releases audio when the active game changes. */
export function useAudioSettings(gameId: string | undefined) {
  const [service] = useState(() => new AudioService());
  const [settings, setSettings] = useState(readSettings);
  useEffect(() => {
    service.setMaster(settings.volume, settings.muted);
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Settings remain in memory. */ }
  }, [service, settings]);
  useEffect(() => {
    if (!gameId) return;
    const retry = () => service.retryBlocked();
    window.addEventListener('click', retry, true);
    window.addEventListener('keydown', retry, true);
    return () => {
      window.removeEventListener('click', retry, true);
      window.removeEventListener('keydown', retry, true);
      service.stopAll();
    };
  }, [gameId, service]);
  return { service, settings, setSettings };
}

export type AudioSettingsApi = ReturnType<typeof useAudioSettings>;
