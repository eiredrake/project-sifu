import { useEffect, useRef, useState } from 'react';
import type { ModuleTraitChoice } from '../engine/moduleForm';
import { ImageDialog } from '../engine/controls/imagePicker/imagePicker';

/** Opens trait details and the selection action from a compact list row. */
export function TraitChoice({ item, onAction, disabled }: {
  readonly item: ModuleTraitChoice;
  readonly disabled?: boolean;
  readonly onAction: (id: string) => void;
}) {
  const [details, setDetails] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const press = useRef<{ timer: number; x: number; y: number } | undefined>(undefined);
  const suppressClick = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasSelected = useRef(item.selected);

  useEffect(() => {
    const newlySelected = item.selected && !wasSelected.current;
    wasSelected.current = item.selected;
    if (!newlySelected || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pulse = button.current?.animate([
      { boxShadow: 'inset 0 0 0 1px var(--accent)' },
      { boxShadow: '0 0 0.65rem var(--accent), inset 0 0 0 1px var(--accent)' },
      { boxShadow: 'inset 0 0 0 1px var(--accent)' },
    ], { duration: 420, easing: 'ease-out' });
    return () => pulse?.cancel();
  }, [item.selected]);

  /** Returns focus to the list row after dismissing the popup. */
  function close(): void {
    setDetails(false);
    queueMicrotask(() => opener.current?.focus());
  }

  /** Cancels a pending long press when the pointer moves or releases. */
  function cancel(): void {
    window.clearTimeout(press.current?.timer);
    press.current = undefined;
  }

  useEffect(() => () => window.clearTimeout(press.current?.timer), []);

  return <li className="module-trait">
    <button ref={button} type="button" className="module-trait-toggle" data-selected={item.selected}
      aria-haspopup="dialog" data-unavailable={Boolean(item.unavailable)} title={item.description}
      onClick={(event) => {
        if (event.detail && suppressClick.current) return;
        opener.current = event.currentTarget;
        setDetails(true);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        cancel();
        suppressClick.current = true;
        opener.current = event.currentTarget;
        setDetails(true);
      }}
      onPointerDown={(event) => {
        cancel();
        suppressClick.current = false;
        if (event.pointerType === 'mouse' || !event.isPrimary) return;
        const source = event.currentTarget;
        press.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(() => {
          cancel();
          suppressClick.current = true;
          opener.current = source;
          setDetails(true);
        }, 550) };
      }}
      onPointerMove={(event) => {
        if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 9) {
          suppressClick.current = true;
          cancel();
        }
      }}
      onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}>
      <strong>{item.label}</strong>
      <span className="module-trait-state">
        <span>{item.points}</span>
        {item.selected && <span className="trait-state-label">Selected</span>}
        {item.unavailable && <span className="trait-state-label">Not implemented</span>}
      </span>
    </button>
    {details && <ImageDialog title={item.label} className="module-trait-details" lightDismiss onClose={close}>
      <p>{item.description}</p>
      <p>{item.points}</p>
      {item.unavailable && <p><strong>Not implemented.</strong> {item.unavailable}</p>}
      <button type="button" disabled={disabled || Boolean(item.unavailable && !item.selected)} onClick={() => {
        close();
        onAction(item.actionId);
      }}>{item.actionLabel ?? (item.selected ? 'Remove' : 'Select')}</button>
    </ImageDialog>}
  </li>;
}
