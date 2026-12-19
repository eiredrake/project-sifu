import type { ImageViewerStyle } from '../image/imageModel';

/** Display-only icon with a name announced with the cell. */
export type MapIcon = { readonly glyph: string; readonly label: string };

/** Module-owned cell content and independent presentation states. */
export type MapCell = {
  readonly id: string;
  readonly name?: string;
  readonly tooltip?: string;
  readonly text?: string;
  readonly image?: string;
  readonly imageAlt?: string;
  readonly imageStyle?: ImageViewerStyle;
  readonly icons?: readonly MapIcon[];
  readonly selected?: boolean;
  readonly highlighted?: boolean;
  readonly tint?: 'safe' | 'danger';
  readonly muted?: boolean;
  readonly pulse?: boolean;
  readonly disabled?: boolean;
};

/** Map surface. The optional effect ID is reserved for a future renderer. */
export type ModuleMap = {
  readonly name: string;
  readonly effect?: string;
} & (
  | { readonly kind: 'image'; readonly source: string; readonly imageAlt?: string; readonly imageStyle?: ImageViewerStyle }
  | {
      readonly kind: 'grid';
      readonly shape: 'square' | 'hex';
      readonly columns: number;
      readonly rows: number;
      readonly columnLabels?: readonly string[];
      readonly rowLabels?: readonly string[];
      readonly background?: string;
      /** Cells listed in row-major order. Labels and offsets do not change their IDs. */
      readonly cells: readonly MapCell[];
    }
);

export type GridMap = Extract<ModuleMap, { kind: 'grid' }>;

/**
 * Checks whether a value is a JSON object.
 * @param value - An untrusted value.
 * @returns Whether the value is a record.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks whether a value is a nonblank string.
 * @param value - An untrusted value.
 * @returns Whether it contains non-whitespace text.
 */
function isName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Checks a map received from a module or read from a saved game.
 * @param value - An untrusted map description.
 * @returns Whether it has valid map data and unique cell IDs.
 */
export function isModuleMap(value: unknown): value is ModuleMap {
  if (!isRecord(value) || !isName(value.name) ||
      (value.effect !== undefined && !isName(value.effect))) return false;
  if (value.kind === 'image') return isName(value.source);

  const { columns, rows, columnLabels, rowLabels, background, cells, shape } = value;
  if (value.kind !== 'grid' || (shape !== 'square' && shape !== 'hex') ||
      typeof columns !== 'number' || !Number.isSafeInteger(columns) || columns < 1 ||
      typeof rows !== 'number' || !Number.isSafeInteger(rows) || rows < 1 ||
      !Array.isArray(cells) || cells.length !== rows * columns ||
      (background !== undefined && !isName(background)) ||
      (columnLabels !== undefined && (!Array.isArray(columnLabels) ||
        columnLabels.length !== columns || !columnLabels.every(isName))) ||
      (rowLabels !== undefined && (!Array.isArray(rowLabels) ||
        rowLabels.length !== rows || !rowLabels.every(isName)))) return false;

  const ids = new Set<string>();
  for (const cell of cells) {
    if (!isRecord(cell) || !isName(cell.id) || ids.has(cell.id) ||
        (cell.name !== undefined && !isName(cell.name)) ||
        (cell.tooltip !== undefined && !isName(cell.tooltip)) ||
        (cell.text !== undefined && typeof cell.text !== 'string') ||
        (cell.image !== undefined && !isName(cell.image)) ||
        (cell.icons !== undefined && (!Array.isArray(cell.icons) ||
          !cell.icons.every((icon: unknown) =>
            isRecord(icon) && isName(icon.glyph) && isName(icon.label)))) ||
        !['selected', 'highlighted', 'muted', 'disabled', 'pulse'].every((flag) =>
          cell[flag] === undefined || typeof cell[flag] === 'boolean')) return false;
    ids.add(cell.id);
  }
  return true;
}
