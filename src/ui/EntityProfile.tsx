import { useState, type ReactNode } from 'react';
import { faEye } from '@fortawesome/free-solid-svg-icons/faEye';
import { faPersonRunning } from '@fortawesome/free-solid-svg-icons/faPersonRunning';
import { faMask } from '@fortawesome/free-solid-svg-icons/faMask';
import { itemActionLabels, type ItemActionType } from '../engine/actionableItems';
import { ActionMenu } from './NarrationItem';
import type { GameViews } from '../engine/gameViews';
import { isImageReference } from '../engine/characterImages';
import { ImageViewer } from '../engine/controls/image/image';
import { ActionButton } from '../engine/controls/actionButton/ActionButton';
import { AttackIcon } from './AttackIcon';
import { MenuIcon } from './MenuIcon';

/** Renders an encounter's compact status, artwork action, and available choices. */
export function AdversaryRow({ encounter, showLabels, disabled, onAction, children }: {
  encounter: NonNullable<ReturnType<NonNullable<GameViews['encounter']>>>;
  showLabels: boolean;
  disabled: boolean;
  onAction: (id: string, action: ItemActionType) => void;
  children: ReactNode;
}) {
  const [viewing, setViewing] = useState(false);
  const artwork = encounter.image ?? (encounter.icon && isImageReference(encounter.icon) ? encounter.icon : undefined);
  const interaction = encounter.interaction;
  /** Reuses the exact same icon in both encounter surfaces. */
  function icon(action: ItemActionType) {
    if (action === 'attack') return <AttackIcon />;
    return <MenuIcon definition={action === 'flee' ? faPersonRunning : action === 'stealth' ? faMask : faEye} />;
  }
  return <section className="entity-profile" aria-label={encounter.name}>
    <div className="encounter-row">
      {interaction && !encounter.status ? <p className="encounter-sentence">
        {interaction.before}<ActionMenu label={interaction.item.phrase} disabled={disabled} inline
          choices={interaction.item.actions.map((action) => ({ action, label: itemActionLabels[action],
            content: <>{icon(action)} {itemActionLabels[action]}</> }))}
          onSelect={(action) => onAction(interaction.item.id, action)} />{interaction.after}
      </p> : <h3>{encounter.name}{encounter.status && ' — ' + encounter.status}</h3>}
      <div className="encounter-actions">
        {interaction?.item.actions.map((action) => <ActionButton key={action} label={itemActionLabels[action]}
          icon={icon(action)} disabled={disabled} showLabel={showLabels}
          onClick={() => onAction(interaction.item.id, action)} />)}
        {!interaction && artwork && <ActionButton label="View Image" icon={<MenuIcon definition={faEye} />}
          showLabel={showLabels} onClick={() => setViewing(true)} />}
        {children}
      </div>
    </div>
    {encounter.notice && <p>{encounter.notice}</p>}
    {viewing && artwork && <ImageViewer src={artwork} alt={encounter.imageAlt ?? encounter.name}
      viewerStyle={encounter.imageStyle} onClose={() => setViewing(false)} />}
  </section>;
}
