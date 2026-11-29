import type { ColumnDetail, SchemaInfo, TableItem } from "@conch/core";

import type { Relevance } from "./schema-filter.ts";

export interface ColumnRef {
  schema: string;
  table: string;
  column: string;
}

export type ValueHints = ReadonlyMap<string, readonly string[]>;

export const MAX_VALUE_HINT_COLUMNS = 12;

const CATEGORY_WORDS = new Set([
  "category",
  "channel",
  "country",
  "currency",
  "kind",
  "level",
  "method",
  "plan",
  "priority",
  "provider",
  "reason",
  "role",
  "source",
  "stage",
  "state",
  "status",
  "tier",
  "type",
]);

const ENUM_TYPE = /\benum/i;
const TEXT_TYPE = /char|text|string|clob/i;
const SMALL_INTEGER_TYPE =
  /^(?:u?tiny|u?small|medium)?int(?:eger)?[24]?$|^u?int(?:8|16|32)$/i;

export const valueHintKey = ({ schema, table, column }: ColumnRef): string =>
  `${schema}.${table}.${column}`;

const nameParts = (name: string): string[] =>
  name
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/);

const foreignKeyColumns = (table: TableItem): Set<string> =>
  new Set(table.foreignKeys.flatMap((fk) => fk.columns));

export const isCategoryColumn = (column: ColumnDetail): boolean => {
  if (ENUM_TYPE.test(column.dataType)) {
    return true;
  }
  const fitsType =
    TEXT_TYPE.test(column.dataType) ||
    SMALL_INTEGER_TYPE.test(column.dataType.trim());
  return (
    fitsType && nameParts(column.name).some((part) => CATEGORY_WORDS.has(part))
  );
};

const tableCandidates = (schemaName: string, table: TableItem): ColumnRef[] => {
  const references = foreignKeyColumns(table);
  return table.columns
    .filter(
      (column) =>
        !(column.isPrimaryKey || references.has(column.name)) &&
        isCategoryColumn(column)
    )
    .map((column) => ({
      column: column.name,
      schema: schemaName,
      table: table.name,
    }));
};

export const categoryCandidates = (
  schema: SchemaInfo,
  relevance: Relevance,
  limit = MAX_VALUE_HINT_COLUMNS
): ColumnRef[] =>
  schema.schemas
    .flatMap((item) =>
      item.tables.map((table) => ({
        schemaName: item.name,
        score: relevance.score(table),
        table,
      }))
    )
    .toSorted((a, b) => b.score - a.score)
    .flatMap(({ schemaName, table }) => tableCandidates(schemaName, table))
    .slice(0, limit);
