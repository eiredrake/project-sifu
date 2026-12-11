import { faAngleLeft } from '@fortawesome/free-solid-svg-icons/faAngleLeft';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { GameViews } from '../engine/gameViews';
import type { GameModule } from '../engine/gameModule';
import type { ModuleForm } from '../engine/moduleForm';
import { performAction } from '../engine/session';
import { EditButton } from './EditButton';
import { TextPrompt } from './TextPrompt';
import { exportGame, type SavedGame } from './gameSaves';
import { MenuIcon } from './MenuIcon';
import { loadModule } from './moduleStorage';
import type { ModuleLibrary } from './useModuleLibrary';

type Page = 'game' | 'character' | 'map' | 'rename' | 'delete' | 'settings';
type GameMenusProps = {
  readonly library: ModuleLibrary;
  readonly disabled: boolean;
  readonly game: SavedGame;
  readonly setupStatus: string | null;
  readonly onBack: () => void;
  readonly onSettingsSaved?: () => void;
  readonly headingId?: string;
};

export const gameSystemsTitle = 'Available Game Systems';

const labels: Record<Page, string> = {
  game: 'Game',
  character: 'View Character', map: 'View Map', rename: 'Rename Game', delete: 'Delete Game',
  settings: 'Game Settings',
};
const previous: Partial<Record<Page, Page>> = {
  character: 'game',
  map: 'game', rename: 'game', delete: 'game', settings: 'game',
};

/**
 * Downloads a versioned document through the browser.
 * @param name - The suggested filename.
 * @param data - JSON-serializable export data.
 */
