import type { ColumnDetail } from "./types.ts";

export type FilterOperator = "=" | "<>" | "<" | "<=" | ">" | ">=" | "contains";

export type TableFilter =
  | { kind: "all" }
  | { kind: "search"; text: string }
  | { kind: "null"; column: ColumnDetail; negated: boolean }
  | {
      kind: "compare";
      column: ColumnDetail;
      operator: FilterOperator;
      value: string;
    };

const COMPARISON = /^([^=<>!~]+?)\s*(!=|<>|<=|>=|=|<|>|~)\s*(.*)$/s;
const QUOTED = /^(['"])(.*)\1$/s;

const OPERATORS: Record<string, FilterOperator> = {
  "!=": "<>",
  "<": "<",
  "<=": "<=",
  "<>": "<>",
  "=": "=",
  ">": ">",
  ">=": ">=",
  "~": "contains",
};

const columnNamed = (
  columns: readonly ColumnDetail[],
  name: string
): ColumnDetail | undefined =>
  columns.find((column) => column.name === name) ??
  columns.find((column) => column.name.toLowerCase() === name.toLowerCase());

// "status = paid" compares one column; anything else is looked for in every
// column. Quotes are optional, and "= null" means IS NULL.
export const parseTableFilter = (
  input: string,
  columns: readonly ColumnDetail[]
): TableFilter => {
  const text = input.trim();
  if (!text) {
    return { kind: "all" };
  }
  const match = COMPARISON.exec(text);
  const column = columnNamed(columns, match?.[1]?.trim() ?? "");
  const operator = OPERATORS[match?.[2] ?? ""];
  if (!(column && operator)) {
    return { kind: "search", text };
  }
  const raw = match?.[3]?.trim() ?? "";
  if (raw.toLowerCase() === "null" && (operator === "=" || operator === "<>")) {
    return { column, kind: "null", negated: operator === "<>" };
  }
  return {
    column,
    kind: "compare",
    operator,
    value: QUOTED.exec(raw)?.[2] ?? raw,
  };
};
