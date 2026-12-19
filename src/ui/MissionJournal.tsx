import type { Mission } from '../engine/missions';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';

/** Displays module missions and remote offers without applying their rules. */
export function MissionJournal({ missions, disabled, notice, onAction, onClose }: {
  missions: readonly Mission[]; disabled: boolean; notice: string;
  onAction: (id: string) => void; onClose: () => void;
}) {
  return <ImageDialog title="Missions" className="game-log-dialog" onClose={onClose}>
    <div className="game-log-scroll">
      {notice && <p role="status">{notice}</p>}
      {!missions.length && <p>No missions yet.</p>}
      {missions.map((mission) => <article key={mission.id}>
        <h3>{mission.title}</h3>
        <p>{mission.status}</p>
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
    </div>
  </ImageDialog>;
}
