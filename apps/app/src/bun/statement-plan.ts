import type { DialectType } from "@conch/core";

import { assertReadOnly } from "@conch/agent";
import { statementWords } from "@conch/core";

export type StatementPlan =
  | { kind: "read" }
  | { kind: "write" }
  | { kind: "begin" }
  | { kind: "commit" }
  | { kind: "rollback" }
  // The database can't undo it, so it runs alone after its own confirmation.
  | { kind: "outside" }
  | { kind: "refused"; reason: string };

type Words = readonly string[];
type Matches = (words: Words) => boolean;

const SAVEPOINTS =
  "Savepoints aren't needed here: a statement that fails is undone on its own.";
const PREPARED = "Conch can't follow prepared transactions.";
const NESTED_CONTROL =
  "Run BEGIN TRAN, COMMIT and ROLLBACK as statements of their own.";

const MYSQL_TRANSACTIONAL = new Set([
  "call",
  "delete",
  "do",
  "execute",
  "explain",
  "insert",
  "load",
  "prepare",
  "deallocate",
  "replace",
  "select",
  "set",
  "show",
  "table",
  "update",
  "values",
  "with",
]);
const SQLITE_OUTSIDE = new Set(["attach", "detach", "pragma", "vacuum"]);
const TSQL_OUTSIDE = new Set(["backup", "reconfigure", "restore"]);
const DUCKDB_OUTSIDE = new Set(["checkpoint", "force", "vacuum"]);
const OBJECT_CHANGES = new Set(["alter", "create", "drop"]);
const SERVER_OBJECTS = new Set(["database", "subscription", "tablespace"]);

const changesServerObject: Matches = ([first = "", second = ""]) =>
  OBJECT_CHANGES.has(first) && SERVER_OBJECTS.has(second);

const OUTSIDE: Partial<Record<DialectType, Matches>> = {
  duckdb: ([first = ""]) => DUCKDB_OUTSIDE.has(first),
  mysql: ([first = ""]) => !MYSQL_TRANSACTIONAL.has(first),
  postgresql: (words) =>
    words[0] === "vacuum" ||
    changesServerObject(words) ||
    (words[0] === "alter" && words[1] === "system") ||
    (words.includes("concurrently") && words[0] !== "refresh"),
  sqlite: ([first = ""]) => SQLITE_OUTSIDE.has(first),
  tsql: (words) =>
    TSQL_OUTSIDE.has(words[0] ?? "") || changesServerObject(words),
};

// They describe the database, but the guard for AI answers refuses every
// PRAGMA. The run is still read only.
const SQLITE_READ_PRAGMAS = new Set([
  "compile_options",
  "database_list",
  "foreign_key_check",
  "foreign_key_list",
  "index_info",
  "index_list",
  "index_xinfo",
  "integrity_check",
  "quick_check",
  "table_info",
  "table_list",
  "table_xinfo",
]);
const DUCKDB_READS = new Set(["from", "pivot", "summarize", "unpivot"]);

const isEngineRead = (dialect: DialectType, words: Words): boolean =>
  (dialect === "sqlite" &&
    words[0] === "pragma" &&
    SQLITE_READ_PRAGMAS.has(words[1] ?? "")) ||
  (dialect === "duckdb" && DUCKDB_READS.has(words[0] ?? ""));

const isTransactionWord = (word: string | undefined): boolean =>
  word === "tran" || word === "transaction";

const isBegin = ([first, second]: Words, dialect: DialectType): boolean =>
  first === "start"
    ? second === "transaction"
    : first === "begin" && (dialect !== "tsql" || isTransactionWord(second));

const controlPlan = (
  words: Words,
  dialect: DialectType
): StatementPlan | null => {
  const [first = "", second] = words;
  if (isBegin(words, dialect)) {
    return { kind: "begin" };
  }
  if (
    second === "prepared" ||
    (first === "prepare" && isTransactionWord(second))
  ) {
    return { kind: "refused", reason: PREPARED };
  }
  if (
    first === "savepoint" ||
    first === "release" ||
    (first === "save" && isTransactionWord(second)) ||
    (first === "rollback" && words.includes("to"))
  ) {
    return { kind: "refused", reason: SAVEPOINTS };
  }
  if (first === "commit" || first === "end") {
    return { kind: "commit" };
  }
  return first === "rollback" || first === "abort"
    ? { kind: "rollback" }
    : null;
};

// SQL Server runs a whole batch as one statement, so one inside it could end
// the transaction Conch keeps.
const endsTransactionInside = (words: Words): boolean =>
  !OBJECT_CHANGES.has(words[0] ?? "") &&
  words.some(
    (word, index) =>
      word === "commit" ||
      word === "rollback" ||
      ((word === "begin" || word === "save") &&
        isTransactionWord(words[index + 1]))
  );

export const planStatement = (
  sql: string,
  dialect: DialectType
): StatementPlan => {
  const words = statementWords(sql, dialect);
  const control = controlPlan(words, dialect);
  if (control) {
    return control;
  }
  if (isEngineRead(dialect, words) || assertReadOnly(sql, dialect).ok) {
    return { kind: "read" };
  }
  if (dialect === "tsql" && endsTransactionInside(words)) {
    return { kind: "refused", reason: NESTED_CONTROL };
  }
  return OUTSIDE[dialect]?.(words) ? { kind: "outside" } : { kind: "write" };
};
