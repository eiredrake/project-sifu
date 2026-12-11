/** A concrete result returned by a linked roll-table chain. */
export type RollTableResult = {
  readonly kind: string;
  readonly id: string;
  readonly label: string;
  readonly data?: unknown;
};

export type RollTableLink =
  | { readonly type: 'table'; readonly tableId: string }
  | { readonly type: 'rows'; readonly tableId: string; readonly rowIds: readonly string[] };

export type RollTableOutcome =
  | { readonly type: 'link'; readonly link: RollTableLink }
  | { readonly type: 'result'; readonly result: RollTableResult };

export type RollTableRow = {
  readonly id: string;
  readonly min: number;
  readonly max: number;
  readonly outcome: RollTableOutcome;
};

export type RollTable = {
  readonly id: string;
  readonly diceExpression: string;
  readonly rows: readonly RollTableRow[];
};

export type RollTableRoller = (diceExpression: string) => number;

function diceSides(expression: string): number {
  const match = /^(?:1|0?\d+)d(\d+)$/.exec(expression);
  if (!match) throw new Error(`Invalid roll-table dice expression "${expression}".`);
  const sides = Number(match[1]);
  if (!Number.isSafeInteger(sides) || sides < 1) throw new Error(`Invalid roll-table dice expression "${expression}".`);
  return sides;
}

/** Validates every table, including ranges, links, and cycles. */
export function validateRollTables(tables: readonly RollTable[]): void {
  const byId = new Map<string, RollTable>();
  for (const table of tables) {
    if (!table.id || byId.has(table.id)) throw new Error(`Duplicate roll table ID "${table.id}".`);
    const sides = diceSides(table.diceExpression);
    const rows = [...table.rows].sort((a, b) => a.min - b.min);
    let next = 1;
    for (const row of rows) {
      if (!row.id || row.min < 1 || row.max < row.min || row.max > sides || row.min < next) {
        throw new Error(`Invalid or overlapping range in table "${table.id}", row "${row.id}".`);
      }
      next = row.max + 1;
      const outcome = row.outcome;
      if (outcome.type === 'link') {
        const target = byId.get(outcome.link.tableId) ?? tables.find((item) => item.id === outcome.link.tableId);
        if (!target) throw new Error(`Missing table "${outcome.link.tableId}" linked from table "${table.id}", row "${row.id}".`);
        if (outcome.link.type === 'rows' && outcome.link.rowIds.some((id) => !target.rows.some((item) => item.id === id))) {
          throw new Error(`Missing linked row in table "${target.id}" from table "${table.id}", row "${row.id}".`);
        }
      }
    }
    if (next !== sides + 1) throw new Error(`Uncovered roll range in table "${table.id}".`);
    byId.set(table.id, table);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function walk(id: string): void {
    if (visiting.has(id)) throw new Error(`Cycle detected at roll table "${id}".`);
    if (visited.has(id)) return;
    visiting.add(id);
    const table = byId.get(id)!;
    for (const row of table.rows) if (row.outcome.type === 'link') walk(row.outcome.link.tableId);
    visiting.delete(id); visited.add(id);
  }
  for (const table of tables) walk(table.id);
}

/** Resolves a validated chain of linked tables using an injectable roller. */
export function resolveRollTable(
  tables: readonly RollTable[], startTableId: string, roll: RollTableRoller,
): RollTableResult {
  validateRollTables(tables);
  const byId = new Map(tables.map((table) => [table.id, table]));
  let table = byId.get(startTableId);
  if (!table) throw new Error(`Missing roll table "${startTableId}".`);
  for (let depth = 0; depth <= tables.length; depth += 1) {
    const value = roll(table.diceExpression);
    const row: RollTableRow | undefined = table.rows.find((item) => value >= item.min && value <= item.max);
    if (!row) throw new Error(`Roll ${value} did not match table "${table.id}".`);
    if (row.outcome.type === 'result') return row.outcome.result;
    if (row.outcome.type !== 'link') throw new Error(`Invalid roll-table outcome in row "${row.id}".`);
    const link: RollTableLink = row.outcome.link;
    table = byId.get(link.tableId);
    if (!table) throw new Error(`Missing table "${link.tableId}" linked from row "${row.id}".`);
    if (link.type === 'rows') {
      const eligible: RollTableRow[] = table.rows.filter((item) => link.rowIds.includes(item.id));
      if (!eligible.length) throw new Error(`Empty target row set in table "${table.id}" from row "${row.id}".`);
      const weight = eligible.reduce((sum: number, item: RollTableRow) => sum + item.max - item.min + 1, 0);
      const selected = roll(`1d${weight}`);
      let cursor = selected;
      const chosen: RollTableRow = eligible.find((item: RollTableRow) => (cursor -= item.max - item.min + 1) <= 0)!;
      if (chosen.outcome.type === 'result') return chosen.outcome.result;
      table = byId.get(chosen.outcome.link.tableId)!;
    }
  }
  throw new Error(`Roll-table chain exceeded ${tables.length} links.`);
}
