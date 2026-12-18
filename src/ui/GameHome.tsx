import { faAngleLeft } from '@fortawesome/free-solid-svg-icons/faAngleLeft';
import { moduleNarrationPreferences } from './gameSaves';
import { maximumNarrationSpeed, minimumNarrationSpeed } from './narrationPreferences';
import { DiceSettings } from './DiceSettings';
import type { DiceSettingsApi } from './dicePreferences';
import { faExclamation } from '@fortawesome/free-solid-svg-icons/faExclamation';
import { faGear } from '@fortawesome/free-solid-svg-icons/faGear';
import { useEffect, useId, useRef, useState, type ReactElement, type Ref } from 'react';
import type { GameModule } from '../engine/gameModule';
import type { SavedGame } from './gameSaves';
import { GameMenus, gameSystemsTitle } from './GameMenus';
import { MenuIcon } from './MenuIcon';
import { loadModule } from './moduleStorage';
import { defaultModuleId } from './moduleDefaults';
import type { ModuleLibrary } from './useModuleLibrary';

export type GamePickerSelection = {
  readonly selectedId?: string;
  readonly onSelect: (id: string) => void;
};

type GameHomeProps = {
  readonly library: ModuleLibrary;
  readonly dice: DiceSettingsApi;
  readonly selection: GamePickerSelection;
  readonly isRolling?: boolean;
  readonly runMenuAction?: (action: () => void) => void;
  readonly onOpenGameView: (id: string, kind?: 'sheet' | 'inventory' | 'map') => void;
  readonly headingId?: string;
  readonly headingRef?: Ref<HTMLHeadingElement>;
};

/**
 * Shows installed systems and shortcuts to the selected system's playthroughs.
 * @param props - The installed systems, saved games, and gameplay controls.
 * @returns The home screen controls.
 */
