import { useState, type ReactNode } from 'react';
import { faEye } from '@fortawesome/free-solid-svg-icons/faEye';
import type { GameViews } from '../engine/gameViews';
import { isImageReference } from '../engine/characterImages';
import { ImageViewer } from '../engine/controls/image/image';
import { ActionButton } from '../engine/controls/actionButton/ActionButton';
import { MenuIcon } from './MenuIcon';

/** Renders an encounter's compact status, artwork action, and available choices. */
export function AdversaryRow({ encounter, showLabels, children }: {
  encounter: NonNullable<ReturnType<NonNullable<GameViews['encounter']>>>;
  showLabels: boolean;
  children: ReactNode;
}) {
  const [viewing, setViewing] = useState(false);
  const artwork = encounter.image ?? (encounter.icon && isImageReference(encounter.icon) ? encounter.icon : undefined);
  return <section className="entity-profile" aria-label={encounter.name}>
    <div className="encounter-row">
      <h3>{encounter.name}{encounter.status && ' — ' + encounter.status}</h3>
      <div className="encounter-actions">
        {artwork && <ActionButton label="View Image" icon={<MenuIcon definition={faEye} />}
          showLabel={showLabels} onClick={() => setViewing(true)} />}
        {children}
      </div>
    </div>
    {encounter.notice && <p>{encounter.notice}</p>}
    {viewing && artwork && <ImageViewer src={artwork} alt={encounter.imageAlt ?? encounter.name}
      viewerStyle={encounter.imageStyle} onClose={() => setViewing(false)} />}
  </section>;
}
