import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { ratingRange, ratingWindow, type RatingModel } from './ratingModel';
import './rating.css';

type RatingProps = {
  readonly model: RatingModel;
  readonly disabled?: boolean;
  readonly onAction?: (actionId: string) => void;
};

/** Displays a module-controlled rating and dispatches one action per selected key. */
export function RatingView({ model, disabled, onAction }: RatingProps): ReactElement {
  const range = ratingRange(model);
  const track = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(5);
  const [selection, setSelection] = useState<{ value: number; target: number }>();
  const proposal = selection?.value === model.value ? selection.target : undefined;
  const choice = proposal === undefined ? undefined : model.choices?.[proposal];
  const [browse, setBrowse] = useState<{ value: number; index: number }>();
  const center = browse?.value === model.value ? browse.index : range.index;
  const window = ratingWindow(range.count, center, slots);
  const visibleCenter = Math.ceil((window.start + window.end) / 2);
  const isCompact = range.count > slots;
  const isInteractive = Boolean(model.actionPrefix && onAction);
  const isUnranked = model.value === model.unranked;

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    /** Measures the number of 40px keys plus 4px gaps that fit. */
    const measure = () => setSlots(Math.max(1, Math.floor((element.clientWidth + 4) / 44)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** Emits one module action without changing the displayed value locally. */
  function select(value: number): void {
    if (!disabled && model.actionPrefix) onAction?.(model.actionPrefix + ':' + value);
  }

  /** Opens a module-provided preview, or selects immediately when no preview is configured. */
  function choose(value: number): void {
    if (model.choices) setSelection({ value: model.value, target: value });
    else select(value);
  }

  /** Renders a single indexed key using the module's state-specific artwork when present. */
  function keyFor(index: number): ReactElement {
    const value = range.at(index);
    const current = !isUnranked && index === range.index;
    const filled = !isUnranked && index <= range.index;
    const art = model.artwork?.[value]?.[filled ? 'filled' : 'unfilled'];
    const label = model.label + ': ' + value;
    const classes = 'rating-key' + (filled ? ' rating-filled' : '') + (current ? ' rating-current' : '');
    const content = art ? <img src={art} alt="" draggable={false} /> : value;
    return isInteractive
      ? <button type="button" key={index} className={classes} aria-label={label}
        aria-pressed={current} disabled={disabled} onClick={() => choose(value)}>{content}</button>
      : <span key={index} className={classes} aria-hidden="true">{content}</span>;
  }

  return (
    <div className="rating" role="group" aria-label={model.label}>
      <div className="rating-summary">
        <output aria-label={model.label + ' current value'}>{model.value}</output>
        {isInteractive && model.unranked !== undefined &&
          <button type="button" disabled={disabled} aria-pressed={isUnranked}
            aria-label={model.label + ': ' + model.unranked}
            onClick={() => choose(model.unranked!)}>{model.unranked}</button>}
      </div>
      <div className="rating-track" ref={track}>
        {isCompact && <button className="rating-key" type="button"
          aria-label={'Browse lower ' + model.label + ' values'} disabled={window.start === 0}
          onClick={() => setBrowse({ value: model.value, index: visibleCenter - 1 })}>‹</button>}
        {window.first && <>{keyFor(0)}{window.start > 1 && <span className="rating-gap">…</span>}</>}
        {Array.from({ length: window.end - window.start + 1 }, (_, index) => keyFor(window.start + index))}
        {window.last && <>{window.end < range.count - 2 && <span className="rating-gap">…</span>}
          {keyFor(range.count - 1)}</>}
        {isCompact && <button className="rating-key" type="button"
          aria-label={'Browse higher ' + model.label + ' values'} disabled={window.end === range.count - 1}
          onClick={() => setBrowse({ value: model.value, index: visibleCenter + 1 })}>›</button>}
      </div>
      {choice && proposal !== undefined && <div className="rating-proposal" role="group"
        aria-label={model.label + ' proposed change'}>
        <span role="status">{model.label} {model.value} to {proposal}. {choice.description}</span>
        <div className="rating-proposal-actions">
          <button type="button" disabled={disabled || choice.disabled} onClick={() => {
            setSelection(undefined);
            select(proposal);
          }}>Apply</button>
          <button type="button" onClick={() => setSelection(undefined)}>Cancel</button>
        </div>
      </div>}
    </div>
  );
}
