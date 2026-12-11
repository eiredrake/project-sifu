import { useEffect, useId, useRef, useState } from 'react';
import { itemActionLabels, type ActionableItem, type ItemActionType } from '../engine/actionableItems';

/** Renders an inline item and a disclosure containing its available actions. */
export function NarrationItem({ item, disabled, onSelect }: {
  item: ActionableItem;
  disabled: boolean;
  onSelect: (id: string, action: ItemActionType) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    firstAction.current?.focus();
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
    <button type="button" className="narration-action" ref={trigger} disabled={disabled}
      aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>{item.phrase}</button>
    {open && <span className="narration-item-options" id={menuId}
      role="group" aria-label={item.phrase + ' actions'}>
      {item.actions.map((action, index) => <button type="button" key={action}
        ref={index === 0 ? firstAction : undefined} disabled={disabled} onClick={() => {
          setOpen(false);
          trigger.current?.focus();
          onSelect(item.id, action);
        }}>{itemActionLabels[action]}</button>)}
    </span>}
  </span>;
}
