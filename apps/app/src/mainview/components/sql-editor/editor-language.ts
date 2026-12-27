import type {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
} from "@codemirror/autocomplete";
import type { SQLDialect, SQLNamespace } from "@codemirror/lang-sql";
import type { Extension } from "@codemirror/state";
import type { DialectType, Relation, SchemaInfo } from "@conch/core/client";

import {
  MSSQL,
  MySQL,
  PostgreSQL,
  sql,
  SQLite,
  StandardSQL,
} from "@codemirror/lang-sql";
import {
  relationsOf,
  splitSqlStatements,
  statementAt,
} from "@conch/core/client";

const DIALECTS: Partial<Record<DialectType, SQLDialect>> = {
  duckdb: PostgreSQL,
  mysql: MySQL,
  postgresql: PostgreSQL,
  redshift: PostgreSQL,
  sqlite: SQLite,
  tsql: MSSQL,
};

const PLAIN_NAME = /^[a-z_][a-z0-9_$]*$/;
const WORD = /[\w$]+/g;
const COLUMN_BOOST = 2;

const columnsOf = ({ table }: Relation): Completion[] =>
  table.columns.map((column) => ({
    detail: column.dataType,
    label: column.name,
    type: "property",
  }));

export const completionSchema = (
  relations: readonly Relation[]
): SQLNamespace => {
  const schemas: Record<string, Record<string, SQLNamespace>> = {};
  for (const relation of relations) {
    const { schema, table, type } = relation;
    const tables = (schemas[schema] ??= {});
    tables[table.name] = {
      children: columnsOf(relation),
      self: { detail: type, label: table.name, type: "class" },
    };
  }
  return schemas;
};

const quoteFor = (dialect: DialectType, name: string): string => {
  if (PLAIN_NAME.test(name) || dialect === "sqlite") {
    return name;
  }
  if (dialect === "mysql") {
    return /^\w+$/.test(name) ? name : `\`${name}\``;
  }
  return dialect === "tsql" ? `[${name}]` : `"${name}"`;
};

// Columns of the tables the statement already names, so they complete
// without a table in front of them.
export const statementColumns = (
  relations: readonly Relation[],
  statement: string,
  dialect: DialectType
): Completion[] => {
  const words = new Set(
    (statement.match(WORD) ?? []).map((word) => word.toLowerCase())
  );
  const named = relations.filter(({ table }) =>
    words.has(table.name.toLowerCase())
  );
  const seen = new Map<string, Completion>();
  for (const { table } of named) {
    for (const column of table.columns) {
      if (!seen.has(column.name)) {
        seen.set(column.name, {
          apply: quoteFor(dialect, column.name),
          boost: COLUMN_BOOST,
          detail: table.name,
          label: column.name,
          type: "property",
        });
      }
    }
  }
  return [...seen.values()];
};

const columnSource =
  (relations: readonly Relation[], dialect: DialectType): CompletionSource =>
  (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[\w$]+/);
    const from = word?.from ?? context.pos;
    if (
      !(word || context.explicit) ||
      context.state.sliceDoc(from - 1, from) === "."
    ) {
      return null;
    }
    const text = context.state.sliceDoc();
    const statement = statementAt(
      splitSqlStatements(text, dialect),
      context.pos
    );
    const options = statementColumns(relations, statement?.text ?? "", dialect);
    return options.length > 0 ? { from, options, validFor: /^[\w$]*$/ } : null;
  };

export const sqlLanguage = (
  dialect: DialectType,
  schema: SchemaInfo | null
): Extension => {
  const sqlDialect = DIALECTS[dialect] ?? StandardSQL;
  const relations = schema ? relationsOf(schema) : [];
  return [
    sql({
      defaultSchema: schema?.schemas[0]?.name,
      dialect: sqlDialect,
      schema: completionSchema(relations),
      upperCaseKeywords: true,
    }),
    sqlDialect.language.data.of({
      autocomplete: columnSource(relations, dialect),
    }),
  ];
};
