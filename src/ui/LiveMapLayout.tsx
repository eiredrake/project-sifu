import { useRef, useState, type ReactNode } from 'react';
import type { GameView } from '../engine/gameViews';
import { MapGrid } from '../engine/controls/mapgrid/mapgrid';
import { EditButton } from './EditButton';

/** Presents gameplay and its optional live map, keeping the setup map separate. */
export function LiveMapLayout({ view, showMapControls, children, disabled, onEdit }: {
  view?: GameView; showMapControls: boolean; children: (showMap: () => void) => ReactNode; disabled: boolean; onEdit: (id: string) => void;
}) {
  const [panel, setPanel] = useState<'game' | 'map'>('game');
  const [pinned, setPinned] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const map = view?.liveMap;

  /** Shows the live map alongside gameplay on wide screens. */
  function showMap(): void {
    if (window.matchMedia('(min-width: 48rem)').matches) {
      setPinned(!pinned);
      setPanel('game');
    } else {
      setPanel('map');
    }
  }

  return <div className="live-map-layout" data-panel={map ? panel : 'game'}
    data-pinned={Boolean(map && pinned)} onTouchStart={(event) => {
      swipe.current = null;
      if (!map || (!showMapControls && panel === 'game' && !pinned) || event.touches.length !== 1 ||
          window.matchMedia('(min-width: 48rem)').matches) return;
      const viewport = event.target instanceof Element
        ? event.target.closest('.shared-map-viewport') : null;
      if (viewport && viewport.scrollWidth > viewport.clientWidth) return;
      const touch = event.touches[0];
      swipe.current = { x: touch.clientX, y: touch.clientY };
    }} onTouchCancel={() => { swipe.current = null; }} onTouchEnd={(event) => {
      const start = swipe.current;
      swipe.current = null;
      if (!start || event.touches.length) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      setPanel(dx > 0 ? 'map' : 'game');
    }}>
    {map && (showMapControls || panel === 'map' || pinned) && <nav className="live-map-controls" aria-label="Gameplay panels">
      <button type="button" onClick={() => {
        setPinned(false);
        setPanel('game');
      }}>Game</button>
      <button type="button" aria-pressed={pinned || panel === 'map'} onClick={showMap}>Map</button>
    </nav>}
    <div className="live-map-game">{children(showMap)}</div>
    {map && (showMapControls || panel === 'map' || pinned) && <aside className="live-map-panel" aria-label="Gameplay map">
      <DiscoveredMap view={view} disabled={disabled} onEdit={onEdit} />
    </aside>}
  </div>;
}

/** Renders a discovered map with the same selection and editing in either host. */
export function DiscoveredMap({ view, disabled, onEdit }: {
  view?: GameView; disabled: boolean; onEdit: (id: string) => void;
}) {
  const [selected, setSelected] = useState<string>();
  const [levelOverride, setLevelOverride] = useState<{ current?: string; selected: string }>();
  const current = view?.currentMapLevel;
  const level = levelOverride && levelOverride.current === current ? levelOverride.selected : current;
  const map = view?.mapLevels?.find(({ id }) => id === level)?.map ?? view?.liveMap;
  const tile = view?.grid?.cells.find((cell) => cell.label === selected);
  const selectedCell = map?.cells.find((cell) => cell.id === selected);
  if (!map) return <p>No map is available yet.</p>;
  return <>
      {view?.mapLevels && <label>Map level
        <select value={level} onChange={(event) => {
          setLevelOverride({ current, selected: event.currentTarget.value });
          setSelected(undefined);
        }}>
          {view.mapLevels.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>}
      <MapGrid map={{ ...map, cells: map.cells.map((cell) => ({
        ...cell, selected: selected === cell.id,
      })) }} onActivate={setSelected} />
      {selectedCell && <p className="live-map-details">
        <span role="status">{selectedCell.id} · {selectedCell.tooltip ??
          tile?.displayName ?? tile?.description ?? selectedCell.name}</span>{' '}
        {tile?.edit && <EditButton label={tile.edit.phrase} disabled={disabled}
          onClick={() => { if (tile.edit) onEdit(tile.edit.id); }} />}
      </p>}
  </>;
}
