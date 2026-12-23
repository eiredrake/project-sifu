import type { ConditionDetail } from './conditionModel';
import './conditionStrip.css';

/** Shows the same module-authored trauma details on the sheet and Dashboard. */
export function ConditionDetails({ details }: { details: readonly ConditionDetail[] }) {
  if (!details.length) return null;
  const pending = <strong className="condition-unimplemented">not implemented yet</strong>;
  return <ul className="condition-detail-list">{details.map(({ id, name, bodyPart, source, effect, omitEffect, treatment }) =>
    <li key={id}>
      <strong>{name}{bodyPart ? ' · ' + bodyPart : ''}</strong>
      {source && <p>{source}</p>}
      {!omitEffect && <p>Effect: {effect || pending}</p>}
      <p>Treatment: {treatment || pending}</p>
    </li>)}</ul>;
}
