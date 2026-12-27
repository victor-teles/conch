import type { ColumnDetail, DialectType, TableItem } from "./types.ts";

import { quoteIdentifier } from "./sql-identifiers.ts";

const BINARY =
  /^(?:bytea|(?:tiny|medium|long)?blob|(?:var)?binary|image|rowversion|bit varying)\b/i;
// Types a person can't type as text, or the engine can't update in place:
// DuckDB rewrites a row to change a list, which its own indexes then refuse.
const NOT_TYPED: Partial<Record<DialectType, RegExp>> = {
  duckdb: /\[\d*\]$/,
  mysql: /^(?:bit|geometry|point|polygon|linestring)\b/i,
  tsql: /^(?:timestamp|geography|geometry|hierarchyid|sql_variant)$/i,
};
const INEXACT = /^(?:real|float|double)/i;

// Types whose driver value is parsed, rounded or, on MySQL, different between
// a plain and a prepared query. Text keeps what the server holds and can be
// written back.
const READ_AS_TEXT: Partial<Record<DialectType, RegExp>> = {
  duckdb: /^(?:struct|map|union|json|interval)\b|\[\d*\]$/i,
  mysql: /^(?:json|float|double|real|decimal|date|time|year)/i,
  postgresql:
    /^(?:jsonb?|array|user-defined|timestamp with time zone|timestamptz)$/i,
  tsql: /^(?:decimal|numeric|money|smallmoney)$/i,
};
const TSQL_MONEY = /money$/i;

const isBinaryColumn = (column: ColumnDetail): boolean =>
  BINARY.test(column.dataType);

export const isEditableColumn = (
  dialect: DialectType,
  column: ColumnDetail
): boolean =>
  !(isBinaryColumn(column) || NOT_TYPED[dialect]?.test(column.dataType));

export const textOf = (dialect: DialectType, expression: string): string => {
  switch (dialect) {
    case "mysql": {
      return `CAST(${expression} AS CHAR)`;
    }
    case "tsql": {
      return `CONVERT(nvarchar(max), ${expression})`;
    }
    default: {
      return `CAST(${expression} AS TEXT)`;
    }
  }
};

export const readColumn = (
  dialect: DialectType,
  column: ColumnDetail
): string => {
  const name = quoteIdentifier(dialect, column.name);
  if (!READ_AS_TEXT[dialect]?.test(column.dataType)) {
    return name;
  }
  // Style 2 keeps all four decimals of money.
  const text =
    dialect === "tsql" && TSQL_MONEY.test(column.dataType)
      ? `CONVERT(nvarchar(max), ${name}, 2)`
      : textOf(dialect, name);
  return `${text} AS ${name}`;
};

// Values are bound as text and every engine converts them to the column's
// type, except DuckDB, which needs to be told.
export const boundAs = (
  dialect: DialectType,
  column: ColumnDetail,
  marker: string
): string =>
  dialect === "duckdb" ? `CAST(${marker} AS ${column.dataType})` : marker;

const canIdentify = (dialect: DialectType, column: ColumnDetail): boolean =>
  isEditableColumn(dialect, column) && !INEXACT.test(column.dataType);

// What tells one row from every other: the primary key, or a unique index
// whose columns can't be NULL.
export const rowKeyOf = (
  dialect: DialectType,
  table: TableItem
): ColumnDetail[] | null => {
  const byName = new Map(table.columns.map((column) => [column.name, column]));
  const primary = table.columns.filter((column) => column.isPrimaryKey);
  if (primary.length > 0) {
    return primary.every((column) => canIdentify(dialect, column))
      ? primary
      : null;
  }
  for (const index of table.indexes) {
    const columns = index.columns.map((name) => byName.get(name));
    if (
      index.isUnique &&
      columns.length > 0 &&
      columns.every(
        (column) => column && !column.isNullable && canIdentify(dialect, column)
      )
    ) {
      return columns.filter((column) => column !== undefined);
    }
  }
  return null;
};
