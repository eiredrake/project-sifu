import { faExclamation } from '@fortawesome/free-solid-svg-icons/faExclamation';
import { useRef, useState, type ReactElement } from 'react';
import type { ModuleForm, ModuleFormControls } from '../engine/moduleForm';
import { MenuIcon } from './MenuIcon';

type ModuleFormViewProps = {
  readonly form: ModuleForm;
  readonly disabled: boolean;
  readonly getControls?: (values: Readonly<Record<string, string>>) => ModuleFormControls;
  readonly onDraft: (fieldId: string, value: string) => void;
  readonly onSubmit: (data: FormData, actionId?: string) => Promise<void>;
};

/**
 * Presents a module form and the controls available for the current draft.
 * @param props - The form, disabled state, and module callbacks.
 * @returns The editable fields and available navigation buttons.
 */
export function ModuleFormView({
  form, disabled, getControls, onSubmit, onDraft,
}: ModuleFormViewProps): ReactElement {
  const [values, setValues] = useState(() => Object.fromEntries(
    form.fields.flatMap((field) => field.kind === 'text' ? [[field.id, field.value]] : []),
  ));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const controls = getControls
    ? getControls(values)
    : { primary: { id: 'submit', label: form.submitLabel } };
  const { back, next } = controls;
  const primary = next ? { ...next, label: 'Next' } : controls.primary;
  const blocked = disabled || isSubmitting;

  /**
   * Sends the current draft and selected control to the module.
   * @param element - The mounted form holding the draft.
   * @param action - An available form control.
   */
  async function submit(
    element: HTMLFormElement | null, action: ModuleFormControls['primary'],
  ): Promise<void> {
    if (!element || !action || action.disabled || disabled || submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      await onSubmit(new FormData(element), getControls ? action.id : undefined);
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      void submit(event.currentTarget, primary);
    }} onChange={(event) => {
      setValues(Object.fromEntries([...new FormData(event.currentTarget)].map(([id, value]) =>
        [id, typeof value === 'string' ? value : value.name],
      )));
    }}>
      <fieldset className={form.layout === 'columns' ? 'theme-settings module-form-columns' : 'theme-settings'}
        disabled={blocked}>
        <legend>{form.title}</legend>
        {form.fields.map((field) => (
          <label key={field.id}>
            {field.label}
            {field.kind === 'text'
              ? <input name={field.id} defaultValue={field.value}
                onChange={(event) => onDraft(field.id, event.currentTarget.value)} />
              : field.kind === 'file'
                ? <input type="file" name={field.id} accept={field.accept} />
                : <input value={field.value} readOnly />}
          </label>
        ))}
        {(back || primary) && (
          <div className="module-form-actions">
            {back && (
              <button type="button" disabled={back.disabled}
                onClick={(event) => { void submit(event.currentTarget.form, back); }}>
                {back.label}
              </button>
            )}
            {primary && (
              <button type="submit" disabled={primary.disabled}>
                {primary.label}
                {primary.icon === 'gold-exclamation' && <MenuIcon definition={faExclamation} />}
              </button>
            )}
          </div>
        )}
      </fieldset>
    </form>
  );
}
