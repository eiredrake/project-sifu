import type { GridMap } from '../engine/moduleMap';

const cellWidth = 52;
const axisSize = 28;

/**
 * Lays out a validated grid in SVG units, which are also its minimum CSS pixels.
 * @param map - Dimensions and optional axis labels for a square or pointy-top grid.
 * @returns Bounds, visual cell shape, and cell positions in row-major order.
 */
export function getMapGeometry(map: GridMap) {
  const isHex = map.shape === 'hex';
  const cellHeight = isHex ? 2 * cellWidth / Math.sqrt(3) : cellWidth;
  const rowStep = isHex ? cellHeight * 0.75 : cellHeight;
  const x = map.rowLabels?.reduce((width, label) => Math.max(width, label.length * 8 + 8), axisSize) ?? 0;
  const y = map.columnLabels ? axisSize : 0;
  const width = map.columns * cellWidth + (isHex && map.rows > 1 ? cellWidth / 2 : 0);
  const height = (map.rows - 1) * rowStep + cellHeight;
  const points = isHex ? [
    [cellWidth / 2, 0], [cellWidth, cellHeight / 4], [cellWidth, cellHeight * 0.75],
    [cellWidth / 2, cellHeight], [0, cellHeight * 0.75], [0, cellHeight / 4],
  ] : [[0, 0], [cellWidth, 0], [cellWidth, cellHeight], [0, cellHeight]];

  return {
    x, y, width, height, cellWidth, cellHeight, rowStep,
    points: points.map((point) => point.join(',')).join(' '),
    cells: map.cells.map((cell, index) => {
      const row = Math.floor(index / map.columns);
      const column = index % map.columns;
      return {
        cell,
        x: x + column * cellWidth + (isHex && row % 2 ? cellWidth / 2 : 0),
        y: y + row * rowStep,
      };
    }),
  };
}
