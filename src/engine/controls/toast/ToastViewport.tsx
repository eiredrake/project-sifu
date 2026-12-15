import { useEffect, type CSSProperties, type ReactElement } from 'react';
import type { ToastMessage } from './toast';
import './toast.css';

export type ActiveToast = ToastMessage & { readonly id: number };

/** Renders a dismissible notification and expires it after five seconds. */
function Toast({ toast, onDismiss }: {
  readonly toast: ActiveToast;
  readonly onDismiss: (id: number) => void;
}): ReactElement {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), 5000);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);
  const style = {
    '--toast-accent': toast.colors?.accent,
    '--toast-surface': toast.colors?.surface,
    '--toast-text': toast.colors?.text,
  } as CSSProperties;
  return <div className="sifu-toast" data-kind={toast.kind} style={style}>
    <span>{toast.message}</span>
    <button type="button" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
      ×
    </button>
  </div>;
}

/** Presents recent notifications in a shared, accessible viewport. */
export function ToastViewport({ toasts, onDismiss }: {
  readonly toasts: readonly ActiveToast[];
  readonly onDismiss: (id: number) => void;
}): ReactElement {
  return <div className="sifu-toast-viewport" role="status" aria-relevant="additions">
    {toasts.map((toast) => <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />)}
  </div>;
}
