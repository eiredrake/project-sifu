import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { ImageViewer } from '../image/image';
import type { ToastMessage } from './toast';
import './toast.css';

export type ActiveToast = ToastMessage & { readonly id: number };

/** Renders a dismissible notification and expires it after five seconds. */
function Toast({ toast, onDismiss }: {
  readonly toast: ActiveToast;
  readonly onDismiss: (id: number) => void;
}): ReactElement {
  const [viewing, setViewing] = useState(false);
  const portraitButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (viewing) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), 5000);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss, viewing]);
  const style = {
    '--toast-accent': toast.colors?.accent,
    '--toast-surface': toast.colors?.surface,
    '--toast-text': toast.colors?.text,
  } as CSSProperties;
  const portrait = toast.portrait;
  const index = portrait ? toast.message.indexOf(portrait.name) : -1;
  return <div className="sifu-toast" data-kind={toast.kind} style={style}>
    <span>{portrait && index >= 0 ? <>
      {toast.message.slice(0, index)}
      <button type="button" ref={portraitButton} className="sifu-toast-portrait" aria-haspopup="dialog"
        onClick={() => setViewing(true)}>{portrait.name}</button>
      {toast.message.slice(index + portrait.name.length)}
    </> : toast.message}</span>
    {viewing && portrait && <ImageViewer src={portrait.source} alt={portrait.name} onClose={() => {
      setViewing(false);
      queueMicrotask(() => portraitButton.current?.focus());
    }} />}
    <button type="button" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
      ×
    </button>
  </div>;
}

/** Presents recent notifications in a shared, accessible viewport. */
export function ToastViewport({ toasts, onDismiss, gameplay, style }: {
  readonly toasts: readonly ActiveToast[];
  readonly gameplay?: boolean;
  readonly style?: CSSProperties;
  readonly onDismiss: (id: number) => void;
}): ReactElement {
  const visible = toasts.filter((toast) => gameplay ? toast.presentation === 'gameplay' : toast.presentation === undefined);
  const messages = gameplay ? visible.slice(0, 1) : visible.slice(-5);
  return <div className={gameplay ? 'sifu-gameplay-toast-viewport' : 'sifu-toast-viewport'}
    style={style} role="status" aria-relevant="additions">
    {messages.map((toast) => <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />)}
  </div>;
}
