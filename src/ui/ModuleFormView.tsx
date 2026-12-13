import { Rating } from '../engine/controls/rating/rating';
import { faExclamation } from '@fortawesome/free-solid-svg-icons/faExclamation';
import { useRef, useState, type ReactElement } from 'react';
import type { ModuleForm, ModuleFormControls } from '../engine/moduleForm';
import { MenuIcon } from './MenuIcon';

type ModuleFormViewProps = {
  readonly form: ModuleForm;
  readonly disabled: boolean;
  readonly getControls?: (values: Readonly<Record<string, string>>) => ModuleFormControls;
  readonly onAction: (actionId: string) => void;
  readonly onDraft: (fieldId: string, value: string) => void;
  readonly onSubmit: (data: FormData, actionId?: string) => Promise<void>;
};

/**
 * Presents a module form and the controls available for the current draft.
 * @param props - The form, disabled state, and module callbacks.
 * @returns The editable fields and available navigation buttons.
 */
export function ModuleFormView({
  form, disabled, getControls, onSubmit, onDraft, onAction,
}: ModuleFormViewProps): ReactElement {
  const [values, setValues] = useState(() => Object.fromEntries(
    form.fields.flatMap((field) => field.kind === 'text' ? [[field.id, field.value]] : []),
  ));
  const [panelIndex, setPanelIndex] = useState(0);
  const panels = form.panels ?? [];
  const activePanel = Math.min(panelIndex, panels.length - 1);
  const hasNextPanel = activePanel >= 0 && activePanel < panels.length - 1;
  const panelFields = new Set(panels.flatMap(({ rows }) => rows.flat()));
  const fields = new Map(form.fields.map((field) => [field.id, field]));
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

  /** Renders one module-authored field and binds editable text to the saved draft. */
  function renderField(field: ModuleForm['fields'][number]): ReactElement {
    if (field.kind === 'display' && field.rating) {
      return <div key={field.id} className="module-form-rating">
        <span>{field.label}</span>
        <Rating model={field.rating} disabled={blocked} onAction={onAction} />
      </div>;
    }
    return (
      <label key={field.id}>
        {field.label}
        {field.kind === 'text'
          ? <input name={field.id} defaultValue={field.value}
            onChange={(event) => onDraft(field.id, event.currentTarget.value)} />
          : field.kind === 'file'
            ? <input type="file" name={field.id} accept={field.accept} />
            : <input type={typeof field.value === 'number' ? 'number' : 'text'}
              value={field.value} readOnly />}
      </label>
    );
  }

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      if (!hasNextPanel) void submit(event.currentTarget, primary);
    }} onChange={(event) => {
      setValues(Object.fromEntries([...new FormData(event.currentTarget)].map(([id, value]) =>
        [id, typeof value === 'string' ? value : value.name],
      )));
    }}>
      <fieldset className={form.layout === 'columns' ? 'theme-settings module-form-columns' : 'theme-settings'}
        disabled={blocked}>
        <legend>{form.title}</legend>
        {panels.length ? <>
          <div className="module-form-shared">
            {form.fields.filter(({ id }) => !panelFields.has(id)).map(renderField)}
          </div>
          {panels.map(({ title, rows }, index) => (
            <section key={index} className="module-form-panel" hidden={index !== activePanel}
              aria-label={title}>
              <h2>{title}</h2>
              {rows.map((row, rowIndex) => (
                <div className="module-form-row" key={rowIndex}>
                  {row.flatMap((id) => {
                    const field = fields.get(id);
                    return field ? [renderField(field)] : [];
                  })}
                </div>
              ))}
            </section>
          ))}
        </> : form.fields.map(renderField)}
        {(back || primary || activePanel >= 0) && (
          <div className="module-form-actions">
            {activePanel > 0 ? <button type="button"
              onClick={() => setPanelIndex(activePanel - 1)}>Back</button> : back && (
              <button type="button" disabled={back.disabled}
                onClick={(event) => { void submit(event.currentTarget.form, back); }}>
                {back.label}
              </button>
            )}
            {hasNextPanel ? <button type="button" className="module-form-next"
              onClick={(event) => {
                event.preventDefault();
                setPanelIndex(activePanel + 1);
              }}>Next</button> : primary && (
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
