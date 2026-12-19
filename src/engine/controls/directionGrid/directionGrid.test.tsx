import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { DirectionGrid } from './directionGrid';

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
