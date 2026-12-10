import { useState, type ReactElement } from 'react';
import { AppMenu } from './AppMenu';
import { ModuleGame } from './ModuleGame';
import { ModulePicker } from './ModulePicker';
import { useModuleLibrary } from './useModuleLibrary';
import { useTheme } from './theme';

/** Renders the Project Sifu shell and the active module's game. */
export function App(): ReactElement {
  const { appearance, preferences, setPreferences } = useTheme();
  const library = useModuleLibrary();
  const [isRolling, setIsRolling] = useState(false);
  const { opened, notice } = library;
  const picker = {
    modules: library.modules,
    activeId: opened?.manifest.id ?? null,
    isBusy: library.isBusy || isRolling,
    onSelect: (id: string) => { void library.select(id); },
    onInstall: (file: File) => { void library.install(file); },
  };

  return (
    <>
      <AppMenu
        appearance={appearance}
        preferences={preferences}
        onThemeChange={setPreferences}
        picker={picker}
        startup={library.startup}
        onStartupChange={library.changeStartup}
        onRefreshModules={() => { void library.refresh(); }}
      />
      <main>
        <p className="eyebrow">Solo tabletop RPG Engine</p>
        <h1>Project Sifu</h1>
        <p className="description">A modular roleplaying game for a table of one.</p>
        {notice && <p role="status">{notice}</p>}
        {opened ? (
          <ModuleGame
            key={opened.manifest.id}
            initial={opened.initial}
            gameModule={opened.gameModule}
            appearance={appearance}
            disabled={library.isBusy}
            onRollingChange={setIsRolling}
          />
        ) : (
          <section aria-labelledby="startup-picker-title">
            <h2 id="startup-picker-title">Choose a module</h2>
            {library.isBusy && <p role="status">Loading modules…</p>}
            <ModulePicker {...picker} />
          </section>
        )}
        <div id="dice-tray" aria-hidden="true" />
      </main>
    </>
  );
}
