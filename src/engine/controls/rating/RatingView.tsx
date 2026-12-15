import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { ratingRange, ratingSteps, ratingWindow, type RatingModel } from './ratingModel';
import './rating.css';

type RatingProps = {
  readonly model: RatingModel;
  readonly disabled?: boolean;
  readonly onAction?: (actionId: string) => void;
};

/** Shows optional artwork over a text fallback and removes failed images. */
function KeyFace({ artwork, value }: { readonly artwork?: string; readonly value: number }): ReactElement {
  const [failedArtwork, setFailedArtwork] = useState<string>();
  return <>
    <span className="rating-key-text">{value}</span>
    {artwork && artwork !== failedArtwork &&
      <img src={artwork} alt="" draggable={false} onError={() => setFailedArtwork(artwork)} />}
  </>;
}

/** Displays a module-controlled rating and dispatches one action per selected key. */
export function RatingView({ model, disabled, onAction }: RatingProps): ReactElement {
  const range = ratingRange(model);
  const usesPips = model.appearance === 'pips';
  const commitsImmediately = model.commit === 'immediate';
  const keySize = usesPips ? 32 : 40;
  const track = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(5);
  const [selection, setSelection] = useState<{ value: number; target: number }>();
  const proposal = selection?.value === model.value ? selection.target : undefined;
  const choice = proposal === undefined ? undefined : model.choices?.[proposal];
  const [browse, setBrowse] = useState<{ value: number; index: number }>();
  const center = browse?.value === model.value ? browse.index : range.index;
  const hasUnrankedKey = Boolean(model.actionPrefix && onAction) && model.unranked !== undefined;
  const rankedSlots = slots - Number(hasUnrankedKey);
  const window = ratingWindow(range.count, center, rankedSlots);
  const visibleCenter = Math.ceil((window.start + window.end) / 2);
  const isCompact = range.count > rankedSlots;
  const isInteractive = Boolean(model.actionPrefix && onAction);
  const isUnranked = model.value === model.unranked;
  const usesStepArrows = isInteractive && model.arrows === 'step';
  const steps = usesStepArrows ? ratingSteps(model, range) : undefined;
  const stepCount = range.count + Number(hasUnrankedKey);
  const stepIndex = range.index + Number(hasUnrankedKey && !isUnranked);
  const stepVisible = Math.max(1, Math.min(stepCount, slots - 2));
  const stepStart = Math.max(0, Math.min(stepIndex - Math.floor(stepVisible / 2), stepCount - stepVisible));

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    /** Measures the number of keys plus 4px gaps that fit. */
    const measure = () => {
      const styles = getComputedStyle(element);
      const padding = parseFloat(styles.paddingInlineStart) + parseFloat(styles.paddingInlineEnd);
      setSlots(Math.max(1, Math.floor((element.clientWidth - padding + 4) / (keySize + 4))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [keySize]);

  /** Emits one module action without changing the displayed value locally. */
  function select(value: number): void {
    if (!disabled && model.actionPrefix) onAction?.(model.actionPrefix + ':' + value);
  }

  /** Opens a module-provided preview, or selects immediately when no preview is configured. */
  function choose(value: number): void {
    if (value === model.value && commitsImmediately) {
      setSelection(undefined);
      return;
    }
    const option = model.choices?.[value];
    if (!usesStepArrows && model.choices && (!commitsImmediately || option?.disabled)) {
      setSelection({ value: model.value, target: value });
      return;
    }
    setSelection(undefined);
    select(value);
  }

  /** Renders a numbered key, including the optional unranked selection. */
  function keyFor(index: number | 'unranked'): ReactElement {
    const value = index === 'unranked' ? model.unranked! : range.at(index);
    const current = index === 'unranked' ? isUnranked : !isUnranked && index === range.index;
    const filled = index !== 'unranked' && !isUnranked && index <= range.index;
    const art = model.artwork?.[value]?.[filled ? 'filled' : 'unfilled'];
    const label = model.label + ': ' + value;
    const classes = 'rating-key' + (filled ? ' rating-filled' : '') + (current ? ' rating-current' : '');
    const content = <KeyFace key={art ?? ''} artwork={art} value={value} />;
    return isInteractive
      ? <button type="button" key={index} className={classes} aria-label={label}
        aria-pressed={current} disabled={disabled} onClick={() => choose(value)}>{content}</button>
      : <span key={index} className={classes} aria-hidden="true">{content}</span>;
  }

  return (
    <div className={'rating' + (usesPips ? ' rating-pips' : '') +
      (isCompact ? ' rating-browsing' : '') + (model.keyStyle === 'typewriter' ? ' rating-typewriter' : '')}
      role="group" aria-label={model.label}>
      <div className="rating-summary">
        <output aria-label={model.label + ' current value'}>{model.value}</output>
      </div>
      <div className="rating-track" ref={track}>
        {steps ? <>
          <button className="rating-key" type="button" aria-label={'Lower ' + model.label}
            disabled={disabled || steps.lower === undefined}
            onClick={() => { if (steps.lower !== undefined) choose(steps.lower); }}>‹</button>
          {Array.from({ length: stepVisible }, (_, offset) => {
            const index = stepStart + offset - Number(hasUnrankedKey);
            return keyFor(index === -1 ? 'unranked' : index);
          })}
          <button className="rating-key" type="button" aria-label={'Raise ' + model.label}
            disabled={disabled || steps.higher === undefined}
            onClick={() => { if (steps.higher !== undefined) choose(steps.higher); }}>›</button>
        </> : <>
        {hasUnrankedKey && keyFor('unranked')}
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
        </>}
      </div>
      {choice && proposal !== undefined && <div className="rating-proposal" role="group"
        aria-label={model.label + ' proposed change'}>
        <span role="status">{model.label} {model.value} to {proposal}. {choice.description}</span>
        {!commitsImmediately && <div className="rating-proposal-actions">
          <button type="button" disabled={disabled || choice.disabled} onClick={() => {
            setSelection(undefined);
            select(proposal);
          }}>Apply</button>
          <button type="button" onClick={() => setSelection(undefined)}>Cancel</button>
        </div>}
      </div>}
    </div>
  );
}
