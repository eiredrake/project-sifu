import { expect, test } from 'vitest';
import type { GridMap } from '../engine/moduleMap';
import { getMapGeometry } from './mapGeometry';

const map: GridMap = {
  kind: 'grid', name: 'Map', shape: 'square', rows: 3, columns: 2,
  cells: Array.from({ length: 6 }, (_, index) => ({ id: 'cell-' + index })),
};

test('lays out a rectangular square grid in row-major order', () => {
  const layout = getMapGeometry(map);
  expect(layout.width).toBe(104);
  expect(layout.height).toBe(156);
  expect(layout.cells[3]).toMatchObject({ cell: { id: 'cell-3' }, x: 52, y: 52 });
});

test('offsets only odd hex rows and keeps labels independent of IDs', () => {
  const layout = getMapGeometry({
    ...map, shape: 'hex', rowLabels: ['X', 'Y', 'Z'], columnLabels: ['L', 'R'],
  });
  expect(layout.cells[2].x - layout.cells[0].x).toBe(layout.cellWidth / 2);
  expect(layout.cells[4].x).toBe(layout.cells[0].x);
  expect(layout.cells[2].y - layout.cells[0].y).toBeCloseTo(layout.cellHeight * 0.75);
  expect(layout.cells[2].cell.id).toBe('cell-2');
  expect(layout.points.split(' ')).toHaveLength(6);
});
