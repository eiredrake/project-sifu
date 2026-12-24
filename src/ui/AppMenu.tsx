import { InstallDialog, useInstallApp } from './InstallDialog';
import type { AudioSettingsApi } from './audioSettings';
import { characterSheetIcon, inventoryIcon, mapIcon, questLogIcon } from './gameViewIcons';
import { UpdateDialog } from './UpdateDialog';
import { MissionJournal } from './MissionJournal';
import { GameLog } from './GameLog';
import { DiceSettings } from './DiceSettings';
import type { DiceSettingsApi } from './dicePreferences';
import { faAnglesLeft } from '@fortawesome/free-solid-svg-icons/faAnglesLeft';
import { faBars } from '@fortawesome/free-solid-svg-icons/faBars';
import { faGear } from '@fortawesome/free-solid-svg-icons/faGear';
import { faRightLeft } from '@fortawesome/free-solid-svg-icons/faRightLeft';
import { faStore } from '@fortawesome/free-solid-svg-icons/faStore';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Appearance } from '../engine/moduleAppearance';
import { MenuIcon } from './MenuIcon';
import { GameHome, type GamePickerSelection } from './GameHome';
import { ModuleStore } from './ModuleStore';
import type { ModuleLibrary } from './useModuleLibrary';
import type { StartupChoice } from './moduleStartup';
import { palettes, type AppPreferences } from './theme';

const entries = [
  { id: 'modules', title: 'Game Systems', description: 'Browse installed systems and their games.', icon: faRightLeft },
  { id: 'store', title: 'Module Store', description: 'Find new game modules.', icon: faStore },
  { id: 'settings', title: 'Settings', description: 'Change application wide settings.', icon: faGear },
] as const;

type View = 'menu' | typeof entries[number]['id'];

type AppMenuProps = {
  readonly preferences: AppPreferences;
  readonly appearance: Appearance;
  readonly onThemeChange: (preferences: AppPreferences) => void;
  readonly library: ModuleLibrary;
  readonly dice: DiceSettingsApi;
  readonly audio: AudioSettingsApi;
  readonly isRolling: boolean;
  readonly selection: GamePickerSelection;
  readonly onOpenGameView: (id: string, kind?: 'sheet' | 'inventory' | 'map') => void;
};

/**
 * Renders the keyboard-accessible menu disclosure and its related panels.
 * @param props - Current theme, startup setting, and module controls.
 * @returns The header containing the menu.
 */
