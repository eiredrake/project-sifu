import { useRef, useState, type ReactNode } from 'react';
import type { GameView } from '../engine/gameViews';
import { MapGrid } from '../engine/controls/mapgrid/mapgrid';
import { EditButton } from './EditButton';

/** Presents gameplay and its optional live map, keeping the setup map separate. */
export function LiveMapLayout({ view, children, disabled, onEdit, request }: {
  view?: GameView; children: ReactNode; disabled: boolean; onEdit: (id: string) => void;
  request?: number;
}) {
  const [panel, setPanel] = useState<'game' | 'map'>('game');
  const [pinned, setPinned] = useState(false);
  const [selected, setSelected] = useState<string>();
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const map = view?.liveMap;
  const tile = view?.grid?.cells.find((cell) => cell.label === selected);
  const [handledRequest, setHandledRequest] = useState<number>();

  /** Uses the same map action for the menu and the gameplay button. */
  function showMap(): void {
    if (window.matchMedia('(min-width: 48rem)').matches) {
      setPinned(!pinned);
      setPanel('game');
    } else {
      setPanel('map');
    }
  }

  if (map && request !== undefined && request !== handledRequest) {
    setHandledRequest(request);
    showMap();
  }

  return <div className="live-map-layout" data-panel={map ? panel : 'game'}
    data-pinned={Boolean(map && pinned)} onTouchStart={(event) => {
      swipe.current = null;
      if (!map || event.touches.length !== 1 ||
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
    {map && <nav className="live-map-controls" aria-label="Gameplay panels">
      <button type="button" onClick={() => {
        setPinned(false);
        setPanel('game');
      }}>Game</button>
      <button type="button" aria-pressed={pinned || panel === 'map'} onClick={showMap}>Map</button>
    </nav>}
    <div className="live-map-game">{children}</div>
    {map && <aside className="live-map-panel" aria-label="Gameplay map">
      <MapGrid map={{ ...map, cells: map.cells.map((cell) => ({
        ...cell, selected: selected === cell.id,
      })) }} onActivate={setSelected} />
      {tile && <p className="live-map-details">{tile.label} · {tile.displayName ?? tile.description}{' '}
        {tile.edit && <EditButton label={tile.edit.phrase} disabled={disabled}
          onClick={() => { if (tile.edit) onEdit(tile.edit.id); }} />}
      </p>}
    </aside>}
  </div>;
}
