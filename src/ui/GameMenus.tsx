import { download } from './download';
import { faAngleLeft } from '@fortawesome/free-solid-svg-icons/faAngleLeft';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { exportGame, type SavedGame } from './gameSaves';
import { MenuIcon } from './MenuIcon';
import { loadModule } from './moduleStorage';
import type { ModuleLibrary } from './useModuleLibrary';

type Page = 'game' | 'rename' | 'delete' | 'settings';
type GameMenusProps = {
  readonly library: ModuleLibrary;
  readonly disabled: boolean;
  readonly game: SavedGame;
  readonly setupStatus: string | null;
  readonly onBack: () => void;
  readonly runMenuAction?: (action: () => void) => void;
  readonly onCharacterSheet: (id: string) => void;
  readonly headingId?: string;
};

export const gameSystemsTitle = 'Available Game Systems';

const labels: Record<Page, string> = {
  game: 'Game',
  rename: 'Rename Game', delete: 'Delete Game',
  settings: 'Game Settings',
};
const previous: Partial<Record<Page, Page>> = {
  rename: 'game', delete: 'game', settings: 'game',
};

/**
 * Shows options for one saved game without changing the current playthrough.
 * @param props - Shared library and navigation callbacks.
 * @returns The current menu panel.
 */
export function GameMenus({
  library, disabled, game, setupStatus, onBack, headingId, onCharacterSheet, runMenuAction = (action) => action(),
}: GameMenusProps): ReactElement {
  const [page, setPage] = useState<Page>('game');
  const [viewError, setViewError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallbackId = useId();
  const titleId = headingId ?? fallbackId;
  const { moduleId } = game;

  useEffect(() => { heading.current?.focus(); }, [page]);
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
            <button type="button" aria-haspopup="dialog"
              onClick={() => runMenuAction(() => onCharacterSheet(game.id))}>
              View Character Sheet
            </button>
            <button type="button" disabled={disabled || Boolean(setupStatus)} onClick={() => {
              runMenuAction(() => { void library.openGameMap(game); });
            }}>View Map</button>
            <button type="button" onClick={() => {
              setViewError('');
              void loadModule(moduleId).then(({ gameModule }) => {
                const map = gameModule.gameViews?.map(game.snapshot.state);
                if (!map) throw new Error('This module does not provide a map view.');
                runMenuAction(() => download('map.json', { format: 'sifu.map', version: 1, moduleId, data: map.data }));
              }).catch((error: unknown) => {
                setViewError(error instanceof Error ? error.message : 'Could not export the map.');
              });
            }}>Export Map</button>
            {viewError && <p role="alert">{viewError}</p>}
            <button type="button" onClick={() => setPage('settings')}>Game Settings</button>
            <button type="button" onClick={() => setPage('rename')}>Rename Game</button>
            <button type="button" onClick={() => setPage('delete')}>Delete Game</button>
            <button type="button" onClick={() => runMenuAction(() => download('game.json', exportGame(game)))}>
              Export Game
            </button>
          </>
        )}
        {page === 'settings' && <label>
          <input type="checkbox" checked={game.showMap ?? false} disabled={disabled}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              runMenuAction(() => { library.setShowMap(game.id, checked); });
            }} />
          Show Map
        </label>}
        {page === 'rename' && game && (
          <form className="module-list" onSubmit={(event) => {
            event.preventDefault();
            const title = String(new FormData(event.currentTarget).get('title') ?? '');
            runMenuAction(() => { void library.editGame(game, title).then((ok) => { if (ok) setPage('game'); }); });
          }}>
            <label>Game title <input name="title" defaultValue={game.title} /></label>
            <button type="submit" disabled={disabled}>Save game title</button>
          </form>
        )}
        {page === 'delete' && game && (
          <>
            <p>Delete “{game.title}”? This permanently removes the entire playthrough.</p>
            <button type="button" disabled={disabled} onClick={() => {
              runMenuAction(() => { void library.editGame(game).then((ok) => { if (ok) onBack(); }); });
            }}>Delete entire playthrough</button>
          </>
        )}
      </div>
      {library.notice && <p role="status">{library.notice}</p>}
    </section>
  );
}
