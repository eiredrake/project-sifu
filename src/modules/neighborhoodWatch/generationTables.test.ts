import { lightSourceTable } from './lightSources';
import { expect, test, vi } from 'vitest';
import { resolveRollTable, validateRollTables, type RollTable } from '../../engine/linkedRollTables';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { withCreationPoints, withScarecrowEncounter } from './creationTestFixtures';
import { groundedVariantTables } from './groundedAdversaries';
import { itemTables } from './itemTables';
import { neighborhoodWatchModule as module, obstructionTable } from './module';
import { resolveCheck } from './savingThrows';
import { contentsTable, locations, regionalTables } from './sceneTables';
import type { LocationType } from './locationTypes';
import { weatherTables } from './weather';

/** Verifies every face independently and resolves all links with a separate die. */
function verifyTable(table: RollTable, available: readonly RollTable[]) {
  expect(table.diceExpression).toBe('1d100');
  for (let face = 1; face <= 100; face += 1) {
    const matches = table.rows.filter(({ min, max }) => face >= min && face <= max);
    expect(matches, table.id + ' face ' + face).toHaveLength(1);
    const dice = vi.fn<(expression: string) => number>(() => 1).mockReturnValueOnce(face);
    const found = resolveRollTable(available, table.id, dice);
    const row = matches[0];
    if (row.outcome.type === 'result') {
      expect(found.id).toBe(row.outcome.result.id);
      expect(dice).toHaveBeenCalledExactlyOnceWith('1d100');
    } else {
      expect(dice.mock.calls.length).toBeGreaterThan(1);
      expect(dice.mock.calls.every(([expression]) => expression === '1d100')).toBe(true);
      expect(found).toEqual(resolveRollTable(available, row.outcome.link.tableId, () => 1));
    }
  }
}

test('every converted world generation table covers all 100 faces and only links to valid tables', () => {
  const standalone = [
    ...Object.values(itemTables), lightSourceTable, ...weatherTables, ...groundedVariantTables, obstructionTable.table,
  ];
  validateRollTables([...regionalTables, ...standalone]);
  for (const table of regionalTables) verifyTable(table, regionalTables);
  for (const table of standalone) verifyTable(table, standalone);
  for (const type of Object.keys(locations) as LocationType[]) {
    const contents = contentsTable(type);
    verifyTable(contents, [contents, ...regionalTables]);
  }
  expect(weatherTables.find(({ id }) => id === 'winter-weather')?.rows.map(({ min, max }) => [min, max]))
    .toEqual([[1, 34], [35, 67], [68, 100]]);
  expect(regionalTables.some(({ id }) => id === 'eldritch-horror')).toBe(false);
});

test('Reveal Location retries an unsupported linked encounter and reload preserves the valid result', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
    const picked = selectAction(created.state, 'AA', module);
    const entered = selectAction(picked.state, 'begin', module);
    random.mockClear().mockReturnValueOnce(0.60).mockReturnValueOnce(0.30).mockReturnValueOnce(0.99)
      .mockReturnValueOnce(0.45);
    const revealed = submitRoll(entered.state, [20], module);
    expect(random).toHaveBeenCalledTimes(4);
    expect(revealed.state.moduleState).toMatchObject({ scenes: {
      AA: { locationType: 'Road', discoveryId: 'quiet-road-ditch' },
    } });
    const persisted = restoreSession(JSON.parse(JSON.stringify(revealed)), module);
    expect(persisted.state).toEqual(revealed.state);
    expect(random).toHaveBeenCalledTimes(4);
    const existing = withScarecrowEncounter(revealed.state);
    const restored = restoreSession(JSON.parse(JSON.stringify({ ...revealed, state: existing })), module);
    expect(restored.state.moduleState).toMatchObject({ scenes: { AA: { encounter: { statBlockId: 'scarecrow' } } } });
    expect(random).toHaveBeenCalledTimes(4);
  } finally {
    random.mockRestore();
  }
});

test('initiative, attacks, skill checks, and saves still use the original exploding d10', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const draft = startSession(module);
    const created = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
    const picked = selectAction(created.state, 'AA', module);
    const entered = selectAction(picked.state, 'begin', module);
    const store = submitRoll(entered.state, [53], module);
    const fight = selectAction(store.state, 'melee:spawn:AA:0:opponent', module);
    expect(fight.state.pendingRoll?.diceExpression).toBe('1d10');
    const turn = submitRoll(submitRoll(fight.state, [8], module).state, [1], module);
    const attack = selectAction(turn.state, 'melee:attack', module);
    expect(attack.state.pendingRoll?.diceExpression).toBe('1d10');
    expect(submitRoll(attack.state, [10], module).state.pendingRoll?.diceExpression).toBe('1d10');

    for (const ability of [{ kind: 'skill', id: 'notice' }, { kind: 'save', id: 'avoid' }] as const) {
      const check = { ability, tn: 9 };
      expect(resolveCheck([10], {}, check)).toBeNull();
      expect(resolveCheck([10, 1], {}, check)?.success).toBe(true);
      expect(() => resolveCheck([11], {}, check)).toThrow(RangeError);
    }
  } finally {
    random.mockRestore();
  }
});
