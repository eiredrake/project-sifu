import { expect, test } from 'vitest';
import { resolveRollTable, validateRollTables, type RollTable } from './linkedRollTables';

const result = (id: string) => ({ kind: 'loot', id, label: id });

test('resolves direct and multi-step results', () => {
  const tables: RollTable[] = [
    { id: 'road', diceExpression: '1d2', rows: [
      { id: 'none', min: 1, max: 1, outcome: { type: 'result', result: result('nothing') } },
      { id: 'monster', min: 2, max: 2, outcome: { type: 'link', link: { type: 'table', tableId: 'monster' } } },
    ] },
    { id: 'monster', diceExpression: '1d2', rows: [
      { id: 'killer', min: 1, max: 1, outcome: { type: 'link', link: { type: 'table', tableId: 'killer' } } },
      { id: 'hound', min: 2, max: 2, outcome: { type: 'result', result: result('corner-hound') } },
    ] },
    { id: 'killer', diceExpression: '1d1', rows: [
      { id: 'specific', min: 1, max: 1, outcome: { type: 'result', result: result('serial-killer') } },
    ] },
  ];
  const serialRolls = [2, 1, 1];
  expect(resolveRollTable(tables, 'road', () => serialRolls.shift() ?? 1)).toEqual(result('serial-killer'));
  expect(resolveRollTable(tables, 'road', () => 1)).toEqual(result('nothing'));
});

test('links to a subset while preserving target row weights', () => {
  const tables: RollTable[] = [
    { id: 'start', diceExpression: '1d1', rows: [{ id: 'pick', min: 1, max: 1,
      outcome: { type: 'link', link: { type: 'rows', tableId: 'target', rowIds: ['wide', 'narrow'] } } }] },
    { id: 'target', diceExpression: '1d6', rows: [
      { id: 'wide', min: 1, max: 4, outcome: { type: 'result', result: result('wide') } },
      { id: 'narrow', min: 5, max: 6, outcome: { type: 'result', result: result('narrow') } },
    ] },
  ];
  expect(resolveRollTable(tables, 'start', (expression) => expression === '1d1' ? 1 : 5)).toEqual(result('narrow'));
});

test('reports uncovered ranges, invalid links, and cycles', () => {
  expect(() => validateRollTables([{ id: 'bad', diceExpression: '1d2', rows: [
    { id: 'one', min: 1, max: 1, outcome: { type: 'result', result: result('x') } },
  ] }])).toThrow('Uncovered');
  expect(() => validateRollTables([{ id: 'bad', diceExpression: '1d1', rows: [{ id: 'x', min: 1, max: 1,
    outcome: { type: 'link', link: { type: 'table', tableId: 'missing' } } }] }])).toThrow('Missing table');
  const cycle: RollTable[] = [
    { id: 'a', diceExpression: '1d1', rows: [{ id: 'a', min: 1, max: 1,
      outcome: { type: 'link', link: { type: 'table', tableId: 'b' } } }] },
    { id: 'b', diceExpression: '1d1', rows: [{ id: 'b', min: 1, max: 1,
      outcome: { type: 'link', link: { type: 'table', tableId: 'a' } } }] },
  ];
  expect(() => validateRollTables(cycle)).toThrow('Cycle');
});
