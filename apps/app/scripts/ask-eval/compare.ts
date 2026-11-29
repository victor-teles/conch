export type CompareMode = "set" | "ordered";

export type Mismatch = "wrong-rows" | "extra-columns";

export type CompareVerdict =
  | { ok: true }
  | { ok: false; kind: Mismatch; detail: string };

export interface ResultTable {
  columns: readonly unknown[];
  rows: readonly (readonly unknown[])[];
}

type Cell = null | number | string;
type Row = readonly Cell[];

const RELATIVE_TOLERANCE = 1e-6;
const ABSOLUTE_FLOOR = 1e-12;
const MAX_PERMUTED_COLUMNS = 6;

const normalizeCell = (value: unknown): Cell => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "bigint") {
    return Number(value);
  }
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  if (typeof value === "string") {
    return value.trim();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return JSON.stringify(value) ?? String(value);
};

const numbersMatch = (a: number, b: number): boolean =>
  a === b ||
  Math.abs(a - b) <=
    Math.max(
      RELATIVE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b)),
      ABSOLUTE_FLOOR
    );

const cellsMatch = (a: Cell, b: Cell): boolean =>
  typeof a === "number" && typeof b === "number" ? numbersMatch(a, b) : a === b;

const rank = (cell: Cell): number => {
  if (cell === null) {
    return 0;
  }
  return typeof cell === "number" ? 1 : 2;
};

const compareCells = (a: Cell, b: Cell): number => {
  const byRank = rank(a) - rank(b);
  if (byRank !== 0 || a === null || b === null) {
    return byRank;
  }
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

const compareRows = (a: Row, b: Row): number => {
  for (const [index, cell] of a.entries()) {
    const order = compareCells(cell, b[index] ?? null);
    if (order !== 0) {
      return order;
    }
  }
  return 0;
};

const rowsMatch = (a: Row, b: Row): boolean =>
  a.length === b.length &&
  a.every((cell, index) => cellsMatch(cell, b[index] ?? null));

const tablesMatch = (
  gold: readonly Row[],
  generated: readonly Row[],
  mode: CompareMode
): boolean => {
  const sorted = (rows: readonly Row[]) =>
    mode === "set" ? rows.toSorted(compareRows) : rows;
  const expected = sorted(gold);
  const actual = sorted(generated);
  return expected.every((row, index) => rowsMatch(row, actual[index] ?? []));
};

const columnValues = (rows: readonly Row[], column: number): Row =>
  rows.map((row) => row[column] ?? null).toSorted(compareCells);

const columnCount = (table: ResultTable): number =>
  Math.max(table.columns.length, table.rows[0]?.length ?? 0);

// Each mapping lists, for every gold column, the generated column it reads.
const columnMappings = (
  gold: readonly Row[],
  generated: readonly Row[],
  goldColumns: number,
  generatedColumns: number
): number[][] => {
  if (generatedColumns > MAX_PERMUTED_COLUMNS) {
    return [Array.from({ length: goldColumns }, (_, index) => index)];
  }
  const goldValues = Array.from({ length: goldColumns }, (_, index) =>
    columnValues(gold, index)
  );
  const generatedValues = Array.from({ length: generatedColumns }, (_, index) =>
    columnValues(generated, index)
  );
  const mappings: number[][] = [];
  const extend = (mapping: number[]): void => {
    const goldColumn = mapping.length;
    if (goldColumn === goldColumns) {
      mappings.push(mapping);
      return;
    }
    for (let candidate = 0; candidate < generatedColumns; candidate += 1) {
      const expected = goldValues[goldColumn] ?? [];
      if (
        !mapping.includes(candidate) &&
        rowsMatch(expected, generatedValues[candidate] ?? [])
      ) {
        extend([...mapping, candidate]);
      }
    }
  };
  extend([]);
  return mappings;
};

const fail = (kind: Mismatch, detail: string): CompareVerdict => ({
  detail,
  kind,
  ok: false,
});

export const compareResults = (
  gold: ResultTable,
  generated: ResultTable,
  mode: CompareMode
): CompareVerdict => {
  const goldRows = gold.rows.map((row) => row.map(normalizeCell));
  const generatedRows = generated.rows.map((row) => row.map(normalizeCell));
  const goldColumns = columnCount(gold);
  const generatedColumns = columnCount(generated);
  if (generatedColumns < goldColumns) {
    return fail(
      "wrong-rows",
      `expected ${goldColumns} columns, got ${generatedColumns}`
    );
  }
  if (generatedRows.length !== goldRows.length) {
    return fail(
      "wrong-rows",
      `expected ${goldRows.length} rows, got ${generatedRows.length}`
    );
  }
  const matched = columnMappings(
    goldRows,
    generatedRows,
    goldColumns,
    generatedColumns
  ).some((mapping) =>
    tablesMatch(
      goldRows,
      generatedRows.map((row) => mapping.map((column) => row[column] ?? null)),
      mode
    )
  );
  if (!matched) {
    return fail("wrong-rows", "the rows differ from the gold result");
  }
  if (generatedColumns > goldColumns) {
    return fail(
      "extra-columns",
      `the rows match, plus ${generatedColumns - goldColumns} extra column(s)`
    );
  }
  return { ok: true };
};