function download(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Shows options for one saved game without changing the current playthrough.
 * @param props - Shared library and navigation callbacks.
 * @returns The current menu panel.
 */
export function GameMenus({
  library, disabled, game, setupStatus, onBack, headingId, onSettingsSaved,
}: GameMenusProps): ReactElement {
  const [page, setPage] = useState<Page>('game');
  const [views, setViews] = useState<GameViews>();
  const [gameModule, setGameModule] = useState<GameModule>();
  const [selectedTile, setSelectedTile] = useState<string>();
  const [prompt, setPrompt] = useState<ModuleForm>();
  const [viewError, setViewError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallbackId = useId();
  const titleId = headingId ?? fallbackId;
  const { moduleId } = game;

  useEffect(() => { heading.current?.focus(); }, [page]);
  useEffect(() => {
    if (page !== 'character' && page !== 'map') return;
    let current = true;
    setViews(undefined);
    setViewError('');
    void loadModule(moduleId).then(({ gameModule }) => {
      if (!current) return;
      setGameModule(gameModule);
      setViews(gameModule.gameViews);
      if (!gameModule.gameViews) setViewError('This module does not provide a character or map view.');
    }).catch((error: unknown) => {
      if (current) setViewError(error instanceof Error ? error.message : 'Could not load the game view.');
    });
    return () => { current = false; };
  }, [page, moduleId]);

  let character;
  let view;
  let dataError = '';
  if (views && game) {
    try {
      character = page === 'character' ? views.character(game.snapshot.state) : null;
      view = page === 'map' ? views.map(game.snapshot.state) : character;
    } catch (error) {
      dataError = error instanceof Error ? error.message : 'Could not view the saved data.';
    }
  }

  const tile = view?.grid?.cells.find(({ label }) => label === selectedTile);
  return (
    <section aria-labelledby={titleId} className="game-menu">
      <button type="button" className="menu-back" aria-label="Back" onClick={() => {
        const back = previous[page];
        if (back) setPage(back);
        else onBack();
      }}>
        <MenuIcon definition={faAngleLeft} />
      </button>
      <h2 tabIndex={-1} ref={heading} id={titleId}>{page === 'game' ? game.title : labels[page]}</h2>
      {setupStatus && <p>{setupStatus}</p>}
      <div className="module-list">
        {page === 'game' && (
          <>
            <button type="button" onClick={() => setPage('character')}>View Character</button>
            <button type="button" onClick={() => setPage('map')}>View Map</button>
            <button type="button" onClick={() => setPage('settings')}>Game Settings</button>
            <button type="button" onClick={() => setPage('rename')}>Rename Game</button>
            <button type="button" onClick={() => setPage('delete')}>Delete Game</button>
            <button type="button" onClick={() => download('game.json', exportGame(game))}>
              Export Game
            </button>
          </>
        )}
        {page === 'settings' && <label>
          <input type="checkbox" checked={game.showMap ?? false} disabled={disabled}
            onChange={(event) => {
              if (library.setShowMap(game.id, event.currentTarget.checked)) onSettingsSaved?.();
            }} />
          Show Map
        </label>}
        {page === 'rename' && game && (
          <form className="module-list" onSubmit={(event) => {
            event.preventDefault();
            const title = String(new FormData(event.currentTarget).get('title') ?? '');
            void library.editGame(game, title).then((ok) => { if (ok) setPage('game'); });
          }}>
            <label>Game title <input name="title" defaultValue={game.title} /></label>
            <button type="submit" disabled={disabled}>Save game title</button>
          </form>
        )}
        {page === 'delete' && game && (
          <>
            <p>Delete “{game.title}”? This permanently removes the entire playthrough.</p>
            <button type="button" disabled={disabled} onClick={() => {
              void library.editGame(game).then((ok) => { if (ok) onBack(); });
            }}>Delete entire playthrough</button>
          </>
        )}
        {(page === 'character' || page === 'map') && game && (
          <>
            {(viewError || dataError) && <p role="alert">{viewError || dataError}</p>}
            {page === 'character' && views && !character && !dataError &&
              <p>Character creation is still in progress.</p>}
            {character && (
              <form className="module-list" onSubmit={(event) => {
                event.preventDefault();
                const name = String(new FormData(event.currentTarget).get('name') ?? '');
                void library.renameCharacter(game, name);
              }}>
                <label>Character name <input name="name" key={character.name} defaultValue={character.name} /></label>
                <button type="submit" disabled={disabled}>Save character name</button>
              </form>
            )}
            {view && (
              <>
                {view.grid && (
                  <ul className="module-map" aria-label="Location grid"
                    style={{ '--map-columns': view.grid.columns } as CSSProperties}>
                    {view.grid.cells.map(({ label, description, current, displayName }) => (
                      <li key={label} aria-current={current ? 'location' : undefined}
                        title={displayName ?? description}>
                        <button type="button" className="view-map-cell"
                          aria-label={label + ': ' + (displayName ?? description)}
                          aria-pressed={selectedTile === label} onClick={() => setSelectedTile(label)}>
                          {displayName ?? label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {tile && <p>{tile.label} · {tile.displayName ?? tile.description}{' '}
                  {tile.edit && <EditButton label={tile.edit.phrase} disabled={disabled} onClick={() => {
                    if (!gameModule || !tile.edit) return;
                    try {
                      const result = performAction(game.snapshot.state, tile.edit.id, 'edit', gameModule);
                      const event = result.events.find((event) => event.type === 'formRequested');
                      if (event?.form.presentation === 'prompt') setPrompt(event.form);
                    } catch (error) {
                      setViewError(error instanceof Error ? error.message : 'Could not open the editor.');
                    }
                  }} />}
                </p>}
                {prompt && <TextPrompt form={prompt} disabled={disabled} error={library.notice || undefined}
                  onCancel={() => setPrompt(undefined)} onSave={(data) => {
                    void library.submitViewPrompt(game, prompt.id, Object.fromEntries(
                      [...data].map(([key, value]) => [key, String(value)]),
                    )).then((ok) => { if (ok) setPrompt(undefined); });
                  }} />}
                <dl>{view.fields.map(({ label, value }, index) => (
                  <div key={index}><dt>{label}</dt><dd>{value}</dd></div>
                ))}</dl>
                <button type="button" onClick={() => download(`${page}.json`, {
                  format: `sifu.${page}`, version: 1, moduleId, data: view.data,
                })}>{page === 'character' ? 'Export Character' : 'Export Map'}</button>
              </>
            )}
            <button type="button" onClick={() => download('game.json', exportGame(game))}>
              Export Game
            </button>
          </>
        )}
      </div>
      {library.notice && <p role="status">{library.notice}</p>}
    </section>
  );
}
