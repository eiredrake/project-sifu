import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react';
import './actionButton.css';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  label: string;
  icon?: ReactNode;
  image?: string;
  status?: ReactNode;
  showLabel?: boolean;
  tooltip?: string;
  onHold?: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
};

/** Presents a labeled or compact action with a touch-safe tooltip. */
export function ActionButton({ label, icon, image, status, showLabel, tooltip = label, buttonRef, onHold,
  onClick, className, ...button }: Props) {
  const hold = useRef<number>(undefined);
  const hide = useRef<number>(undefined);
  const consumed = useRef(false);
  const origin = useRef<{ x: number; y: number }>(undefined);
  const [hint, setHint] = useState(false);
  /** Cancels a pending long press. */
  function cancelHold() {
    window.clearTimeout(hold.current);
    origin.current = undefined;
  }
  useEffect(() => () => {
    window.clearTimeout(hold.current);
    window.clearTimeout(hide.current);
  }, []);

  return <button {...button} ref={buttonRef} type="button"
    className={['engine-action-button', className].filter(Boolean).join(' ')}
    aria-label={button['aria-label'] ?? tooltip}
    onPointerDown={(event) => {
      consumed.current = false;
      if (event.pointerType !== 'touch') return;
      origin.current = { x: event.clientX, y: event.clientY };
      hold.current = window.setTimeout(() => {
        consumed.current = true;
        if (onHold) { onHold(); return; }
        setHint(true);
        window.clearTimeout(hide.current);
        hide.current = window.setTimeout(() => setHint(false), 1800);
      }, 500);
    }}
    onPointerMove={(event) => {
      if (origin.current && Math.hypot(event.clientX - origin.current.x,
        event.clientY - origin.current.y) > 10) cancelHold();
    }}
    onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold}
    onContextMenu={(event) => { if (origin.current || consumed.current) event.preventDefault(); }}
    onClick={(event) => {
      if (event.detail !== 0 && consumed.current) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      onClick?.(event);
    }}>
    {image ? <img src={image} alt="" /> : icon && <span aria-hidden="true">{icon}</span>}
    {status && <span aria-hidden="true">{status}</span>}
    {(showLabel || (!icon && !image)) && <span>{label}</span>}
    <span className="engine-action-hint" aria-hidden="true" data-held={hint}>{tooltip}</span>
  </button>;
}
