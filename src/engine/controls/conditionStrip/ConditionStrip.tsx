import { useState } from 'react';
import { ImageDialog } from '../imagePicker/ImagePickerView';
import { faMoon } from '@fortawesome/free-solid-svg-icons/faMoon';
import { faBandage } from '@fortawesome/free-solid-svg-icons/faBandage';
import { faSkull } from '@fortawesome/free-solid-svg-icons/faSkull';
import { faVirus } from '@fortawesome/free-solid-svg-icons/faVirus';
import { faBolt } from '@fortawesome/free-solid-svg-icons/faBolt';
import { faBrain } from '@fortawesome/free-solid-svg-icons/faBrain';
import { faDroplet } from '@fortawesome/free-solid-svg-icons/faDroplet';
import { faHeart } from '@fortawesome/free-solid-svg-icons/faHeart';
import { faUtensils } from '@fortawesome/free-solid-svg-icons/faUtensils';
import { MenuIcon } from '../../../ui/MenuIcon';
import type { ConditionMeter, ConditionStripModel } from './conditionModel';
import './conditionStrip.css';

const icons = { heart: faHeart, bolt: faBolt, mind: faBrain, utensils: faUtensils, droplet: faDroplet,
  bandage: faBandage, virus: faVirus, skull: faSkull, moon: faMoon };

/** Renders the same accessible meter in the resource and survival rows. */
function Meter({ meter, showValues }: { meter: ConditionMeter; showValues?: boolean }) {
  const { label, icon, tone, current, maximum } = meter;
  const value = Math.min(maximum, Math.max(0, current));
  return <div className="condition-pool" data-tone={tone}>
    <div className="condition-pool-label">
      <MenuIcon definition={icons[icon]} />
      <span>{label}</span>{showValues && <strong>{current}/{maximum}</strong>}
    </div>
    <div className="condition-meter" role="meter" aria-label={label}
      aria-valuemin={0} aria-valuemax={maximum} aria-valuenow={value}
      aria-valuetext={current + ' out of ' + maximum}>
      <span style={{ inlineSize: (maximum > 0 ? 100 * value / maximum : 0) + '%' }} />
    </div>
  </div>;
}

/** Shows module-owned conditions without applying gameplay rules. */
export function ConditionStrip({ model }: { model: ConditionStripModel }) {
  const [selected, setSelected] = useState<string>();
  const badge = model.badges?.find(({ id }) => id === selected);
  return <div className="condition-strip" role="group" aria-label="Character condition">
    <div className="condition-meters">
      {model.meters.map((meter) => <Meter key={meter.id} meter={meter} showValues />)}
    </div>
    {Boolean(model.needs?.length) && <div className="condition-meters condition-needs">
      {model.needs?.map((meter) => <Meter key={meter.id} meter={meter} />)}
    </div>}
    {Boolean(model.statuses?.length) && <div className="condition-statuses" aria-live="polite">
      {model.statuses?.map(({ id, text, icon, state }) =>
        <span key={id} data-state={state}><MenuIcon definition={icons[icon]} />{text}</span>)}
    </div>}
    {Boolean(model.badges?.length) && <ul className="condition-badges" aria-label="Active conditions">
      {model.badges?.map(({ id, label, icon, details }) =>
        <li key={id}>{details?.length ? <button type="button" aria-haspopup="dialog"
          onClick={() => setSelected(id)}><MenuIcon definition={icons[icon]} />{label}</button>
          : <><MenuIcon definition={icons[icon]} />{label}</>}</li>)}
    </ul>}
    {badge?.details && <ImageDialog title={badge.label} lightDismiss className="condition-details"
      onClose={() => setSelected(undefined)}>
      <ul>{badge.details.map(({ id, name, bodyPart, source, effect, treatment }) => <li key={id}>
        <strong>{name}{bodyPart ? ' · ' + bodyPart : ''}</strong>
        {source && <p>{source}</p>}
        <p>{effect} {treatment}</p>
      </li>)}</ul>
    </ImageDialog>}
  </div>;
}
