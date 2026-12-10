import { faBars } from '@fortawesome/free-solid-svg-icons/faBars';
import { faGear } from '@fortawesome/free-solid-svg-icons/faGear';
import { faRightLeft } from '@fortawesome/free-solid-svg-icons/faRightLeft';
import { faStore } from '@fortawesome/free-solid-svg-icons/faStore';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Appearance } from '../engine/moduleAppearance';
import { ModulePicker, type ModulePickerProps } from './ModulePicker';
import type { StartupChoice } from './moduleStartup';
import { palettes, type ThemePreferences } from './theme';

const entries = [
  { id: 'modules', title: 'Switch Module', description: 'Manage the active game module.', icon: faRightLeft },
  { id: 'store', title: 'Module Store', description: 'Find new game modules.', icon: faStore },
  { id: 'settings', title: 'Settings', description: 'Change the app appearance.', icon: faGear },
] as const;

type View = 'menu' | typeof entries[number]['id'];

type AppMenuProps = {
  readonly preferences: ThemePreferences;
  readonly appearance: Appearance;
  readonly onThemeChange: (preferences: ThemePreferences) => void;
  readonly picker: ModulePickerProps;
  readonly startup: StartupChoice;
  readonly onStartupChange: (choice: StartupChoice) => void;
  readonly onRefreshModules: () => void;
};

/**
 * Draws the locally bundled glyph as a decorative icon.
 * @param props - The Font Awesome Solid icon definition to draw.
 * @returns An SVG hidden from assistive technology.
 */
function MenuIcon({ definition }: { definition: typeof faBars }): ReactElement {
  const [width, height, , , paths] = definition.icon;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} focusable="false">
      {(typeof paths === 'string' ? [paths] : paths).map((path) => <path key={path} d={path} />)}
    </svg>
  );
}

/**
 * Renders the keyboard-accessible menu disclosure and its related panels.
 * @param props - Current theme, startup setting, and module controls.
 * @returns The header containing the menu.
 */
export function AppMenu(props: AppMenuProps): ReactElement {
  const {
    preferences, appearance, onThemeChange, picker, startup, onStartupChange, onRefreshModules,
  } = props;
  const missingStartup = startup.startsWith('module:') &&
    !picker.modules.some((module) => startup === 'module:' + module.id);
  const [view, setView] = useState<View | null>(null);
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
      if (event.key === 'Escape') {
        event.preventDefault();
        setView(null);
        toggle.current?.focus();
      }
    }

    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [view]);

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
      <div className="menu-panel" id="sifu-menu" hidden={view === null}>
        {view === 'menu' && (
          <nav aria-label="Project Sifu menu">
            {entries.map((entry) => (
              <button
                type="button"
                className="menu-entry"
                ref={entry.id === 'modules' ? firstEntry : undefined}
                key={entry.id}
                onClick={() => {
                  setView(entry.id);
                  if (entry.id === 'modules') {
                    onRefreshModules();
                  }
                }}
              >
                <MenuIcon definition={entry.icon} />
                <span><strong>{entry.title}</strong><small>{entry.description}</small></span>
              </button>
            ))}
          </nav>
        )}
        {page && (
          <section aria-labelledby="menu-panel-title">
            <button type="button" onClick={() => setView('menu')}>Back to menu</button>
            <h2 id="menu-panel-title" tabIndex={-1} ref={heading}>{page.title}</h2>
            {view === 'modules' && <ModulePicker {...picker} />}
            {view === 'store' && <p>The Module Store is coming in a future release.</p>}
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
                  Startup module
                  <select
                    value={startup}
                    onChange={(event) => {
                      const choice = event.target.value;
                      if (choice === 'last-used' || choice === 'picker' ||
                          picker.modules.some((module) => choice === 'module:' + module.id)) {
                        onStartupChange(choice as StartupChoice);
                      }
                    }}
                  >
                    <option value="last-used">Last used</option>
                    <option value="picker">Show module picker</option>
                    {missingStartup && <option value={startup} disabled>Unavailable module</option>}
                    {picker.modules.map(({ id, name }) => (
                      <option key={id} value={'module:' + id}>{name}</option>
                    ))}
                  </select>
                </label>
              </fieldset>
            )}
            {view === 'settings' && <p><a href="/font-awesome-free-license.txt">Icon license</a></p>}
          </section>
        )}
      </div>
    </header>
  );
}
