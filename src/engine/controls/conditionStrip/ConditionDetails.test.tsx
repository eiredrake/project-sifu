import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { activeConditions } from '../../../modules/neighborhoodWatch/conditions';
import { createInitialState } from '../../../modules/neighborhoodWatch/state';
import { addTrauma } from '../../../modules/neighborhoodWatch/traumas';
import { ConditionStrip } from './ConditionStrip';
import { ConditionDetails } from './ConditionDetails';

test('the Dashboard shows one badge per active category while the shared list shows every injury', () => {
  const cut = addTrauma(createInitialState('Barry'), 'slash', 'Sickle', 'arm');
  const bruised = addTrauma(cut, 'bruise', 'Mugger');
  const broken = addTrauma(bruised, 'limb', 'Fall', 'arm');
  const ill = addTrauma(broken, 'infection', 'Flooded Drain');
  const poisoned = addTrauma(ill, 'poisoning', 'Snake');
  const badges = activeConditions(poisoned.character.fields);
  expect(badges.map(({ details }) => details?.length)).toEqual([3, 1, 1]);
  const strip = renderToStaticMarkup(<ConditionStrip model={{ meters: [], badges }} />);
  for (const { label } of badges) expect(strip.split(label)).toHaveLength(2);

  const list = renderToStaticMarkup(<ConditionDetails details={badges.flatMap(({ details }) => details ?? [])} />);
  for (const text of ['Slash Wound · arm', 'Impact Wound', 'Broken Limb · arm', 'Minor Disease', 'Dangerous Poison',
    '−1 to attack rolls.', 'Seek medical attention at a hospital to heal this wound.', 'Use 1 Antitoxin or seek treatment at a hospital.']) {
    expect(list).toContain(text);
  }
});

test('empty details are blank and missing effect or treatment uses the red status label', () => {
  expect(renderToStaticMarkup(<ConditionDetails details={[]} />)).toBe('');
  const markup = renderToStaticMarkup(<ConditionDetails details={[{ id: '1', name: 'Old Wound' }]} />);
  expect(markup.match(/class="condition-unimplemented">not implemented yet/g)).toHaveLength(2);
});
