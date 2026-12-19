import { useState } from 'react';
import { faCartShopping } from '@fortawesome/free-solid-svg-icons/faCartShopping';
import { faRotateLeft } from '@fortawesome/free-solid-svg-icons/faRotateLeft';
import { faEye } from '@fortawesome/free-solid-svg-icons/faEye';
import { faHand } from '@fortawesome/free-solid-svg-icons/faHand';
import { faBoxArchive } from '@fortawesome/free-solid-svg-icons/faBoxArchive';
import { faBolt } from '@fortawesome/free-solid-svg-icons/faBolt';
import { faPencil } from '@fortawesome/free-solid-svg-icons/faPencil';
import { faTrash } from '@fortawesome/free-solid-svg-icons/faTrash';
import { ActionButton } from '../engine/controls/actionButton/ActionButton';
import type { InventoryRow } from '../engine/gameViews';
import { MenuIcon } from './MenuIcon';
import { ActionMenu } from './NarrationItem';
import './inventoryRows.css';

const commandIcons = { Examine: faEye, Equip: faHand, Unequip: faBoxArchive,
  Use: faBolt, Rename: faPencil, Discard: faTrash, Buy: faCartShopping, 'Sell Back': faRotateLeft };

/** Shows one row per carried stack or equipped item with a shared command menu. */
export function InventoryRows({ rows, disabled, onAction }: {
  rows: readonly InventoryRow[];
  disabled: boolean;
  onAction: (id: string) => void;
}) {
  const [context, setContext] = useState<{ row: string; request: number }>();
  if (!rows.length) return <p>No equipment carried.</p>;
  return <ul className="inventory-rows" aria-label="Equipment">
    {rows.map((row) => {
      const label = row.name + (row.quantity > (row.detail ? 0 : 1) ? ' ×' + row.quantity : '');
      return <li key={row.id} data-status={row.status} onContextMenu={(event) => {
        if (disabled) return;
        event.preventDefault();
        setContext({ row: row.id, request: (context?.request ?? 0) + 1 });
      }}>
        <div className="inventory-row-name">
          <ActionMenu label={label} disabled={disabled} compact={{ showLabel: true }} holdToOpen
            openRequest={context?.row === row.id ? context.request : undefined}
            choices={row.commands.map(({ kind, id }) => ({ action: id, label: kind }))}
            onSelect={onAction} />
          {row.detail && <span>{row.detail}</span>}
          {row.status && <span className="inventory-status">{row.status}</span>}
        </div>
        <div className="inventory-row-actions">
          {row.commands.map(({ kind, id, label }) =>
            <ActionButton key={id} label={kind} aria-label={label}
              icon={<MenuIcon definition={commandIcons[kind]} />} disabled={disabled}
              onClick={() => onAction(id)} />)}
        </div>
      </li>;
    })}
  </ul>;
}
