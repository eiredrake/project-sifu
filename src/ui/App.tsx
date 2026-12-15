import { moduleDicePreferences, useDicePreferences } from './dicePreferences';
import { useState, type ReactElement } from 'react';
import { AppMenu } from './AppMenu';
import { GameHome } from './GameHome';
import { ModuleGame } from './ModuleGame';
import { useModuleLibrary } from './useModuleLibrary';
import { useTheme } from './theme';

/** Renders the Project Sifu shell and active playthrough. */
export function App(): ReactElement {
  const { appearance, preferences, setPreferences } = useTheme();
  const library = useModuleLibrary();
  const dice = useDicePreferences();
  const [isRolling, setIsRolling] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const selection = { selectedId, onSelect: setSelectedId };
  const { opened } = library;
  const active = library.saved.games.find(({ id }) => id === opened?.gameId);

  return (
    <>
      <AppMenu
        appearance={appearance}
        preferences={preferences}
        onThemeChange={setPreferences}
        library={library}
        dice={dice}
        selection={selection}
        isRolling={isRolling}
      />
      <main>
        <p className="eyebrow">Solo tabletop RPG Engine</p>
        <h1>Project Sifu</h1>
        <p className="description">A modular roleplaying game for a table of one.</p>
        {active && library.notice && <p role="status">{library.notice}</p>}
        {opened && active ? (
          <ModuleGame
            key={active.id}
            initial={active.snapshot}
            showMap={active.showMap ?? false}
            mapRequest={library.mapRequest?.gameId === active.id ? library.mapRequest.sequence : undefined}
            onSave={library.saveProgress}
            dicePreferences={moduleDicePreferences(dice.settings, active.moduleId)}
            onCharacterCreated={() => dice.initialize(active.moduleId)}
            onSaveCharacterImage={(target, source) => library.saveCharacterImage(active, target, source)}
            gameModule={opened.gameModule}
            appearance={appearance}
            preferences={preferences}
            disabled={library.isBusy}
            onRollingChange={setIsRolling}
          />
        ) : library.isInitializing ? (
          <p role="status">Checking for a saved game...</p>
        ) : (
          <GameHome library={library} dice={dice} selection={selection} />
        )}
        <div id="dice-tray" aria-hidden="true" />
      </main>
    </>
  );
}
