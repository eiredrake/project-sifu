import { useEffect, useRef, useState } from 'react';
import type { ModuleTraitChoice } from '../engine/moduleForm';
import { ImageDialog } from '../engine/controls/imagePicker/imagePicker';

/** Toggles a trait, with separate pointer and keyboard paths to inspect its description. */
export function TraitChoice({ item, onAction }: {
  readonly item: ModuleTraitChoice;
  readonly onAction: (id: string) => void;
}) {
  const [details, setDetails] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const press = useRef<{ timer: number; x: number; y: number } | undefined>(undefined);
  const suppressClick = useRef(false);

  /** Cancels a pending long press when the pointer moves or releases. */
  function cancel(): void {
    window.clearTimeout(press.current?.timer);
    press.current = undefined;
  }

  useEffect(() => () => window.clearTimeout(press.current?.timer), []);

  return <li className="module-trait">
    <button type="button" className="module-trait-toggle" aria-pressed={item.selected}
      onClick={(event) => {
        if (!event.detail || !suppressClick.current) onAction(item.actionId);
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
      <strong>{item.label}</strong><span>{item.points}</span>
    </button>
    <button type="button" aria-label={'Details for ' + item.label} aria-haspopup="dialog"
      onClick={(event) => {
        opener.current = event.currentTarget;
        setDetails(true);
      }}>Details</button>
    {details && <ImageDialog title={item.label} lightDismiss onClose={() => {
      setDetails(false);
      queueMicrotask(() => opener.current?.focus());
    }}><p>{item.description}</p></ImageDialog>}
  </li>;
}
