import type { RowCheck, RowWrite } from "./traits.ts";
import type {
  BindValue,
  ColumnDetail,
  DialectType,
  TableItem,
} from "./types.ts";

import { DbError } from "./error.ts";
import { qualifiedTable, quoteIdentifier } from "./sql-identifiers.ts";
import { markerFor } from "./sql-template.ts";
import {
  boundAs,
  isEditableColumn,
  readColumn,
  rowKeyOf,
  textOf,
} from "./table-column.ts";
import { parseTableFilter } from "./table-filter.ts";

export const ROW_EDIT_DIALECTS = [
  "postgresql",
  "mysql",
  "sqlite",
  "duckdb",
  "tsql",
] as const satisfies readonly DialectType[];

export const supportsTableRows = (dialect: DialectType | null): boolean =>
  (ROW_EDIT_DIALECTS as readonly (DialectType | null)[]).includes(dialect);

export interface TableRef {
  dialect: DialectType;
  schema: string | null;
  table: TableItem;
}

export interface TableQuery {
  sql: string;
  params: BindValue[];
}

export type RowValues = Readonly<Record<string, string | null>>;

// Every marker is written once and in order, so positional and numbered
// engines read the same parameter list.
const createBinder = (dialect: DialectType) => {
  const params: BindValue[] = [];
  return {
    bind(column: ColumnDetail | null, value: BindValue): string {
      params.push(value);
      const marker = markerFor(dialect, params.length, "text");
      return column ? boundAs(dialect, column, marker) : marker;
    },
    params,
  };
};

type Binder = ReturnType<typeof createBinder>;

