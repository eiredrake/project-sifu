import { characterSheetIcon, inventoryIcon, mapIcon } from './gameViewIcons';
import { download } from './download';
import { faAngleLeft } from '@fortawesome/free-solid-svg-icons/faAngleLeft';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { exportGame, moduleNarrationPreferences, type SavedGame } from './gameSaves';
import { MenuIcon } from './MenuIcon';
import type { ModuleLibrary } from './useModuleLibrary';

type Page = 'game' | 'rename' | 'delete' | 'settings';
type GameMenusProps = {
  readonly library: ModuleLibrary;
  readonly disabled: boolean;
  readonly game: SavedGame;
  readonly setupStatus: string | null;
  readonly onBack: () => void;
  readonly runMenuAction?: (action: () => void) => void;
  readonly onOpenGameView: (id: string, kind?: 'sheet' | 'inventory' | 'map') => void;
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
  library, disabled, game, setupStatus, onBack, headingId, onOpenGameView, runMenuAction = (action) => action(),
}: GameMenusProps): ReactElement {
  const [page, setPage] = useState<Page>('game');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallbackId = useId();
  const titleId = headingId ?? fallbackId;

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
              onClick={() => runMenuAction(() => onOpenGameView(game.id))}>
              <MenuIcon definition={characterSheetIcon} />View Character Sheet
            </button>
            <button type="button" aria-haspopup="dialog" disabled={disabled || Boolean(setupStatus)} onClick={() => {
              runMenuAction(() => onOpenGameView(game.id, 'map'));
            }}><MenuIcon definition={mapIcon} />View Map</button>
            <button type="button" aria-haspopup="dialog" disabled={disabled || Boolean(setupStatus)}
              onClick={() => runMenuAction(() => onOpenGameView(game.id, 'inventory'))}>
              <MenuIcon definition={inventoryIcon} />View Inventory
            </button>
            <button type="button" disabled={disabled}
              onClick={() => runMenuAction(() => { void library.exportGameMap(game); })}>
              Export Map
            </button>
            <button type="button" onClick={() => setPage('settings')}>Game Settings</button>
            <button type="button" onClick={() => setPage('rename')}>Rename Game</button>
            <button type="button" onClick={() => setPage('delete')}>Delete Game</button>
            <button type="button" onClick={() => runMenuAction(() => download('game.json', exportGame(game, moduleNarrationPreferences(library.saved, game.moduleId))))}>
              Export Game
            </button>
          </>
        )}
        {page === 'settings' && <>
        <label>
          <input type="checkbox" checked={game.showMap ?? false} disabled={disabled}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              runMenuAction(() => { library.setGameDisplay(game.id, 'showMap', checked); });
            }} />
          Show Map
        </label>
        <label>
          <input type="checkbox" checked={game.showButtonLabels ?? false} disabled={disabled}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              runMenuAction(() => { library.setGameDisplay(game.id, 'showButtonLabels', checked); });
            }} />
          Show button labels
        </label></>}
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