export function AppMenu(props: AppMenuProps): ReactElement {
  const {
    preferences, appearance, onThemeChange, library, isRolling, selection, dice, audio, onOpenGameView,
  } = props;
  const { startup } = library;
  const missingStartup = startup.startsWith('module:') &&
    !library.modules.some((module) => startup === 'module:' + module.id);
  const install = useInstallApp();
  const [showInstall, setShowInstall] = useState(false);
  const [showUpdates, setShowUpdates] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const [showGameLog, setShowGameLog] = useState(false);
  const active = library.saved.games.find(({ id }) => id === library.opened?.gameId);
  const [view, setView] = useState<View | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const firstEntry = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = entries.find((entry) => entry.id === view);

  useEffect(() => {
    if (!view) {
      return;
    }

    if (view === 'menu') {
      firstEntry.current?.focus();
    } else {
      heading.current?.focus();
    }

    /**
     * Closes the disclosure from anywhere in the page and restores toggle focus.
     * @param event - The keyboard event.
     */
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setView(null);
        toggle.current?.focus();
      }
    }

    function closeOnOutsidePress(event: PointerEvent): void {
      if (event.target instanceof Node && !panel.current?.contains(event.target) &&
          !toggle.current?.contains(event.target)) setView(null);
    }
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutsidePress, true);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutsidePress, true);
    };
  }, [view]);

  /** Dismisses the menu before invoking a terminal action. */
  function runAction(action: () => void): void {
    setView(null);
    toggle.current?.focus();
    action();
  }

  return (
    <header className="app-header">
      <button
        className="menu-toggle"
        ref={toggle}
        type="button"
        aria-expanded={view !== null}
        aria-controls="sifu-menu"
        onClick={() => {
          if (view) {
            setView(null);
            toggle.current?.focus();
          } else {
            setView('menu');
          }
        }}
      >
        <MenuIcon definition={faBars} />
        Menu
      </button>
      <div ref={panel} className="menu-panel" id="sifu-menu" hidden={view === null}>
        {view === 'menu' && (
          <nav aria-label="Project Sifu menu">
            {!install.installed && <button type="button" className="menu-entry" aria-haspopup="dialog"
              onClick={() => runAction(() => setShowInstall(true))}>Install App</button>}
            <button type="button" className="menu-entry" aria-haspopup="dialog"
              onClick={() => runAction(() => setShowUpdates(true))}>Check for Updates</button>
            {entries.map((entry) => (
              <button
                type="button"
                className="menu-entry"
                ref={entry.id === 'modules' ? firstEntry : undefined}
                key={entry.id}
                onClick={() => {
                  setView(entry.id);
                  if (entry.id === 'modules') {
                    void library.refresh();
                  }
                }}
              >
                <MenuIcon definition={entry.icon} />
                <span><strong>{entry.title}</strong><small>{entry.description}</small></span>
              </button>
            ))}
            {active && <button type="button" className="menu-entry" aria-haspopup="dialog"
              onClick={() => runAction(() => onOpenGameView(active.id))}>
              <MenuIcon definition={characterSheetIcon} />View Character Sheet
            </button>}
            {active && <button type="button" className="menu-entry" aria-haspopup="dialog"
              onClick={() => runAction(() => onOpenGameView(active.id, 'map'))}>
              <MenuIcon definition={mapIcon} />View Map
            </button>}
            {active && <button type="button" className="menu-entry" aria-haspopup="dialog"
              onClick={() => runAction(() => onOpenGameView(active.id, 'inventory'))}>
              <MenuIcon definition={inventoryIcon} />View Inventory
            </button>}
            {active && <button type="button" className="menu-entry" aria-haspopup="dialog"
              onClick={() => runAction(() => setShowGameLog(true))}>
              View Game Log
            </button>}
            {active && library.opened?.gameModule.achievements && <button type="button" className="menu-entry"
              aria-haspopup="dialog" onClick={() => runAction(() => library.showAchievements(active.id))}>
              {library.opened.gameModule.achievements.title ?? 'Achievements'}
            </button>}
            {active && library.opened?.gameModule.missions && <button type="button" className="menu-entry"
              aria-haspopup="dialog" onClick={() => runAction(() => setShowMissions(true))}>
              <MenuIcon definition={questLogIcon} />Quest Log
            </button>}
          </nav>
        )}
        {page && (
          <section aria-labelledby="menu-panel-title">
            <button type="button" className="menu-back" aria-label="Back to menu"
              onClick={() => setView('menu')}>
              <MenuIcon definition={faAnglesLeft} />
            </button>
            {view !== 'modules' && <h2 id="menu-panel-title" tabIndex={-1} ref={heading}>{page.title}</h2>}
            {view === 'modules' && (
              <GameHome library={library} dice={dice} selection={selection} isRolling={isRolling}
                headingId="menu-panel-title" headingRef={heading} runMenuAction={runAction} onOpenGameView={onOpenGameView} />
            )}
            {view === 'store' && <ModuleStore library={library} runMenuAction={runAction} />}
            {view === 'settings' && (
              <fieldset className="theme-settings">
                <legend>Theme</legend>
                <label>
                  Appearance
                  <select value={preferences.mode} onChange={(event) => {
                    const mode = event.target.value;
                    if (mode === 'system' || mode === 'light' || mode === 'dark') {
                      onThemeChange({ ...preferences, mode });
                    }
                  }}>
                    <option value="system">System</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </label>
                <label>
                  Light palette
                  <select value={preferences.light} onChange={(event) => {
                    const light = event.target.value;
                    if (light === 'parchment' || light === 'mist') {
                      onThemeChange({ ...preferences, light });
                    }
                  }}>
                    {Object.entries(palettes.light).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Dark palette
                  <select value={preferences.dark} onChange={(event) => {
                    const dark = event.target.value;
                    if (dark === 'forest' || dark === 'dusk') {
                      onThemeChange({ ...preferences, dark });
                    }
                  }}>
                    {Object.entries(palettes.dark).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <small aria-live="polite">Showing {appearance === 'light'
                  ? palettes.light[preferences.light]
                  : palettes.dark[preferences.dark]}</small>
              </fieldset>
            )}
            {view === 'settings' && (
              <fieldset className="theme-settings">
                <legend>Modules</legend>
                <label>
                  Measurements
                  <select value={preferences.measurements} onChange={(event) => {
                    const measurements = event.target.value;
                    if (measurements === 'us' || measurements === 'metric') {
                      onThemeChange({ ...preferences, measurements });
                    }
                  }}>
                    <option value="us">US customary (feet, miles, inches)</option>
                    <option value="metric">Metric (meters, kilometers, centimeters)</option>
                  </select>
                </label>
                <label>
                  Temperature
                  <select value={preferences.temperature} onChange={(event) => {
                    const temperature = event.target.value;
                    if (temperature === 'fahrenheit' || temperature === 'celsius') {
                      onThemeChange({ ...preferences, temperature });
                    }
                  }}>
                    <option value="fahrenheit">Fahrenheit (°F)</option>
                    <option value="celsius">Celsius (°C)</option>
                  </select>
                </label>
                <label>
                  Startup module
                  <select
                    value={startup}
                    onChange={(event) => {
                      const choice = event.target.value;
                      if (choice === 'last-used' || choice === 'picker' ||
                          library.modules.some((module) => choice === 'module:' + module.id)) {
                        library.changeStartup(choice as StartupChoice);
                      }
                    }}
                  >
                    <option value="last-used">Last used</option>
                    <option value="picker">Show module picker</option>
                    {missingStartup && <option value={startup} disabled>Unavailable module</option>}
                    {library.modules.map(({ id, name }) => (
                      <option key={id} value={'module:' + id}>{name}</option>
                    ))}
                  </select>
                </label>
              </fieldset>
            )}
            {view === 'settings' && <DiceSettings api={dice} />}
            {view === 'settings' && <fieldset className="theme-settings">
              <legend>Audio</legend>
              <label>Master volume
                <input type="range" min={0} max={100} value={Math.round(audio.settings.volume * 100)}
                  onChange={(event) => audio.setSettings({ ...audio.settings, volume: Number(event.target.value) / 100 })} />
              </label>
              <label><input type="checkbox" checked={audio.settings.muted}
                onChange={(event) => audio.setSettings({ ...audio.settings, muted: event.target.checked })} /> Mute</label>
              <button type="button" onClick={() => runAction(() => audio.service.stopAll())}>Stop audio</button>
            </fieldset>}
            {view === 'settings' && <p><a href="/font-awesome-free-license.txt" onClick={() => runAction(() => {})}>Icon license</a></p>}
          </section>
        )}
      </div>
      {showMissions && active && <MissionJournal
        missions={library.opened?.gameModule.missions?.(active.snapshot.state) ?? []}
        disabled={library.isBusy || isRolling} notice={library.notice}
        onAction={(id, notify) => { void library.selectViewAction(active, id, undefined, notify); }}
        onClose={() => setShowMissions(false)} />}
      {showGameLog && active && <GameLog key={active.id}
        entries={library.opened?.gameModule.gameLog?.(active.snapshot.state) ?? []}
        onClose={() => setShowGameLog(false)} />}
      {showInstall && <InstallDialog install={install} onClose={() => setShowInstall(false)} />}
      {showUpdates && <UpdateDialog gameplayBusy={isRolling || library.isBusy} moduleNames={library.modules}
        onClose={() => setShowUpdates(false)} />}
    </header>
  );
}
