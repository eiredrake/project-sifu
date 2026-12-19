import { expect, test } from 'vitest';
import { isModuleMap, type GridMap } from './mapModel';
import type { GameModule } from '../../gameModule';
import { selectAction, startSession } from '../../session';

const map: GridMap = {
  kind: 'grid', shape: 'hex', name: 'Neighborhood', columns: 2, rows: 1,
  columnLabels: ['First', 'Second'], rowLabels: ['North'],
  cells: [
    { id: 'stable-1', muted: true, tooltip: 'Old bridge · Road', icons: [{ glyph: '!', label: 'Known danger' }] },
    { id: 'stable-2', muted: true, disabled: true },
  ],
};

test('validates map dimensions, stable IDs, and independent cell states', () => {
  expect(isModuleMap(map)).toBe(true);
  expect(isModuleMap({ ...map, columns: 3 })).toBe(false);
  expect(isModuleMap({ ...map, rowLabels: ['A', 'B'] })).toBe(false);
  expect(isModuleMap({ ...map, cells: [map.cells[0], map.cells[0]] })).toBe(false);
  expect(isModuleMap({ ...map, cells: [{ id: 'one', disabled: 'yes' }, map.cells[1]] })).toBe(false);
  expect(isModuleMap({ ...map, cells: [{ id: 'one', tooltip: false }, map.cells[1]] })).toBe(false);
  expect(isModuleMap({ kind: 'image', name: 'World map', source: '/world.png' })).toBe(true);
});

test('presents a requested map and sends stable IDs through the module action path', () => {
  const module: GameModule = {
    roomIds: [],
    handleRequest(request) {
      if (request.type === 'sessionStarted') return [{ type: 'requestMap', map }];
      if (request.type === 'actionSelected') {
        expect(request.actionId).toBe('stable-1');
        return [{ type: 'requestMap', map: null }];
      }
      return [];
    },
  };
  const started = startSession(module);
  expect(started.events).toEqual([{ type: 'mapRequested', map }]);
  expect(selectAction(started.state, 'stable-1', module).events).toEqual([
    { type: 'mapRequested', map: null },
  ]);
});
