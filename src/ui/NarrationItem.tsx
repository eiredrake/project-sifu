import { ActionButton } from '../engine/controls/actionButton/ActionButton';
import { ItemSummary } from './ItemSummary';
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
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
export function ActionMenu<Action extends string>({ label, choices, disabled, inline, description, items, onSelect, triggerContent, compact, openRequest, holdToOpen }: {
  label: string;
  choices: readonly { action: Action; label: string; unavailable?: boolean; content?: ReactNode }[];
  disabled: boolean;
  inline?: boolean;
  description?: string;
  items?: readonly string[];
  triggerContent?: ReactNode;
  openRequest?: number;
  holdToOpen?: boolean;
  compact?: { icon?: ReactNode; image?: string; status?: ReactNode; showLabel?: boolean };
  onSelect: (action: Action) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const firstAvailable = choices.findIndex(({ unavailable }) => !unavailable);
  const previousRequest = useRef(openRequest);
  useLayoutEffect(() => {
    if (openRequest !== undefined && openRequest !== previousRequest.current && !disabled) setOpen(true);
    previousRequest.current = openRequest;
  }, [openRequest, disabled]);

  useLayoutEffect(() => {
    const menu = popup.current;
    const anchor = trigger.current;
    if (!open || !menu || !anchor) return;
    const visual = window.visualViewport;

    /** Fits the popup above or below the anchor within the visible viewport. */
    function position(): void {
      if (!menu || !anchor) return;
      const bounds = anchor.getBoundingClientRect();
      const left = visual?.offsetLeft ?? 0;
      const top = visual?.offsetTop ?? 0;
      const right = left + (visual?.width ?? document.documentElement.clientWidth);
      const bottom = top + (visual?.height ?? window.innerHeight);
      const gutter = 8;
      menu.style.maxWidth = Math.max(0, Math.min(right - left - 2 * gutter, 352)) + 'px';
      const below = Math.max(0, bottom - bounds.bottom - 2 * gutter);
      const above = Math.max(0, bounds.top - top - 2 * gutter);
      const placeBelow = menu.scrollHeight <= below || below >= above;
      menu.style.maxHeight = Math.min(bottom - top - 2 * gutter, Math.max(44,
        placeBelow ? below : above)) + 'px';
      menu.style.left = Math.max(left + gutter, Math.min(bounds.left,
        right - menu.offsetWidth - gutter)) + 'px';
      const preferredTop = placeBelow ? bounds.bottom + gutter : bounds.top - gutter - menu.offsetHeight;
      menu.style.top = Math.max(top + gutter, Math.min(preferredTop,
        bottom - menu.offsetHeight - gutter)) + 'px';
    }
    position();
    (firstAction.current ?? menu).focus({ preventScroll: true });
    document.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    visual?.addEventListener('resize', position);
    visual?.addEventListener('scroll', position);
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
      document.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
      visual?.removeEventListener('resize', position);
      visual?.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissWithEscape, true);
    };
  }, [open]);

  return <span className="narration-item" ref={container}>
    {compact ? <ActionButton label={label} tooltip={description ?? label} aria-label={label}
      buttonRef={trigger} disabled={disabled} aria-expanded={open} aria-controls={menuId}
      onClick={() => setOpen(!open)} onHold={holdToOpen ? () => setOpen(true) : undefined} {...compact} /> :
    <button type="button" className={inline ? 'narration-action' : undefined} ref={trigger} disabled={disabled}
      aria-label={label} title={description ?? label} aria-expanded={open} aria-controls={menuId}
      onClick={() => setOpen(!open)}>{triggerContent ?? label}</button>}
    {open && <span className="narration-item-options" id={menuId}
      role="group" aria-label={label + ' actions'} ref={popup} tabIndex={-1}>
      {items ? <ItemSummary summary={description} items={items} />
        : description && <span className="action-menu-description">{description}</span>}
      {choices.map(({ action, label, unavailable, content }, index) => <button type="button" key={action}
        ref={index === firstAvailable ? firstAction : undefined} disabled={disabled || unavailable} onClick={() => {
          setOpen(false);
          trigger.current?.focus();
          onSelect(action);
        }}>{content ?? label}</button>)}
    </span>}
  </span>;
}
