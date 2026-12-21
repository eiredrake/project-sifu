import { faHandshake } from '@fortawesome/free-solid-svg-icons/faHandshake';
import { MenuIcon } from './MenuIcon';
import './questLog.css';
import type { Mission } from '../engine/missions';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';

/** Displays module missions and remote offers without applying their rules. */
export function MissionJournal({ missions, disabled, notice, onAction, onClose }: {
  missions: readonly Mission[]; disabled: boolean; notice: string;
  onAction: (id: string) => void; onClose: () => void;
}) {
  const groups = [
    { heading: 'Active quests', entries: missions.filter(({ status }) => status === 'accepted') },
    { heading: 'Quest offers', entries: missions.filter(({ status }) => status === 'offered' || status === 'deferred') },
    { heading: 'Completed quests', entries: missions.filter(({ status }) => status === 'complete') },
  ];

  return <ImageDialog title="Quest Log" className="game-log-dialog" onClose={onClose}>
    <div className="game-log-scroll quest-log">
      <div className="dialog-heading-icon quest-log-icon"><MenuIcon definition={faHandshake} /></div>
      {notice && <p role="status">{notice}</p>}
      {groups.map(({ heading, entries }) => heading === 'Quest offers' && !entries.length ? null :
        <section key={heading} className="quest-log-group" aria-label={heading}>
          <h3>{heading}</h3>
          {!entries.length && <p>None yet.</p>}
          {entries.map((mission) => <article key={mission.id}>
            <h4>{mission.title}</h4>
            {mission.communication && <p>{mission.communication.channel === 'radio' ? 'Radio' : 'Cellphone'}
              {' · '}{mission.communication.sender}{' · '}{mission.communication.message}</p>}
            <p>{mission.description}</p>
            <ul>{mission.objectives.map((objective) => <li key={objective.id}>
              {objective.complete ? 'Complete · ' : ''}{objective.label}
              {objective.optional && ' (optional)'}
              {objective.alternativeGroup && ' (alternative)'}
            </li>)}</ul>
            <div className="roll-controls">{mission.actions?.map(({ id, label }) =>
              <button key={id} type="button" disabled={disabled} onClick={() => onAction(id)}>{label}</button>)}</div>
          </article>)}
        </section>)}
    </div>
  </ImageDialog>;
}
