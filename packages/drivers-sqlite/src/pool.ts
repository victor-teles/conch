import type {
  BindValue,
  ColumnDetail,
  ColumnInfo,
  DialectType,
  ExecuteOptions,
  ExecuteResult,
  ExplainResult,
  ForeignKeyItem,
  GuardedWrite,
  GuardedWriteOptions,
  IndexItem,
  Pool,
  RowWrite,
  RowWriteOptions,
  SchemaInfo,
  SqlTransaction,
  SqlTransactions,
  StatementOutcome,
  TableItem,
  TabularResult,
  TransactionPort,
  ViewItem,
} from "@conch/core";
import type { Database, Statement } from "bun:sqlite";

import {
  assertOneRowWritten,
  assertRowUnchanged,
  changesRows,
  DbError,
  OpenTransactions,
  tooManyRows,
  validateSchemaName,
} from "@conch/core";

const POOL_CLOSED = new DbError("POOL_CLOSED", "SQLite pool is closed");

export function mapSqliteError(err: unknown): DbError {
  if (err instanceof DbError) {
    return err;
  }
  const e = err as { code?: string; message?: string; name?: string };
  const stringified = String(err);
  const message =
    (typeof e.message === "string" && e.message.length > 0 && e.message) ||
    (stringified !== "[object Object]" && stringified) ||
    e.name ||
    "SQLite error";
  return new DbError(e.code ?? "DB_ERROR", message);
}

interface DatabaseRow {
  name: string;
}

interface RelationRow {
  name: string;
  type: string;
}

interface ColumnRow {
  cid: number;
  name: string;
  type: string | null;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

interface IndexRow {
  seq: number;
  name: string;
  unique: number;
  origin: string;
  partial: number;
}

interface IndexInfoRow {
  seqno: number;
  cid: number;
  name: string;
}

interface ForeignKeyRow {
  id: number;
  seq: number;
  table: string;
  from: string;
  to: string;
}

function coerceCell(value: unknown): unknown {
  if (typeof value === "bigint") {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }
  return value instanceof Uint8Array
    ? `0x${Buffer.from(value).toString("hex")}`
    : value;
}

function rowsToColumns(
  columnNames: string[],
  types: (string | null)[]
): ColumnInfo[] {
  return columnNames.map((name, i) => ({
    name,
    typeName: types[i] ?? "",
  }));
}

const LOCK_WAIT_MS = 2000;

export class SqlitePool implements Pool, GuardedWrite, SqlTransactions {
  readonly dialect: DialectType = "sqlite";
  readonly supportsExplain = false;
  #db: Database | null;
  readonly #engine: string;
  readonly #openAnother: (() => Database) | null;
  readonly #transactions = new OpenTransactions();

  // A database in memory belongs to its one connection, so it can't open
  // another.
  constructor(
    db: Database,
    engine: string,
    openAnother: (() => Database) | null = null
  ) {
    this.#db = db;
    this.#engine = engine;
    this.#openAnother = openAnother;
  }

  get transactional(): boolean {
    return this.#openAnother !== null;
  }

  get engine(): string {
    return this.#engine;
  }

  fetchVersion(): Promise<string> {
    try {
      const db = this.#requireDb();
      const stmt = db.query("SELECT sqlite_version() AS sqlite_version");
      const row = stmt.get() as { sqlite_version?: string } | null;
      const version = row?.sqlite_version;
      return Promise.resolve(version ? `SQLite ${version}` : "");
    } catch (error) {
      return Promise.reject(mapSqliteError(error));
    }
  }

  listDatabases(): Promise<string[]> {
    try {
      const db = this.#requireDb();
      const stmt = db.query("PRAGMA database_list");
      const rows = stmt.all() as DatabaseRow[];
      const names = rows
        .map((r) => r.name)
        .filter((n): n is string => typeof n === "string");
      return Promise.resolve(names.length > 0 ? names : ["main"]);
    } catch {
      return Promise.resolve(["main"]);
    }
  }

  fetchSchema(database: string): Promise<SchemaInfo> {
    try {
      validateSchemaName(database);
      const db = this.#requireDb();
      const relations = fetchRelations(db);
      const tables: TableItem[] = [];
      const views: ViewItem[] = [];
      for (const rel of relations) {
        const columns = fetchColumns(db, rel.name);
        if (rel.type === "view") {
          views.push({ columns, name: rel.name });
        } else {
          tables.push({
            columns,
            foreignKeys: fetchForeignKeys(db, rel.name),
            indexes: fetchIndexes(db, rel.name),
            name: rel.name,
            rowEstimate: null,
          });
        }
      }
      return Promise.resolve({
        schemas: [{ name: database, tables, views }],
      });
    } catch (error) {
      return Promise.reject(mapSqliteError(error));
    }
  }

