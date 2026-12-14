import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './imagePicker.css';

type PickerProps = {
  readonly onSelected: (file: File) => Promise<void>;
  readonly disabled?: boolean;
  readonly onBusy?: (busy: boolean) => void;
};

/** Acquires a native file without clearing the provider until the asynchronous consumer finishes. */
export function ImagePicker({ onSelected, disabled, onBusy }: PickerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const processing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
      setError(reason instanceof Error ? reason.message : 'Could not load the image.');
    } finally {
      input.value = '';
      processing.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }

  return <div className="image-picker">
    <input ref={fileInput} type="file" hidden onChange={(event) => { void selected(event.currentTarget); }} />
    <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden
      onChange={(event) => { void selected(event.currentTarget); }} />
    <button type="button" disabled={busy || disabled} onClick={() => open(fileInput.current)}>Choose Image</button>
    <button type="button" disabled={busy || disabled} onClick={() => open(cameraInput.current)}>Take Photo</button>
    {busy && <span role="status">Loading image…</span>}
    {error && <span role="alert">{error}</span>}
  </div>;
}

/** Opens an image dialog above the app menu, with native focus trapping and Escape. */
export function ImageDialog({ title, busy, lightDismiss, onClose, children }: {
  readonly title: string;
  readonly busy?: boolean;
  readonly lightDismiss?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="image-dialog" aria-labelledby={titleId}
    onClick={(event) => {
      if (lightDismiss && !busy && event.target instanceof Element &&
          !event.target.closest('.image-dialog-content')) onClose();
    }}
    onCancel={(event) => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
    <h2 id={titleId}>{title}</h2>
    {lightDismiss ? <div className="image-dialog-content">{children}</div> : children}
    {!lightDismiss && <button type="button" disabled={busy} onClick={onClose}>Close</button>}
  </dialog>;
}
