import { SAMPLE_CONNECTION_ID } from "@conch/rpc";

import type { SchemaInfo, TableItem } from "@/lib/ipc";

export const MAX_FIRST_QUESTIONS = 3;

export const SAMPLE_QUESTIONS = [
  "Revenue by month this year",
  "Top 10 customers by total spent",
  "Orders by status",
] as const;

export const ROW_COUNT_QUESTION = "How many rows are in each table?";

const INTERNAL_TABLES = new Set([
  "schema_migrations",
  "_prisma_migrations",
  "ar_internal_metadata",
]);
const INTERNAL_PREFIXES = ["knex_", "flyway_", "django_", "__", "sqlite_"];
const TIMESTAMP_COLUMNS = new Set([
  "created_at",
  "inserted_at",
  "createdat",
  "date",
]);
const STATUS_COLUMN = /^(?:status|state)$|_status$/i;
const PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CAMEL_BOUNDARY = /([a-z0-9])([A-Z])/g;
const SEPARATORS = /[_\s-]+/g;

const isInternal = (name: string): boolean => {
  const lower = name.toLowerCase();
  return (
    INTERNAL_TABLES.has(lower) ||
    INTERNAL_PREFIXES.some((prefix) => lower.startsWith(prefix))
  );
};

export const humanizeTableName = (name: string): string =>
  name
    .replaceAll(CAMEL_BOUNDARY, "$1 $2")
    .replaceAll(SEPARATORS, " ")
    .trim()
    .toLowerCase();

const capitalize = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

// Largest first; ties keep the schema's order.
export const userTables = (schema: SchemaInfo | null): TableItem[] =>
  (schema?.schemas.flatMap((item) => item.tables) ?? [])
    .filter((table) => !isInternal(table.name))
    .map((table, index) => ({ index, table }))
    .toSorted(
      (a, b) =>
        (b.table.rowEstimate ?? 0) - (a.table.rowEstimate ?? 0) ||
        a.index - b.index
    )
    .map(({ table }) => table);

const hasColumn = (table: TableItem, matches: (name: string) => boolean) =>
  table.columns.some((column) => matches(column.name));

const isTimestamp = (name: string) => TIMESTAMP_COLUMNS.has(name.toLowerCase());

// Questions a model can answer from this schema, most useful first.
export const firstQuestions = (
  connectionId: string,
  schema: SchemaInfo | null
): string[] => {
  if (connectionId === SAMPLE_CONNECTION_ID) {
    return [...SAMPLE_QUESTIONS];
  }
  const tables = userTables(schema);
  const timed = tables.find((table) => hasColumn(table, isTimestamp));
  const withStatus = tables.find((table) =>
    hasColumn(table, (name) => STATUS_COLUMN.test(name))
  );
  const questions = [
    timed
      ? `New ${humanizeTableName(timed.name)} per week over the last 3 months`
      : null,
    withStatus
      ? `${capitalize(humanizeTableName(withStatus.name))} by status`
      : null,
    ROW_COUNT_QUESTION,
  ];
  return questions
    .filter((question) => question !== null)
    .slice(0, MAX_FIRST_QUESTIONS);
};

// Without a model: raw SQL and table browsing on the largest table.
export const firstCommands = (
  schema: SchemaInfo | null,
  { sql }: { sql: boolean }
): string[] => {
  const largest = userTables(schema).find((table) =>
    PLAIN_NAME.test(table.name)
  );
  if (!largest) {
    return [];
  }
  const browse = `#${largest.name}`;
  return sql ? [`> SELECT * FROM ${largest.name} LIMIT 20`, browse] : [browse];
};