  execute(
    sql: string,
    maxRows: number,
    _schema: string | null,
    signal: AbortSignal,
    options: ExecuteOptions = {}
  ): Promise<ExecuteResult> {
    if (signal.aborted) {
      return Promise.reject(
        signal.reason instanceof DbError ? signal.reason : DbError.cancelled()
      );
    }
    try {
      const db = this.#requireDb();
      const params = options.params ?? [];
      if (!options.readOnly) {
        return Promise.resolve(runStatement(db, sql, params, maxRows));
      }
      db.run("PRAGMA query_only = ON");
      try {
        return Promise.resolve(runStatement(db, sql, params, maxRows));
      } finally {
        db.run("PRAGMA query_only = OFF");
      }
    } catch (error) {
      return Promise.reject(mapSqliteError(error));
    }
  }

  executeWrite(
    sql: string,
    params: BindValue[],
    { maxAffectedRows, signal }: GuardedWriteOptions
  ): Promise<{ affectedRows: number }> {
    return this.#inWriteTransaction(signal, (db) => {
      const affectedRows = writeRows(db, sql, params);
      if (affectedRows > maxAffectedRows) {
        throw tooManyRows(affectedRows, maxAffectedRows);
      }
      return { affectedRows };
    });
  }

  executeRowWrites(
    writes: readonly RowWrite[],
    { signal }: RowWriteOptions
  ): Promise<{ affectedRows: number }> {
    return this.#inWriteTransaction(signal, (db) => {
      for (const { check, params, sql } of writes) {
        if (check) {
          const { rows } = runStatement(
            db,
            check.sql,
            check.params,
            Number.POSITIVE_INFINITY
          );
          assertRowUnchanged(rows, check.expected);
        }
        assertOneRowWritten(writeRows(db, sql, params));
      }
      return { affectedRows: writes.length };
    });
  }

  // The transaction has its own connection, so tables, boards and questions
  // keep reading what is saved.
  beginTransaction(_schema: string | null): Promise<SqlTransaction> {
    try {
      this.#requireDb();
      const db = this.#openAnother?.();
      if (!db) {
        throw DbError.unsupported(
          "Transactions need a database that is stored in a file."
        );
      }
      return Promise.resolve(this.#transactions.start(sqliteTransaction(db)));
    } catch (error) {
      return Promise.reject(mapSqliteError(error));
    }
  }

  // bun:sqlite runs synchronously, so the statement can't be interrupted
  // part-way; cancellation is honoured before it starts and before COMMIT.
  #inWriteTransaction<T>(
    signal: AbortSignal,
    work: (db: Database) => T
  ): Promise<T> {
    if (signal.aborted) {
      return Promise.reject(
        signal.reason instanceof DbError ? signal.reason : DbError.cancelled()
      );
    }
    try {
      const db = this.#requireDb();
      db.run("BEGIN IMMEDIATE");
      try {
        const result = work(db);
        if (signal.aborted) {
          throw DbError.cancelled();
        }
        db.run("COMMIT");
        return Promise.resolve(result);
      } catch (error) {
        db.run("ROLLBACK");
        throw error;
      }
    } catch (error) {
      return Promise.reject(mapSqliteError(error));
    }
  }

  explain(
    _sql: string,
    _analyze: boolean,
    _schema: string | null,
    _signal: AbortSignal
  ): Promise<ExplainResult> {
    return Promise.reject(
      DbError.unsupported(`${this.#engine} does not support EXPLAIN`)
    );
  }

  async close(): Promise<void> {
    const db = this.#db;
    if (!db) {
      return;
    }
    this.#db = null;
    await this.#transactions.rollbackAll();
    try {
      db.close();
    } catch {
      // already closed
    }
  }

  #requireDb(): Database {
    if (!this.#db) {
      throw POOL_CLOSED;
    }
    return this.#db;
  }
}

const queryStatement = (
  db: Database,
  sql: string,
  maxRows: number
): StatementOutcome => {
  const result = runStatement(db, sql, [], maxRows);
  return {
    affectedRows: changesRows(sql, "sqlite") ? result.rowCount : null,
    result: { ...result, rowCount: result.rows.length },
  };
};

