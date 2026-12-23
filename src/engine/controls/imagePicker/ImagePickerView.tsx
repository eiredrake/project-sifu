import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { supportsNativeCapture } from './nativeCapture';
import './imagePicker.css';

type PickerProps = {
  /** Native file filter. Omit for unrestricted file selection. */
  readonly accept?: string;
  readonly onSelected: (file: File) => Promise<void>;
  readonly disabled?: boolean;
  readonly onBusy?: (busy: boolean) => void;
};

/** Acquires a native file without clearing the provider until the asynchronous consumer finishes. */
export function ImagePicker({ accept, onSelected, disabled, onBusy }: PickerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const processing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [canTakePhoto] = useState(() => typeof document !== 'undefined' &&
    supportsNativeCapture(navigator, 'capture' in document.createElement('input')));
  const picksImages = accept === 'image/*';
  const showCamera = picksImages && canTakePhoto;

  /** Opens the chosen native provider from the button's user gesture. */
  function open(input: HTMLInputElement | null): void {
    if (!input || disabled || processing.current) return;
    setError('');
    input.value = '';
    input.click();
  }

  /** Awaits decoding and storage, then permits the same file to be chosen again. */
  async function selected(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file || processing.current) return;
    processing.current = true;
    setBusy(true);
    onBusy?.(true);
    try {
      await onSelected(file);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : picksImages ? 'Could not load the image.' : 'Could not load the file.');
    } finally {
      input.value = '';
      processing.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }

  return <div className="image-picker">
    <input ref={fileInput} type="file" accept={accept} hidden
      onChange={(event) => { void selected(event.currentTarget); }} />
    {showCamera && <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden
      onChange={(event) => { void selected(event.currentTarget); }} />}
    <button type="button" disabled={busy || disabled} onClick={() => open(fileInput.current)}>
      {picksImages ? 'Choose Image' : 'Choose File'}
    </button>
    {showCamera && <button type="button" disabled={busy || disabled}
      onClick={() => open(cameraInput.current)}>Take Photo</button>}
    {busy && <span role="status">{picksImages ? 'Loading image…' : 'Loading file…'}</span>}
    {error && <span role="alert">{error}</span>}
  </div>;
}

/** Opens an image dialog above the app menu, with native focus trapping and Escape. */
export function ImageDialog({ title, busy, lightDismiss, showClose, dismissOnContent, hideTitle, className, style, onClose, children }: {
  readonly title: string;
  readonly busy?: boolean;
  readonly lightDismiss?: boolean;
  readonly showClose?: boolean;
  readonly dismissOnContent?: boolean;
  readonly hideTitle?: boolean;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutside = useRef(false);
  function outside(event: React.MouseEvent<HTMLDialogElement>): boolean {
    if (!(event.target instanceof Element)) return false;
    if (lightDismiss) return !event.target.closest('.image-dialog-content');
    if (event.target !== event.currentTarget) return false;
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
  }
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className={className ? 'image-dialog ' + className : 'image-dialog'}
    style={style} aria-labelledby={titleId}
    onPointerDown={(event) => {
      pressedOutside.current = outside(event);
    }}
    onClick={(event) => {
      event.stopPropagation();
      if (!busy && event.target instanceof Element) {
        const backdrop = pressedOutside.current && outside(event);
        const content = dismissOnContent && event.target.closest('.image-dialog-content') &&
          !event.target.closest('button, a, input, select, textarea');
        if (backdrop || content) onClose();
      }
      pressedOutside.current = false;
    }}
    onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onClose();
    }}>
    <h2 id={titleId} className={hideTitle ? 'shared-image-dialog-title' : undefined}>{title}</h2>
    {lightDismiss ? <div className="image-dialog-content">{children}</div> : children}
    {showClose && <button type="button" disabled={busy} onClick={onClose}>Close</button>}
  </dialog>;
}
