import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { offeredDirection, DirectionGrid } from './directionGrid';

test('keeps all nine buttons visible with unavailable directions disabled', () => {
  const grid = renderToStaticMarkup(<DirectionGrid exits={[
    { direction: 'E', label: 'East', description: 'East — Rubble', unavailable: true, onSelect() {} },
    { direction: 'S', label: 'South', onSelect() {} },
  ]} renderVerticalMenu={() => null} />);
  const buttons = grid.match(/<button[^>]*>/g) ?? [];
  expect(buttons).toHaveLength(9);
  expect(buttons.filter((button) => button.includes('disabled=""'))).toHaveLength(8);
  expect(buttons.find((button) => button.includes('aria-label="South"'))).not.toContain('disabled=""');
  expect(buttons.find((button) => button.includes('aria-label="East — Rubble"'))).toContain('disabled=""');
});

test('recognizes old saved compass offers without placing unrelated actions in the grid', () => {
  expect(offeredDirection({ actionId: 'travel:BA', label: 'East' })).toBe('E');
  expect(offeredDirection({ actionId: 'travel:AB', label: 'S' })).toBe('S');
  expect(offeredDirection({ actionId: 'travel:BA', label: 'East to B:A' })).toBe('E');
  expect(offeredDirection({ actionId: 'travel:AB', label: 'South — Locked door' })).toBe('S');
  expect(offeredDirection({ actionId: 'another-action', label: 'East' })).toBeUndefined();
});
