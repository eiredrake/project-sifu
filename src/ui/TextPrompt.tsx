import { ImageViewer } from '../engine/controls/image/image';
import { useState } from 'react';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';
import { faCommentDots } from '@fortawesome/free-solid-svg-icons/faCommentDots';
import { MenuIcon } from './MenuIcon';
import type { ModuleForm } from '../engine/moduleForm';

/** Displays a module text prompt with native modal keyboard and focus behavior. */
export function TextPrompt({ form, disabled, onCancel, onSave, onChoice, error }: {
  form: ModuleForm; disabled?: boolean; onCancel: () => void;
  onSave: (data: FormData) => void; onChoice?: (id: string) => void; error?: string;
}) {
  const [viewing, setViewing] = useState(false);
  const informational = !form.submitLabel && !form.fields.some(({ kind }) => kind === 'choice');
  return <ImageDialog title={form.title} className="text-prompt" hideTitle lightDismiss
    dismissOnContent={informational} onClose={onCancel}>
    <form className="theme-settings" onSubmit={(event) => {
      event.preventDefault();
      if (!disabled) onSave(new FormData(event.currentTarget));
    }}>
      <legend>{form.promptIcon === 'speech' && <span className="dialog-heading-icon">
        <MenuIcon definition={faCommentDots} />
      </span>}{form.title}</legend>
      {form.fields.map((field) => field.kind === 'display'
        ? <p key={field.id}>{field.label && <strong>{field.label} </strong>}{field.value}</p>
        : field.kind === 'choice' && onChoice
          ? <button key={field.id} type="button" disabled={disabled || field.action.disabled}
            onClick={() => onChoice(field.action.id)}>{field.action.label}</button>
          : field.kind === 'text' &&
        <label key={field.id}>{field.label}{field.multiline
          ? <textarea name={field.id} defaultValue={field.value} rows={5}
              required={!field.optional} autoFocus={form.fields[0] === field} />
          : <input name={field.id} defaultValue={field.value} required={!field.optional}
              autoFocus={form.fields[0] === field} />}</label>)}
      {form.image && <button type="button" onClick={() => setViewing(true)}>View Image</button>}
      {error && <p role="alert">{error}</p>}
      {form.submitLabel && <div className="module-form-actions">
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={disabled}>{form.submitLabel}</button>
      </div>}
    </form>
    {viewing && form.image && <ImageViewer src={form.image.source} alt={form.image.alt}
      onClose={() => setViewing(false)} />}
  </ImageDialog>;
}
