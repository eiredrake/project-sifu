import { resolveRollTable, type RollTable, type RollTableOutcome } from '../../engine/linkedRollTables';

export const percentileDice = '1d100';

/** Rolls a percentile face using the supplied uniform random source. */
export function rollPercentile(random: () => number): number {
  return 1 + Math.floor(random() * 100);
}

/** Builds contiguous percentile ranges from the module's authored row weights. */
export function percentileTable(id: string, entries: readonly (readonly [number, RollTableOutcome])[]): RollTable {
  let next = 1;
  const rows = entries.map(([weight, outcome]) => {
    if (!Number.isSafeInteger(weight) || weight < 1) throw new RangeError('Invalid weight in ' + id);
    const min = next;
    next += weight;
    return { id: outcome.type === 'result' ? outcome.result.id : outcome.link.tableId,
      min, max: next - 1, outcome };
  });
  if (next !== 101) throw new RangeError('Weights must total 100 in ' + id);
  return { id, diceExpression: percentileDice, rows };
}

/** Builds a table of module values and exposes its typed result through the shared resolver. */
export function percentileValues<Value>(id: string, entries: readonly (readonly [number, string, Value])[]) {
  const table = percentileTable(id, entries.map(([weight, label, data]) =>
    [weight, { type: 'result', result: { id: label, label, kind: 'value', data } }]));
  return { table, roll: (random: () => number): Value =>
    resolveRollTable([table], id, () => rollPercentile(random)).data as Value };
}
