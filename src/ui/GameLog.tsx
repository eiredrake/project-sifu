import { useLayoutEffect, useRef, type ReactElement } from 'react';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';
import type { GameLogEntry } from '../engine/gameModule';
import './gameLog.css';

/** Shows the active playthrough's recorded entries in a scrollable modal. */
export function GameLog({ entries, onClose }: {
  readonly entries: readonly GameLogEntry[];
  readonly onClose: () => void;
}): ReactElement {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, []);
  return <ImageDialog showClose title="Game Log" className="game-log-dialog" onClose={onClose}>
    <div className="game-log-scroll" ref={body} tabIndex={0} aria-label="Game Log entries">
      {entries.length ? <ol>{entries.map(({ location, text, emphasis }, index) =>
        <li key={index} data-emphasis={emphasis}>
          {location && <span className="game-log-location">{location} · </span>}{text}
        </li>)}</ol> : <p>No log entries yet.</p>}
    </div>
  </ImageDialog>;
}
