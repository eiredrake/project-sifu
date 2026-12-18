import { useEffect, useRef } from 'react';
import type { ModuleForm } from '../engine/moduleForm';

/** Displays a module text prompt with native modal keyboard and focus behavior. */
export function TextPrompt({ form, disabled, onCancel, onSave, error }: {
  form: ModuleForm; disabled?: boolean; onCancel: () => void;
  onSave: (data: FormData) => void; error?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="text-prompt" aria-label={form.title}
    onKeyDown={(event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onCancel(); }}>
    <form className="theme-settings" onSubmit={(event) => {
      event.preventDefault();
      if (!disabled) onSave(new FormData(event.currentTarget));
    }}>
      <legend>{form.title}</legend>
      {form.fields.map((field) => field.kind === 'display'
        ? <p key={field.id}>{field.label && <strong>{field.label} </strong>}{field.value}</p>
        : field.kind === 'text' &&
        <label key={field.id}>{field.label}<input name={field.id} defaultValue={field.value}
          required={!field.optional} autoFocus={form.fields[0] === field} /></label>)}
      {error && <p role="alert">{error}</p>}
      <div className="module-form-actions">
        <button type="button" onClick={onCancel}>{form.submitLabel ? 'Cancel' : 'Close'}</button>
        {form.submitLabel && <button type="submit" disabled={disabled}>{form.submitLabel}</button>}
      </div>
    </form>
  </dialog>;
}
