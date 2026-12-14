import { ItemSummary } from './ItemSummary';
import { useEffect, useId, useRef, useState } from 'react';
import { itemActionLabels, type ActionableItem, type ItemActionType } from '../engine/actionableItems';

/** Renders an inline item and a disclosure containing its available actions. */
export function NarrationItem({ item, disabled, onSelect }: {
  item: ActionableItem;
  disabled: boolean;
  onSelect: (id: string, action: ItemActionType) => void;
}) {
  return <ActionMenu label={item.phrase} disabled={disabled} inline
    choices={item.actions.map((action) => ({ action, label: itemActionLabels[action] }))}
    onSelect={(action) => onSelect(item.id, action)} />;
}

/** Opens a menu of module-supplied choices and dispatches only a selected choice. */
export function ActionMenu<Action extends string>({ label, choices, disabled, inline, description, items, onSelect }: {
  label: string;
  choices: readonly { action: Action; label: string }[];
  disabled: boolean;
  inline?: boolean;
  description?: string;
  items?: readonly string[];
  onSelect: (action: Action) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    (firstAction.current ?? popup.current)?.focus();
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    const dismissWithEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissWithEscape, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissWithEscape, true);
    };
  }, [open]);

  return <span className="narration-item" ref={container}>
    <button type="button" className={inline ? 'narration-action' : undefined} ref={trigger} disabled={disabled}
      aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>{label}</button>
    {open && <span className={inline ? 'narration-item-options' : 'narration-item-options location-action-choices'} id={menuId}
      role="group" aria-label={label + ' actions'} ref={popup} tabIndex={-1}>
      {items ? <ItemSummary summary={description} items={items} />
        : description && <span className="action-menu-description">{description}</span>}
      {choices.map(({ action, label }, index) => <button type="button" key={action}
        ref={index === 0 ? firstAction : undefined} disabled={disabled} onClick={() => {
          setOpen(false);
          trigger.current?.focus();
          onSelect(action);
        }}>{label}</button>)}
    </span>}
  </span>;
}