export function GameHome({
  library, dice, selection, isRolling, runMenuAction, onOpenGameView, headingId, headingRef,
}: GameHomeProps): ReactElement {
  const idPrefix = useId();
  const [settingsId, setSettingsId] = useState<string>();
  const settingsHeading = useRef<HTMLHeadingElement>(null);
  const returnToSettingsButton = useRef<string | undefined>(undefined);
  const settingsButtons = useRef(new Map<string, HTMLButtonElement>());
  const settingsModule = library.modules.find(({ id }) => id === settingsId);
  useEffect(() => {
    if (settingsId) settingsHeading.current?.focus();
    else if (returnToSettingsButton.current) {
      settingsButtons.current.get(returnToSettingsButton.current)?.focus();
      returnToSettingsButton.current = undefined;
    }
  }, [settingsId]);

  const [optionsId, setOptionsId] = useState<string>();
  const [loaded, setLoaded] = useState<{ id: string; gameModule: GameModule }>();
  const systemsTitleId = headingId ?? idPrefix + '-systems';
  const gamesTitleId = idPrefix + '-games';
  const preferredId = selection.selectedId ?? library.opened?.manifest.id ?? library.startupModule;
  const selected = library.modules.find(({ id }) => id === preferredId) ??
    library.modules.find(({ id }) => id === defaultModuleId) ?? library.modules[0];
  const games = selected
    ? library.saved.games.filter((game) => game.moduleId === selected.id)
    : [];

  const disabled = Boolean(library.isBusy || isRolling);
  const options = games.find(({ id }) => id === optionsId);
  const active = library.opened;
  const activeModule = active && active.manifest.id === selected?.id ? active.gameModule : undefined;
  const selectedId = selected?.id;
  const gameModule = activeModule ?? (loaded?.id === selectedId ? loaded?.gameModule : undefined);

  useEffect(() => {
    if (!selectedId || activeModule) return;
    let isCurrent = true;
    void loadModule(selectedId).then(({ gameModule: installed }) => {
      if (isCurrent) setLoaded({ id: selectedId, gameModule: installed });
    }).catch(() => {
      if (isCurrent) setLoaded(undefined);
    });
    return () => { isCurrent = false; };
  }, [selectedId, activeModule]);

  /**
   * Gets the module's explanation of incomplete setup for a stored snapshot.
   * @param game - The game whose progress is shown.
   * @returns A warning, when the system identifies an incomplete step.
   */
  function getSetupStatus(game: SavedGame): string | null {
    try {
      return gameModule?.setupStatus?.(game.snapshot.state) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Opens a playthrough and dismisses the picker when requested.
   * @param moduleId - The selected system.
   * @param gameId - A saved game, or omitted to create a new game.
   */
  function play(moduleId: string, gameId?: string): void {
    (runMenuAction ?? ((action) => action()))(() => {
      if (!gameId || gameId !== library.opened?.gameId) void library.activate(moduleId, gameId);
    });
  }

  if (settingsModule) {
    const narration = moduleNarrationPreferences(library.saved, settingsModule.id);
    return <section className="game-home" aria-labelledby={systemsTitleId}>
      <button type="button" className="menu-back" aria-label="Back to available game systems"
        onClick={() => setSettingsId(undefined)}><MenuIcon definition={faAngleLeft} /></button>
      <h2 id={systemsTitleId} ref={settingsHeading} tabIndex={-1}>{settingsModule.name} Settings</h2>
      <DiceSettings api={dice} moduleId={settingsModule.id} runMenuAction={runMenuAction} />
      <fieldset className="theme-settings">
        <legend>Narration</legend>
        <label>Narration scroll speed
          <input type="range" min={minimumNarrationSpeed} max={maximumNarrationSpeed}
            value={narration.speed} aria-valuetext={narration.speed + ' pixels per second'}
            onChange={(event) => library.changeNarration(settingsModule.id,
              { speed: event.currentTarget.valueAsNumber })} />
          <output>{narration.speed} px/s</output>
        </label>
        <label><input type="checkbox" checked={narration.showIntroduction}
          onChange={(event) => library.changeNarration(settingsModule.id,
            { showIntroduction: event.currentTarget.checked })} /> Show introduction narration</label>
      </fieldset>
    </section>;
  }

  if (options) {
    return <GameMenus key={options.id} library={library} disabled={disabled} game={options}
      runMenuAction={runMenuAction} onOpenGameView={onOpenGameView}
      setupStatus={getSetupStatus(options)} headingId={headingId}
      onBack={() => setOptionsId(undefined)} />;
  }

  return (
    <div className="game-home">
      {library.notice && <p role="status">{library.notice}</p>}
      <section aria-labelledby={systemsTitleId}>
        <h2 id={systemsTitleId} tabIndex={-1} ref={headingRef}>{gameSystemsTitle}</h2>
        {library.modules.length === 0 && <p>No installed game systems.</p>}
        <div className="module-list home-scroll-list" role="group" aria-label="Game systems">
          {library.modules.map(({ id, name }) => (
            <div key={id} className="saved-game-row">
              <button type="button" aria-pressed={selected?.id === id}
                disabled={disabled} onClick={() => selection.onSelect(id)}>
                {selected?.id === id && <span aria-hidden="true">{'\u{1F4A1}'}{' '}</span>}{name}
              </button>
              <button type="button" className="menu-back" aria-label={name + ' Settings'}
                ref={(element) => {
                  if (element) settingsButtons.current.set(id, element);
                  else settingsButtons.current.delete(id);
                }} disabled={disabled} onClick={() => {
                  returnToSettingsButton.current = id;
                  setSettingsId(id);
                }}><MenuIcon definition={faGear} /></button>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby={gamesTitleId}>
        <h2 id={gamesTitleId}>Existing Games</h2>
        {selected && (
          <>
            {games.length > 0 && (
              <div className="module-list home-scroll-list" role="group" aria-label="Saved games">
                {games.map((game) => {
                  const setup = getSetupStatus(game);
                  const descriptionId = idPrefix + '-setup-' + game.id;
                  return (
                    <div key={game.id} className="saved-game-row">
                      <button type="button" disabled={disabled}
                        aria-describedby={setup ? descriptionId : undefined}
                        onClick={() => play(game.moduleId, game.id)}>
                        {setup && <span className="game-setup-icon" title={setup}>
                          <MenuIcon definition={faExclamation} />
                        </span>}
                        {library.opened?.gameId === game.id &&
                          <span aria-label="Active">{'\u{1F4A1} '}</span>}
                        {game.title}
                      </button>
                      <button type="button" className="menu-back" aria-label={'Options for ' + game.title}
                        aria-describedby={setup ? descriptionId : undefined}
                        onClick={() => setOptionsId(game.id)}>
                        <MenuIcon definition={faGear} />
                      </button>
                      {setup && <span className="game-setup-description" id={descriptionId}
                        role="tooltip">{setup}</span>}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="module-list">
              <button type="button" disabled={disabled}
                onClick={() => { play(selected.id); }}>
                Create New Game
              </button>
              <label className="package-input">
                Load Existing Game
                <input type="file" accept=".json,application/json" disabled={disabled}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) (runMenuAction ?? ((action) => action()))(() => {
                      void library.loadGameFile(selected.id, file);
                    });
                  }} />
              </label>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
