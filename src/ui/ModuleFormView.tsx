import { ImageDialog } from '../engine/controls/imagePicker/imagePicker';
import { InventoryRows } from './InventoryRows';
import { ItemSummary } from './ItemSummary';
import { TraitChoice } from './TraitChoice';
import { Rating } from '../engine/controls/rating/rating';
import { faExclamation } from '@fortawesome/free-solid-svg-icons/faExclamation';
import { useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { ModuleForm, ModuleFormControls } from '../engine/moduleForm';
import { MenuIcon } from './MenuIcon';

type ModuleFormViewProps = {
  readonly form: ModuleForm;
  readonly disabled: boolean;
  readonly characterImages?: ReactNode;
  readonly sheet?: boolean;
  readonly panelContent?: (title: string) => ReactNode;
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
  form, disabled, getControls, onSubmit, onDraft, onAction, characterImages, sheet, panelContent,
}: ModuleFormViewProps): ReactElement {
  const formElement = useRef<HTMLFormElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [values, setValues] = useState(() => Object.fromEntries(
    form.fields.flatMap((field) => field.kind === 'text' ? [[field.id, field.value]] : []),
  ));
  const tabId = useId();
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [panelIndex, setPanelIndex] = useState(0);
  const panels = form.panels ?? [];
  const activePanel = Math.min(panelIndex, panels.length - 1);
  const hasNextPanel = activePanel >= 0 && activePanel < panels.length - 1;
  const panelFields = new Set(panels.flatMap(({ rows }) => rows.flat()));
  const fields = new Map(form.fields.map((field) => [field.id, field]));
  const titleField = fields.get(form.header?.titleField ?? '');
  const counterField = fields.get(form.header?.counterField ?? '');
  const hasHeader = titleField?.kind === 'text' && counterField?.kind === 'display' &&
    typeof counterField.value === 'number';
  const hasTabs = hasHeader || sheet;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const controls = getControls
    ? getControls(values)
    : { primary: { id: 'submit', label: form.submitLabel } };
  const { back, next } = controls;
  const primary = next ? { ...next, label: 'Next' } : controls.primary;
  const blocked = disabled || isSubmitting;
  const primaryInTabs = !sheet && hasHeader && form.primaryPlacement === 'tabs';
  const inventoryCounter = panels[activePanel]?.rows.flat().map((id) => fields.get(id))
    .find((field) => field?.kind === 'inventory-list');
  const confirmation = primary?.confirmation;

  const counter = hasHeader && <output className="module-form-counter" aria-label={counterField.label}>
    <strong>{counterField.value}</strong><span>{counterField.label}</span>
  </output>;

  /** Checks the same navigation constraints for the tabs and the step buttons. */
  function canNavigate(index: number): boolean {
    if (blocked || index < 0 || index >= panels.length) return false;
    if (index < activePanel) return !back?.disabled;
    return index === activePanel || !next?.disabled;
  }

  /** Changes only the visible panel, leaving the mounted draft fields intact. */
  function navigate(index: number): void {
    if (canNavigate(index)) setPanelIndex(index);
  }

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
    if (field.kind === 'inventory-list') {
      return <section key={field.id} className="module-starting-inventory">
        <h3>{field.label}</h3>
        <InventoryRows rows={field.rows} disabled={blocked} onAction={onAction} />
      </section>;
    }
    if (field.kind === 'trait-list') {
      return <div key={field.id} className="module-trait-list">
        <h3>{field.label}</h3>
        {field.items.length ? <ul>{field.items.map((item) => (
          <TraitChoice key={item.id} item={item} onAction={onAction} disabled={blocked} />
        ))}</ul> : <p>None</p>}
      </div>;
    }
    if (field.kind === 'choice-select') {
      const selected = field.options.find(({ actionId }) => actionId === field.selected);
      return <div key={field.id} className="module-form-choice">
        <label>{field.label}
          <select value={field.selected} onChange={(event) => onAction(event.currentTarget.value)}>
            {field.options.map(({ actionId, label }) => <option key={actionId} value={actionId}>{label}</option>)}
          </select>
        </label>
        {selected && <><span>{selected.description}</span><span>{selected.preview}</span></>}
      </div>;
    }
    if (field.kind === 'choice') {
      return <div key={field.id} className="module-form-choice">
        <strong>{field.label}</strong>
        <span>{field.description}</span>
        <span>{field.preview}</span>
        <button type="button" disabled={field.action.disabled}
          aria-label={field.action.label + ' ' + field.label}
          onClick={() => onAction(field.action.id)}>{field.action.label}</button>
      </div>;
    }
    if (field.kind === 'display' && field.items) {
      return <div key={field.id} className="module-form-item-summary">
        <ItemSummary summary={field.value} items={field.items} />
      </div>;
    }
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
          ? <input name={field.id} {...(field.id === form.header?.titleField
            ? { value: field.value } : { defaultValue: field.value })}
            onChange={(event) => onDraft(field.id, event.currentTarget.value)} />
          : field.kind === 'file'
            ? <input type="file" name={field.id} accept={field.accept} />
            : <input type={typeof field.value === 'number' ? 'number' : 'text'}
              value={field.value} readOnly />}
      </label>
    );
  }

  return (
    <form ref={formElement} onSubmit={(event) => {
      event.preventDefault();
      if (hasNextPanel || primary?.disabled || sheet || primaryInTabs) return;
      if (primary?.confirmation) setConfirming(true);
      else void submit(event.currentTarget, primary);
    }} onChange={(event) => {
      setValues(Object.fromEntries([...new FormData(event.currentTarget)].map(([id, value]) =>
        [id, typeof value === 'string' ? value : value.name],
      )));
    }}>
      <fieldset className={form.layout === 'columns' ? 'theme-settings module-form-columns' : 'theme-settings'}
        disabled={blocked}>
        <legend>{form.title}</legend>
        {panels.length ? <>
          {hasHeader && (primaryInTabs ? renderField(titleField) : <div className="module-form-header">
            {renderField(titleField)}
            {counter}
          </div>)}
          <div className="module-form-shared">
            {form.fields.filter(({ id }) => !panelFields.has(id) &&
              (!hasHeader || (id !== titleField.id && id !== counterField.id))).map(renderField)}
          </div>
          {hasTabs && <div className={primaryInTabs ? 'module-creation-toolbar' : undefined}>
            <div className="module-form-tabs" role="tablist"
            aria-label={sheet ? 'Character Sheet sections' : 'Character creation sections'}>
            {panels.map(({ title }, index) => (
              <button key={index} id={tabId + '-tab-' + index} type="button" role="tab"
                ref={(element) => { tabButtons.current[index] = element; }}
                aria-controls={tabId + '-panel-' + index} aria-selected={index === activePanel}
                tabIndex={index === activePanel ? 0 : -1} disabled={!canNavigate(index)}
                onClick={() => navigate(index)} onKeyDown={(event) => {
                  const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
                  const target = event.key === 'Home' ? 0 : event.key === 'End' ? panels.length - 1
                    : direction ? (index + direction + panels.length) % panels.length : index;
                  if (target === index || !canNavigate(target)) return;
                  event.preventDefault();
                  navigate(target);
                  tabButtons.current[target]?.focus();
                }}>{title}</button>
            ))}
            </div>
            {form.header?.nameAction && <button type="button" disabled={blocked || form.header.nameAction.disabled}
              onClick={() => { if (form.header?.nameAction) onAction(form.header.nameAction.id); }}>
              {form.header.nameAction.label}
            </button>}
            {primaryInTabs && <div className="module-creation-finish">
              {primary && <button type="button" disabled={primary.disabled} onClick={() => {
                if (confirmation) setConfirming(true);
                else void submit(formElement.current, primary);
              }}>{primary.label}
                {primary.icon === 'gold-exclamation' && <MenuIcon definition={faExclamation} />}
              </button>}
              {inventoryCounter?.kind === 'inventory-list' &&
                <output className="module-form-counter module-inventory-counter" aria-label="Starting gear"
                  aria-live="polite">
                  <span>{inventoryCounter.counter.primary}</span>
                  <span>{inventoryCounter.counter.secondary}</span>
                </output>}
              {counter}
            </div>}
          </div>}
          {panels.map(({ title, rows, layout }, index) => (
            <section key={index} className={'module-form-panel' + (layout ? ' module-form-' + layout : '')}
              hidden={index !== activePanel}
              id={hasTabs ? tabId + '-panel-' + index : undefined}
              role={hasTabs ? 'tabpanel' : undefined}
              aria-labelledby={hasTabs ? tabId + '-tab-' + index : undefined}
              aria-label={hasTabs ? undefined : title}>
              <h2>{title}</h2>
              {layout === 'character-images' && index === activePanel && characterImages}
              {rows.map((row, rowIndex) => (
                <div className="module-form-row" key={rowIndex}>
                  {row.flatMap((id) => {
                    const field = fields.get(id);
                    return field ? [renderField(field)] : [];
                  })}
                </div>
              ))}
              {index === activePanel && panelContent?.(title)}
            </section>
          ))}
        </> : form.fields.map(renderField)}
        {!sheet && (!hasNextPanel || primaryInTabs) && controls.message && <p role="status">{controls.message}</p>}
        {!sheet && (back || primary || activePanel >= 0) && (
          <div className="module-form-actions">
            {controls.auxiliary && <button type="button" disabled={controls.auxiliary.disabled}
              onClick={() => { if (controls.auxiliary) onAction(controls.auxiliary.id); }}>
              {controls.auxiliary.label}
            </button>}
            {activePanel > 0 ? <button type="button" disabled={!canNavigate(activePanel - 1)}
              onClick={() => navigate(activePanel - 1)}>Back</button> : back && (
              <button type="button" disabled={back.disabled}
                onClick={(event) => { void submit(event.currentTarget.form, back); }}>
                {back.label}
              </button>
            )}
            {hasNextPanel ? <button type="button" className="module-form-next"
              disabled={!canNavigate(activePanel + 1)}
              onClick={(event) => {
                event.preventDefault();
                navigate(activePanel + 1);
              }}>Next</button> : !primaryInTabs && primary && (
              <button type="submit" disabled={primary.disabled}>
                {primary.label}
                {primary.icon === 'gold-exclamation' && <MenuIcon definition={faExclamation} />}
              </button>
            )}
          </div>
        )}
      </fieldset>
      {confirming && primary?.confirmation && <ImageDialog title={primary.confirmation.message}
        lightDismiss onClose={() => setConfirming(false)}>
        <div className="module-form-actions">
          <button type="button" autoFocus onClick={() => setConfirming(false)}>{primary.confirmation.cancel}</button>
          <button type="button" disabled={blocked || primary.disabled} onClick={() => {
            setConfirming(false);
            void submit(formElement.current, primary);
          }}>{primary.confirmation.accept}</button>
        </div>
      </ImageDialog>}
    </form>
  );
}