const sqliteTransaction = (db: Database): TransactionPort => {
  const run = async (sql: string) => {
    await Promise.resolve();
    db.run(sql);
  };
  try {
    db.run(`PRAGMA busy_timeout = ${LOCK_WAIT_MS}`);
    db.run("BEGIN IMMEDIATE");
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    commit: () => run("COMMIT"),
    // bun:sqlite runs synchronously: nothing can reach a running statement.
    interrupt: async () => {
      await Promise.resolve();
    },
    keep: () => run("RELEASE conch_statement"),
    mapError: mapSqliteError,
    mark: () => run("SAVEPOINT conch_statement"),
    query: async (sql, maxRows) => {
      await Promise.resolve();
      return queryStatement(db, sql, maxRows);
    },
    release: () => db.close(),
    rollback: () => run("ROLLBACK"),
    undo: async () => {
      await run("ROLLBACK TO conch_statement");
      await run("RELEASE conch_statement");
    },
  };
};

const writeRows = (db: Database, sql: string, params: BindValue[]): number =>
  db.query<unknown, BindValue[]>(sql).run(...params).changes;

function runStatement(
  db: Database,
  sql: string,
  params: BindValue[],
  maxRows: number
): TabularResult {
  const start = performance.now();
  const stmt = db.query<unknown, BindValue[]>(sql);
  const { columnNames } = stmt;
  if (columnNames.length === 0) {
    const changes = stmt.run(...params);
    return {
      columns: [],
      executionTimeMs: Math.round(performance.now() - start),
      isTruncated: false,
      resultType: "tabular",
      rowCount: changes.changes,
      rows: [],
    };
  }
  stmt.safeIntegers(true);
  const allRows = stmt.values(...params) as unknown[][];
  const { columnTypes } = stmt;
  const isTruncated = allRows.length > maxRows;
  const rows = (isTruncated ? allRows.slice(0, maxRows) : allRows).map((row) =>
    row.map(coerceCell)
  );
  return {
    columns: rowsToColumns(columnNames, columnTypes),
    executionTimeMs: Math.round(performance.now() - start),
    isTruncated,
    resultType: "tabular",
    rowCount: rows.length,
    rows,
  };
}

function fetchRelations(db: Database): RelationRow[] {
  const stmt = db.query(
    `SELECT name, type FROM sqlite_master
     WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
     ORDER BY name`
  );
  return stmt.all() as RelationRow[];
}

function fetchColumns(db: Database, table: string): ColumnDetail[] {
  const stmt = db.query(
    `SELECT cid, name, "type" AS type, "notnull" AS "notnull", dflt_value, pk
     FROM pragma_table_info(?) ORDER BY cid`
  ) as Statement<ColumnRow, [string]>;
  const rows = stmt.all(table);
  return rows.map((r) => ({
    dataType: r.type ?? "",
    defaultValue: r.dflt_value ?? null,
    isNullable: r.notnull === 0,
    isPrimaryKey: r.pk > 0,
    name: r.name,
  }));
}

function fetchIndexes(db: Database, table: string): IndexItem[] {
  const listStmt = db.query(
    `SELECT seq, name, "unique" AS "unique", origin, partial
     FROM pragma_index_list(?)
     ORDER BY seq`
  ) as Statement<IndexRow, [string]>;
  const indexes = listStmt.all(table);
  const out: IndexItem[] = [];
  for (const idx of indexes) {
    if (idx.origin === "pk") {
      continue;
    }
    const infoStmt = db.query(
      `SELECT seqno, cid, name FROM pragma_index_info(?) ORDER BY seqno`
    ) as Statement<IndexInfoRow, [string]>;
    const info = infoStmt.all(idx.name);
    out.push({
      columns: info.map((c) => c.name),
      isUnique: idx.unique === 1,
      name: idx.name,
    });
  }
  return out;
}

function fetchForeignKeys(db: Database, table: string): ForeignKeyItem[] {
  const stmt = db.query(
    `SELECT id, seq, "table" AS "table", "from" AS "from", "to" AS "to"
     FROM pragma_foreign_key_list(?)
     ORDER BY id, seq`
  ) as Statement<ForeignKeyRow, [string]>;
  const rows = stmt.all(table);
  const grouped = new Map<number, ForeignKeyRow[]>();
  for (const r of rows) {
    const list = grouped.get(r.id) ?? [];
    list.push(r);
    grouped.set(r.id, list);
  }
  const out: ForeignKeyItem[] = [];
  for (const [id, group] of grouped) {
    out.push({
      columns: group.map((g) => g.from),
      name: `${table}_fk_${id}`,
      referencedColumns: group.map((g) => g.to),
      referencedTable: group[0]?.table ?? "",
    });
  }
  return out;
}
