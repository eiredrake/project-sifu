import { ImageControl } from '../image/image';
import './mapgrid.css';
import { useId, useRef, type ReactElement } from 'react';
import type { GridMap, ModuleMap } from './mapModel';
import { getMapGeometry } from './mapGeometry';

type MapProps = {
  readonly map: ModuleMap;
  readonly disabled?: boolean;
  readonly onActivate: (id: string) => void;
};

/**
 * Displays map artwork and cells in one bounded surface inside a scrollable viewport.
 * @param props - The map, host disabled state, and stable-cell-ID callback.
 * @returns An image or grid using the shared surface.
 */
export function ModuleMapView({ map, disabled, onActivate }: MapProps): ReactElement {
  const selected = map.kind === 'grid' ? map.cells.find((cell) => cell.selected && cell.image) : undefined;
  return (<>
    <div className="shared-map-viewport" role="region" aria-label={map.name} tabIndex={0}>
      {map.kind === 'image' ? (
        <div className="shared-map-surface" data-map-effect={map.effect}>
          <ImageControl src={map.source} alt={map.imageAlt ?? map.name} viewerStyle={map.imageStyle} />
        </div>
      ) : <MapGrid map={map} disabled={disabled} onActivate={onActivate} />}
    </div>
    {selected?.image && <ImageControl src={selected.image}
      alt={selected.imageAlt ?? selected.name ?? selected.text ?? selected.id}
      viewerStyle={selected.imageStyle} triggerText="View tile artwork" />}
  </>);
}

/**
 * Renders grid art and hit targets in the same SVG coordinate space.
 * @param props - A validated grid and its activation callback.
 * @returns A map surface with optional labels and background.
 */
function MapGrid({ map, disabled, onActivate }: MapProps & { map: GridMap }): ReactElement {
  const clipId = useId().replaceAll(':', '');
  const tap = useRef<{ pointerId: number; cellId: string; x: number; y: number } | null>(null);
  const grid = getMapGeometry(map);
  const surfaceWidth = grid.width + grid.x;
  return (
    <div className="shared-map-surface" style={{ width: '100%' }}
      data-map-effect={map.effect}>
      <svg viewBox={`0 0 ${surfaceWidth} ${grid.height + grid.y}`} role="group" aria-label={map.name}>
        <defs>
          <clipPath id={clipId}><polygon points={grid.points} /></clipPath>
        </defs>
        {map.background && (
          <image href={map.background} x={grid.x} y={grid.y} width={grid.width}
            height={grid.height} preserveAspectRatio="none" aria-hidden="true" />
        )}
        <g className="shared-map-labels" aria-hidden="true">
          {map.columnLabels?.map((label, column) => (
            <text key={column} x={grid.x + (column + 0.5) * grid.cellWidth} y={grid.y / 2}>
              {label}
            </text>
          ))}
          {map.rowLabels?.map((label, row) => (
            <text key={row} x={grid.x / 2} y={grid.y + row * grid.rowStep + grid.cellHeight / 2}>
              {label}
            </text>
          ))}
        </g>
        {grid.cells.map(({ cell, x, y }) => {
          const unavailable = Boolean(disabled || cell.disabled);
          const label = [cell.name ?? (cell.text || cell.id), ...(cell.icons ?? []).map((icon) => icon.label)]
            .join(', ');
          return (
            <g key={cell.id} transform={`translate(${x} ${y})`}
              className="shared-map-cell" role="button" aria-label={label}
              data-tint={cell.tint} data-cell-id={cell.id} data-highlighted={cell.highlighted}
              data-muted={cell.muted} data-pulse={cell.pulse} aria-pressed={cell.selected}
              aria-disabled={unavailable} tabIndex={unavailable ? undefined : 0}
              onPointerDown={(event) => {
                if (event.pointerType === 'touch' && event.isPrimary && !unavailable) {
                  tap.current = { pointerId: event.pointerId, cellId: cell.id,
                    x: event.clientX, y: event.clientY };
                }
              }}
              onPointerCancel={() => { tap.current = null; }}
              onPointerUp={(event) => {
                const start = tap.current;
                tap.current = null;
                if (!unavailable && start?.pointerId === event.pointerId && start.cellId === cell.id &&
                    Math.hypot(event.clientX - start.x, event.clientY - start.y) < 10) {
                  onActivate(cell.id);
                }
              }}
              onClick={(event) => {
                if (!unavailable && !(event.nativeEvent instanceof PointerEvent &&
                    event.nativeEvent.pointerType === 'touch')) onActivate(cell.id);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                if (!unavailable && !event.repeat) onActivate(cell.id);
              }}>
              <polygon className="shared-map-hit" points={grid.points}>
                {cell.tooltip && <title>{cell.tooltip}</title>}
              </polygon>
              <g aria-hidden="true" className="shared-map-content" clipPath={`url(#${clipId})`}>
                {cell.image && <foreignObject width={grid.cellWidth} height={grid.cellHeight}>
                  <ImageControl src={cell.image} alt={cell.imageAlt ?? label}
                    className="shared-map-cell-art" displayOnly />
                </foreignObject>}
                {Boolean(cell.text || cell.icons?.length) && (
                  <foreignObject width={grid.cellWidth} height={grid.cellHeight}>
                    <div className="shared-map-cell-label">
                      {cell.text && <span>{cell.text}</span>}
                      {!cell.image && Boolean(cell.icons?.length) && (
                        <span>{cell.icons?.map((icon, index) => <span key={index}>{icon.glyph}</span>)}</span>
                      )}
                    </div>
                  </foreignObject>
                )}
              </g>
              <polygon className="shared-map-outline" points={grid.points} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
