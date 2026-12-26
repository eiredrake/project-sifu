import { NarrationDialog } from '../engine/controls/narration/NarrationDialog';
import { moduleNarrationPreferences } from './gameSaves';
import { moduleDicePreferences, useDicePreferences } from './dicePreferences';
import { useState, type ReactElement } from 'react';
import { CharacterSheetDialog } from './CharacterSheetDialog';
import { GameMapDialog } from './GameMapDialog';
import { AppMenu } from './AppMenu';
import { GameHome } from './GameHome';
import { ModuleGame } from './ModuleGame';
import { useModuleLibrary } from './useModuleLibrary';
import { useAudioSettings } from './audioSettings';
import { useTheme } from './theme';

/** Renders the Project Sifu shell and active playthrough. */
export function App(): ReactElement {
  const { appearance, preferences, setPreferences } = useTheme();
  const library = useModuleLibrary();
  const dice = useDicePreferences();
  const [isRolling, setIsRolling] = useState(false);
  const [view, setView] = useState<{ id: string; kind: 'sheet' | 'inventory' | 'map' }>();
  const [selectedId, setSelectedId] = useState<string>();
  const selection = { selectedId, onSelect: setSelectedId };
  const { opened, reader } = library;
  const audio = useAudioSettings(opened?.gameId);
  const active = library.saved.games.find(({ id }) => id === opened?.gameId);
  const gameplay = Boolean(opened && active && active.snapshot.state.currentRoomId !== null);
  const viewGame = library.saved.games.find(({ id }) => id === view?.id);
  const openView = (id: string, kind: 'sheet' | 'inventory' | 'map' = 'sheet') => setView({ id, kind });

  return (
    <>
      <AppMenu
        appearance={appearance}
        preferences={preferences}
        onThemeChange={setPreferences}
        library={library}
        dice={dice}
        audio={audio}
        selection={selection}
        isRolling={isRolling}
        onOpenGameView={openView}
      />
      <main>
        <div className={gameplay ? 'gameplay-header' : undefined}>
          <p className="eyebrow">Solo tabletop RPG Engine</p>
          <h1>Project Sifu</h1>
          <p className="description">A modular roleplaying game for a table of one{gameplay ? '' : '.'}</p>
          {gameplay && opened && <h2 className="gameplay-module-name">{opened.manifest.name}</h2>}
        </div>
        {active && library.notice && <p role="status">{library.notice}</p>}
        {opened && active ? (
          <ModuleGame
            key={active.id}
            initial={active.snapshot}
            audio={audio.service}
            runtime={library.runtime.filter(({ gameId }) => gameId === active.id)}
            onConsumeRuntime={library.consumeRuntime}
            showMap={active.showMap ?? false}
            onSave={library.saveProgress}
            onOpenCharacterSheet={() => openView(active.id)}
            onOpenInventory={() => openView(active.id, 'inventory')}
            showButtonLabels={active.showButtonLabels}
            onStartNewGame={() => { void library.activate(active.moduleId); }}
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
          <GameHome library={library} dice={dice} selection={selection} onOpenGameView={openView} />
        )}
        <div id="dice-tray" aria-hidden="true" />
        {viewGame && view?.kind === 'map' && <GameMapDialog key={'map:' + viewGame.id}
          game={viewGame} library={library} onClose={() => setView(undefined)} />}
        {viewGame && view?.kind !== 'map' && <CharacterSheetDialog
          key={view?.kind + ':' + viewGame.id} game={viewGame} library={library}
          inventoryOnly={view?.kind === 'inventory'} isRolling={isRolling}
          onClose={() => setView(undefined)} />}
        {reader && <NarrationDialog key={reader.id} narration={reader.narration}
          speed={moduleNarrationPreferences(library.saved, reader.moduleId).speed}
          onClose={() => library.closeNarration(reader.id)} />}
      </main>
    </>
  );
}