const LIKE_SPECIAL = /[!%_[]/g;

const contains = (
  dialect: DialectType,
  column: ColumnDetail,
  text: string,
  binder: Binder
): string => {
  const pattern = `%${text.toLowerCase().replaceAll(LIKE_SPECIAL, "!$&")}%`;
  const cell = textOf(dialect, quoteIdentifier(dialect, column.name));
  return `LOWER(${cell}) LIKE ${binder.bind(null, pattern)} ESCAPE '!'`;
};

const filterSql = (
  { dialect, table }: TableRef,
  input: string,
  binder: Binder
): string => {
  const searchable = table.columns.filter((column) =>
    isEditableColumn(dialect, column)
  );
  const filter = parseTableFilter(input, searchable);
  switch (filter.kind) {
    case "all": {
      return "";
    }
    case "search": {
      const tests = searchable.map((column) =>
        contains(dialect, column, filter.text, binder)
      );
      return tests.length > 0 ? ` WHERE ${tests.join(" OR ")}` : "";
    }
    case "null": {
      const name = quoteIdentifier(dialect, filter.column.name);
      return ` WHERE ${name} IS ${filter.negated ? "NOT " : ""}NULL`;
    }
    default: {
      if (filter.operator === "contains") {
        return ` WHERE ${contains(dialect, filter.column, filter.value, binder)}`;
      }
      const name = quoteIdentifier(dialect, filter.column.name);
      return ` WHERE ${name} ${filter.operator} ${binder.bind(filter.column, filter.value)}`;
    }
  }
};

const nameOf = ({ dialect, schema, table }: TableRef): string =>
  qualifiedTable(dialect, schema, table.name);

const orderSql = ({ dialect, table }: TableRef): string => {
  const key = rowKeyOf(dialect, table);
  if (key) {
    const names = key.map((column) => quoteIdentifier(dialect, column.name));
    return ` ORDER BY ${names.join(", ")}`;
  }
  // SQL Server can't skip rows without an order.
  return dialect === "tsql" ? " ORDER BY (SELECT NULL)" : "";
};

const assertCount = (value: number): void => {
  if (!(Number.isSafeInteger(value) && value >= 0)) {
    throw new DbError("INVALID_LIMIT", "That page doesn't exist.");
  }
};

export const tablePageSql = (
  ref: TableRef,
  { filter, limit, offset }: { filter: string; limit: number; offset: number }
): TableQuery => {
  assertCount(limit);
  assertCount(offset);
  const { dialect, table } = ref;
  const binder = createBinder(dialect);
  const columns = table.columns.map((column) => readColumn(dialect, column));
  const where = filterSql(ref, filter, binder);
  const page =
    dialect === "tsql"
      ? ` OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY`
      : ` LIMIT ${limit} OFFSET ${offset}`;
  return {
    params: binder.params,
    sql: `SELECT ${columns.join(", ")} FROM ${nameOf(ref)}${where}${orderSql(ref)}${page}`,
  };
};

const columnOf = (table: TableItem, name: string): ColumnDetail => {
  const column = table.columns.find((item) => item.name === name);
  if (!column) {
    throw new DbError(
      "COLUMN_MISSING",
      `${table.name} no longer has a column named ${name}.`
    );
  }
  return column;
};

const keyOf = ({ dialect, table }: TableRef): ColumnDetail[] => {
  const key = rowKeyOf(dialect, table);
  if (!key) {
    throw new DbError(
      "NO_ROW_KEY",
      `${table.name} has no key that identifies one row.`
    );
  }
  return key;
};

const cellOf = (
  table: TableItem,
  row: readonly unknown[],
  column: ColumnDetail
): unknown => row[table.columns.indexOf(column)];

const keyValue = (value: unknown): BindValue => {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  throw new DbError("KEY_UNREADABLE", "This row's key can't be read.");
};

const whereKey = (
  ref: TableRef,
  row: readonly unknown[],
  binder: Binder
): string =>
  keyOf(ref)
    .map(
      (column) =>
        `${quoteIdentifier(ref.dialect, column.name)} = ${binder.bind(column, keyValue(cellOf(ref.table, row, column)))}`
    )
    .join(" AND ");

// Locks the row where the engine can, so it can't change between the check
// and the write.
const rowCheck = (
  ref: TableRef,
  row: readonly unknown[],
  columns: readonly ColumnDetail[]
): RowCheck => {
  const { dialect, table } = ref;
  const binder = createBinder(dialect);
  const hint = dialect === "tsql" ? " WITH (UPDLOCK, ROWLOCK)" : "";
  const lock =
    dialect === "postgresql" || dialect === "mysql" ? " FOR UPDATE" : "";
  const list = columns.map((column) => readColumn(dialect, column)).join(", ");
  const where = whereKey(ref, row, binder);
  return {
    expected: columns.map((column) => cellOf(table, row, column)),
    params: binder.params,
    sql: `SELECT ${list} FROM ${nameOf(ref)}${hint} WHERE ${where}${lock}`,
  };
};

export const updateRowSql = (
  ref: TableRef,
  row: readonly unknown[],
  values: RowValues
): RowWrite => {
  const { dialect, table } = ref;
  const columns = Object.keys(values).map((name) => columnOf(table, name));
  if (columns.length === 0) {
    throw new DbError("NO_CHANGES", "There is nothing to save in this row.");
  }
  const binder = createBinder(dialect);
  const sets = columns.map(
    (column) =>
      `${quoteIdentifier(dialect, column.name)} = ${binder.bind(column, values[column.name] ?? null)}`
  );
  const where = whereKey(ref, row, binder);
  return {
    check: rowCheck(ref, row, columns),
    params: binder.params,
    sql: `UPDATE ${nameOf(ref)} SET ${sets.join(", ")} WHERE ${where}`,
  };
};

export const deleteRowSql = (
  ref: TableRef,
  row: readonly unknown[]
): RowWrite => {
  const binder = createBinder(ref.dialect);
  const where = whereKey(ref, row, binder);
  return {
    check: rowCheck(ref, row, ref.table.columns),
    params: binder.params,
    sql: `DELETE FROM ${nameOf(ref)} WHERE ${where}`,
  };
};

export const insertRowSql = (ref: TableRef, values: RowValues): RowWrite => {
  const { dialect, table } = ref;
  const columns = Object.keys(values).map((name) => columnOf(table, name));
  if (columns.length === 0) {
    return {
      check: null,
      params: [],
      sql:
        dialect === "mysql"
          ? `INSERT INTO ${nameOf(ref)} () VALUES ()`
          : `INSERT INTO ${nameOf(ref)} DEFAULT VALUES`,
    };
  }
  const binder = createBinder(dialect);
  const names = columns.map((column) => quoteIdentifier(dialect, column.name));
  const cells = columns.map((column) =>
    binder.bind(column, values[column.name] ?? null)
  );
  return {
    check: null,
    params: binder.params,
    sql: `INSERT INTO ${nameOf(ref)} (${names.join(", ")}) VALUES (${cells.join(", ")})`,
  };
};
