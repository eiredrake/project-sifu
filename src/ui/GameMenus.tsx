import { ItemSummary } from './ItemSummary';
import { Rating } from '../engine/controls/rating/rating';
import { faAngleLeft } from '@fortawesome/free-solid-svg-icons/faAngleLeft';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import type { GameViews } from '../engine/gameViews';
import { CharacterGallery } from './CharacterGallery';
import { EntityProfile } from './EntityProfile';
import { exportGame, type SavedGame } from './gameSaves';
import { MenuIcon } from './MenuIcon';
import { loadModule } from './moduleStorage';
import type { ModuleLibrary } from './useModuleLibrary';

type Page = 'game' | 'character' | 'rename' | 'delete' | 'settings';
type GameMenusProps = {
  readonly library: ModuleLibrary;
  readonly disabled: boolean;
  readonly game: SavedGame;
  readonly setupStatus: string | null;
  readonly onBack: () => void;
  readonly runMenuAction?: (action: () => void) => void;
  readonly headingId?: string;
};

export const gameSystemsTitle = 'Available Game Systems';

const labels: Record<Page, string> = {
  game: 'Game',
  character: 'View Character', rename: 'Rename Game', delete: 'Delete Game',
  settings: 'Game Settings',
};
const previous: Partial<Record<Page, Page>> = {
  character: 'game',
  rename: 'game', delete: 'game', settings: 'game',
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
  library, disabled, game, setupStatus, onBack, headingId, runMenuAction = (action) => action(),
}: GameMenusProps): ReactElement {
  const [page, setPage] = useState<Page>('game');
  const [characterTab, setCharacterTab] = useState<'details' | 'images'>('details');
  const [views, setViews] = useState<GameViews>();
  const [viewError, setViewError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallbackId = useId();
  const titleId = headingId ?? fallbackId;
  const { moduleId } = game;

  useEffect(() => { heading.current?.focus(); }, [page]);
  useEffect(() => {
    if (page !== 'character') return;
    let current = true;
    setViews(undefined);
    setViewError('');
    void loadModule(moduleId).then(({ gameModule }) => {
      if (!current) return;
      setViews(gameModule.gameViews);
      if (!gameModule.gameViews) setViewError('This module does not provide a character or map view.');
    }).catch((error: unknown) => {
      if (current) setViewError(error instanceof Error ? error.message : 'Could not load the game view.');
    });
    return () => { current = false; };
  }, [page, moduleId]);

  let character;
  let dataError = '';
  if (views && game) {
    try {
      character = page === 'character' ? views.character(game.snapshot.state) : null;
    } catch (error) {
      dataError = error instanceof Error ? error.message : 'Could not view the saved data.';
    }
  }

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
        {page === 'character' && game && (
          <>
            {(viewError || dataError) && <p role="alert">{viewError || dataError}</p>}
            {page === 'character' && views && !character && !dataError &&
              <p>Character creation is still in progress.</p>}
            {!character && views?.importCharacter && <label>Import Character
              <input type="file" accept="application/json,.json" disabled={disabled}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) runMenuAction(() => { void library.importCharacterFile(game, file); });
                }} />
            </label>}
            {character && (views?.updateCharacterGallery || views?.updateCharacterImage) && <div className="character-tabs" role="group"
              aria-label="Character Sheet tabs">
              <button type="button" aria-pressed={characterTab === 'details'}
                onClick={() => setCharacterTab('details')}>Details</button>
              <button type="button" aria-pressed={characterTab === 'images'}
                onClick={() => setCharacterTab('images')}>Images</button>
            </div>}
            {character && characterTab === 'images' && <CharacterGallery
              icon={character.icon} image={character.image} images={character.gallery ?? []} disabled={disabled}
              canEditPrimary={Boolean(views?.updateCharacterImage)} canEditGallery={Boolean(views?.updateCharacterGallery)}
              onSave={(target, source) => library.saveCharacterImage(game, target, source)} />}
            {character && characterTab === 'details' && (
              <EntityProfile name={character.name} description={character.description}
                icon={character.icon} image={character.image} iconAlt={character.iconAlt}
                imageAlt={character.imageAlt} imageStyle={character.imageStyle} />
            )}
            {character && characterTab === 'details' && (
              <form className="module-list" onSubmit={(event) => {
                event.preventDefault();
                const name = String(new FormData(event.currentTarget).get('name') ?? '');
                runMenuAction(() => { void library.renameCharacter(game, name); });
              }}>
                <label>Character name <input name="name" key={character.name} defaultValue={character.name} /></label>
                <button type="submit" disabled={disabled}>Save character name</button>
              </form>
            )}
            {character && (
              <>
                {characterTab === 'details' && <dl>{character.fields.map(({ label, value, readOnlyTextbox, rating, items }, index) => (
                  <div key={index} className={rating || items ? 'game-rating-field' : undefined}><dt>{label}</dt><dd>{items ? <ItemSummary summary={value} items={items} /> : rating
                    ? <Rating model={rating} disabled={disabled}
                      onAction={(actionId) => { void library.selectViewAction(game, actionId); }} />
                    : readOnlyTextbox
                    ? <input aria-label={label} value={value} readOnly /> : value}</dd></div>
                ))}</dl>}
                {characterTab === 'details' && character.actions && character.actions.length > 0 &&
                  <details className="module-list">
                    <summary>Inventory actions</summary>
                    {character.actions.map((action) => (
                      <button key={action.id} type="button" disabled={disabled} onClick={() => {
                        if (!action.confirmation || window.confirm(action.confirmation)) {
                          runMenuAction(() => { void library.selectViewAction(game, action.id); });
                        }
                      }}>{action.label}</button>
                    ))}
                  </details>}
                <button type="button" onClick={() => runMenuAction(() => download(`${page}.json`, {
                  format: `sifu.${page}`, version: 1, moduleId, data: character.data,
                }))}>Export Character</button>
              </>
            )}
            <button type="button" onClick={() => runMenuAction(() => download('game.json', exportGame(game)))}>
              Export Game
            </button>
          </>
        )}
      </div>
      {library.notice && <p role="status">{library.notice}</p>}
    </section>
  );
}
