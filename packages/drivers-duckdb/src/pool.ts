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
} from "@conch/core";
import type {
  DuckDBConnection,
  DuckDBInstance,
  DuckDBPreparedStatement,
} from "@duckdb/node-api";

import {
  applyRowWrites,
  changesRows,
  DbError,
  guardDestructive,
  OpenTransactions,
  parseDuckdb,
  rowsBySchema,
  schemaNames,
  tooManyRows,
  validateSchemaName,
  WRITE_STATEMENT_TIMEOUT_MS,
} from "@conch/core";
import { ResultReturnType } from "@duckdb/node-api";
import { randomUUID } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assertReadsOwnTables } from "./read-only-sources.ts";

type ReaderLike = Awaited<ReturnType<DuckDBConnection["runAndReadAll"]>>;

export class DuckdbPool implements Pool, GuardedWrite, SqlTransactions {
  readonly transactional = true;
  readonly #transactions = new OpenTransactions();
  readonly dialect: DialectType = "duckdb";
  readonly supportsExplain = true;
  #instance: DuckDBInstance | null;

  constructor(instance: DuckDBInstance) {
    this.#instance = instance;
  }

  get raw(): DuckDBInstance | null {
    return this.#instance;
  }

  async fetchVersion(): Promise<string> {
    const conn = await this.#connect();
    try {
      const r = await conn.runAndReadAll("SELECT version() AS version");
      const value = r.getRowsJson()[0]?.[0];
      return typeof value === "string" ? value : "";
    } catch (error) {
      throw mapDuckdbError(error);
    } finally {
      tryDisconnect(conn);
    }
  }

  async listDatabases(): Promise<string[]> {
    const conn = await this.#connect();
    try {
      const r = await conn.runAndReadAll(
        `SELECT DISTINCT schema_name
         FROM information_schema.schemata
         WHERE schema_name NOT IN ('information_schema', 'pg_catalog')
         ORDER BY schema_name`
      );
      return r
        .getRowsJson()
        .map((row) => row[0])
        .filter((value): value is string => typeof value === "string");
    } catch (error) {
      throw mapDuckdbError(error);
    } finally {
      tryDisconnect(conn);
    }
  }

  async fetchSchema(schemaName: string): Promise<SchemaInfo> {
    validateSchemaName(schemaName);
    const conn = await this.#connect();
    try {
      const [relations, columns, indexes, foreignKeys] = await Promise.all([
        fetchRelations(conn),
        fetchAllColumns(conn),
        fetchAllIndexes(conn),
        fetchAllForeignKeys(conn),
      ]);
      const relationsOf = rowsBySchema(relations);
      const columnsOf = rowsBySchema(columns);
      const indexesOf = rowsBySchema(indexes);
      const foreignKeysOf = rowsBySchema(foreignKeys);
      return {
        schemas: schemaNames(schemaName, relations).map((name) => ({
          name,
          ...buildSchemaItem(
            relationsOf(name),
            columnsOf(name),
            indexesOf(name),
            foreignKeysOf(name)
          ),
        })),
      };
    } catch (error) {
      throw mapDuckdbError(error);
    } finally {
      tryDisconnect(conn);
    }
  }

  async execute(
    sql: string,
    maxRows: number,
    schema: string | null,
    signal: AbortSignal,
    options: ExecuteOptions = {}
  ): Promise<ExecuteResult> {
    const conn = await this.#connect();
    const release = bindAbort(conn, signal);
    try {
      if (schema) {
        validateSchemaName(schema);
        await conn.run(`SET search_path = '${schema}'`);
      }
      const run = () => runStatement(conn, sql, options.params);
      const reader = options.readOnly
        ? await readOnly(conn, signal, async () => {
            await assertReadsOwnTables(conn, sql);
            return run();
          })
        : await run();
      const allRows = reader.getRowsJson() as unknown[][];
      const isTruncated = allRows.length > maxRows;
      const rows = isTruncated ? allRows.slice(0, maxRows) : allRows;
      const columns = readerColumns(reader);
      return {
        columns,
        executionTimeMs: 0,
        isTruncated,
        resultType: "tabular",
        rowCount: rows.length,
        rows,
      };
    } catch (error) {
      if (signal.aborted && signal.reason instanceof DbError) {
        throw signal.reason;
      }
      throw mapDuckdbError(error);
    } finally {
      release();
    }
  }

  executeWrite(
    sql: string,
    params: BindValue[],
    { maxAffectedRows, ...options }: GuardedWriteOptions
  ): Promise<{ affectedRows: number }> {
    return this.#inWriteTransaction(options, async (conn) => {
      const affectedRows = changedRows(await runStatement(conn, sql, params));
      if (affectedRows > maxAffectedRows) {
        throw tooManyRows(affectedRows, maxAffectedRows);
      }
      return { affectedRows };
    });
  }

  executeRowWrites(
    writes: readonly RowWrite[],
    options: RowWriteOptions
  ): Promise<{ affectedRows: number }> {
    return this.#inWriteTransaction(options, (conn) =>
      applyRowWrites(
        writes,
        {
          read: async (sql, params) => {
            const reader = await runStatement(conn, sql, params);
            return reader.getRowsJson() as unknown[][];
          },
          write: async (sql, params) =>
            changedRows(await runStatement(conn, sql, params)),
        },
        options.signal
      )
    );
  }

  async beginTransaction(schema: string | null): Promise<SqlTransaction> {
    if (schema) {
      validateSchemaName(schema);
    }
    const conn = await this.#connect();
    try {
      if (schema) {
        await conn.run(`SET search_path = '${schema}'`);
      }
      await conn.run("BEGIN TRANSACTION");
    } catch (error) {
      tryDisconnect(conn);
      throw mapDuckdbError(error);
    }
    return this.#transactions.start({
      commit: () => conn.run("COMMIT"),
      interrupt: async () => {
        await Promise.resolve();
        conn.interrupt();
      },
      // DuckDB has no savepoints. A statement that fails while it runs aborts
      // the transaction, and then even this probe fails.
      keep: () => conn.run("SELECT 1"),
      mapError: mapDuckdbError,
      mark: async () => {
        await Promise.resolve();
      },
      query: (sql, maxRows) => queryStatement(conn, sql, maxRows),
      release: () => tryDisconnect(conn),
      rollback: () => conn.run("ROLLBACK"),
      undo: () => conn.run("SELECT 1"),
    });
  }

  async #inWriteTransaction<T>(
    { schema, signal }: RowWriteOptions,
    work: (conn: DuckDBConnection) => Promise<T>
  ): Promise<T> {
    const conn = await this.#connect();
    const release = bindAbort(conn, signal);
    const timer = setTimeout(() => {
      try {
        conn.interrupt();
      } catch {
        // best-effort
      }
    }, WRITE_STATEMENT_TIMEOUT_MS);
    try {
      if (schema) {
        validateSchemaName(schema);
        await conn.run(`SET search_path = '${schema}'`);
      }
      await conn.run("BEGIN TRANSACTION");
      try {
        const result = await work(conn);
        if (signal.aborted) {
          throw DbError.cancelled();
        }
        await conn.run("COMMIT");
        return result;
      } catch (error) {
        await conn.run("ROLLBACK").catch(() => null);
        throw error;
      }
    } catch (error) {
      if (signal.aborted && signal.reason instanceof DbError) {
        throw signal.reason;
      }
      throw mapDuckdbError(error);
    } finally {
      clearTimeout(timer);
      release();
    }
  }

  async explain(
    sql: string,
    analyze: boolean,
    schema: string | null,
    signal: AbortSignal
  ): Promise<ExplainResult> {
    const trimmed = sql.trim().replace(/;+$/, "").trim();
    if (!trimmed) {
      throw new DbError("EXPLAIN_EMPTY", "Cannot EXPLAIN empty SQL");
    }
    if (analyze) {
      guardDestructive(trimmed);
    }

    const conn = await this.#connect();
    const release = bindAbort(conn, signal);
    const start = performance.now();
    try {
      if (schema) {
        validateSchemaName(schema);
        await conn.run(`SET search_path = '${schema}'`);
      }

      const { raw, json } = analyze
        ? await runAnalyzeJson(conn, trimmed)
        : await runExplainJson(conn, trimmed);

      const root = parseDuckdb(json as never);
      return {
        analyzeRan: analyze,
        engine: "duckdb",
        executionTimeMs: Math.round(performance.now() - start),
        raw,
        root,
        supportsAnalyze: true,
      };
    } catch (error) {
      if (signal.aborted && signal.reason instanceof DbError) {
        throw signal.reason;
      }
      if (error instanceof DbError) {
        throw error;
      }
      throw mapDuckdbError(error);
    } finally {
      release();
    }
  }

  async close(): Promise<void> {
    this.#instance = null;
    await this.#transactions.rollbackAll();
  }

  #connect(): Promise<DuckDBConnection> {
    if (!this.#instance) {
      return Promise.reject(
        new DbError("POOL_CLOSED", "DuckDB pool is closed")
      );
    }
    return this.#instance.connect();
  }
}

function readerColumns(reader: ReaderLike): ColumnInfo[] {
  const names = reader.columnNames();
  return names.map((name, i) => ({
    name,
    typeName: reader.columnType(i).toString(),
  }));
}

// A statement with RETURNING reports its rows instead of a change count.
function changedRows(reader: ReaderLike): number {
  return reader.returnType === ResultReturnType.QUERY_RESULT
    ? reader.getRowsJson().length
    : reader.rowsChanged;
}

async function queryStatement(
  conn: DuckDBConnection,
  sql: string,
  maxRows: number
): Promise<StatementOutcome> {
  const reader = await runStatement(conn, sql);
  const hasRows = reader.returnType === ResultReturnType.QUERY_RESULT;
  const rows = hasRows ? (reader.getRowsJson() as unknown[][]) : [];
  const shown = rows.slice(0, maxRows);
  return {
    affectedRows: changesRows(sql, "duckdb") ? changedRows(reader) : null,
    result: {
      columns: hasRows ? readerColumns(reader) : [],
      executionTimeMs: 0,
      isTruncated: rows.length > maxRows,
      resultType: "tabular",
      rowCount: shown.length,
      rows: shown,
    },
  };
}

function tryDisconnect(conn: DuckDBConnection): void {
  try {
    conn.disconnect();
  } catch {
    // already closed
  }
}

const MAX_INT32 = 2_147_483_647;

// The library picks a type from the value: it has none for NULL, and it
// reads every whole number as 32-bit.
const bindParam = (
  statement: DuckDBPreparedStatement,
  index: number,
  value: BindValue
): void => {
  if (value === null) {
    statement.bindNull(index);
  } else if (typeof value === "string") {
    statement.bindVarchar(index, value);
  } else if (typeof value === "boolean") {
    statement.bindBoolean(index, value);
  } else if (!Number.isSafeInteger(value)) {
    statement.bindDouble(index, value);
  } else if (Math.abs(value) > MAX_INT32) {
    statement.bindBigInt(index, BigInt(value));
  } else {
    statement.bindInteger(index, value);
  }
};

async function runStatement(
  conn: DuckDBConnection,
  sql: string,
  params: BindValue[] = []
): Promise<ReaderLike> {
  if (params.length === 0) {
    return conn.runAndReadAll(sql);
  }
  const statement = await conn.prepare(sql);
  for (const [index, value] of params.entries()) {
    bindParam(statement, index + 1, value);
  }
  return statement.runAndReadAll();
}

async function readOnly<T>(
  conn: DuckDBConnection,
  signal: AbortSignal,
  work: () => Promise<T>
): Promise<T> {
  await conn.run("BEGIN TRANSACTION READ ONLY");
  try {
    return await work();
  } finally {
    if (!signal.aborted) {
      try {
        await conn.run("ROLLBACK");
      } catch {
        // best-effort
      }
    }
  }
}

function bindAbort(conn: DuckDBConnection, signal: AbortSignal): () => void {
  let released = false;
  const releaseOnce = () => {
    if (released) {
      return;
    }
    released = true;
    tryDisconnect(conn);
  };
  if (signal.aborted) {
    try {
      conn.interrupt();
    } catch {
      // best-effort
    }
    releaseOnce();
    throw DbError.cancelled();
  }
  const onAbort = () => {
    try {
      conn.interrupt();
    } catch {
      // best-effort
    }
  };
  signal.addEventListener("abort", onAbort, { once: true });
  return () => {
    signal.removeEventListener("abort", onAbort);
    releaseOnce();
  };
}

async function runExplainJson(
  conn: DuckDBConnection,
  trimmed: string
): Promise<{ raw: string; json: unknown }> {
  const reader = await conn.runAndReadAll(`EXPLAIN (FORMAT JSON) ${trimmed}`);
  const rows = reader.getRowsJson();
  const [first] = rows;
  const value = Array.isArray(first) ? first.at(-1) : undefined;
  if (typeof value !== "string") {
    throw new DbError("EXPLAIN_NO_OUTPUT", "DuckDB EXPLAIN produced no output");
  }
  return { json: JSON.parse(value), raw: value };
}

async function runAnalyzeJson(
  conn: DuckDBConnection,
  trimmed: string
): Promise<{ raw: string; json: unknown }> {
  const profilePath = join(
    tmpdir(),
    `conch_duckdb_profile_${randomUUID()}.json`
  );
  await conn.run("PRAGMA enable_profiling = 'json'");
  await conn.run(
    `PRAGMA profiling_output = '${profilePath.replaceAll("'", "''")}'`
  );
  try {
    await conn.run(trimmed);
  } finally {
    try {
      await conn.run("PRAGMA disable_profiling");
    } catch {
      // best-effort
    }
  }
  let raw: string;
  try {
    raw = await readFile(profilePath, "utf8");
  } catch {
    throw new DbError(
      "EXPLAIN_NO_OUTPUT",
      "DuckDB ANALYZE produced no profile output"
    );
  }
  try {
    await unlink(profilePath);
  } catch {
    // file may already be gone
  }
  const json = JSON.parse(raw) as unknown;
  // The profile root wrapper carries timing for the whole query but no
  // operator name. Label it so parseDuckdb yields a "Query" root instead of
  // "Unknown".
  if (
    json !== null &&
    typeof json === "object" &&
    !Array.isArray(json) &&
    !("name" in json) &&
    !("operator_type" in json)
  ) {
    (json as Record<string, unknown>).name = "Query";
  }
  return { json, raw };
}

export function mapDuckdbError(err: unknown): DbError {
  if (err instanceof DbError) {
    return err;
  }
  const e = err as { code?: string; message?: string; name?: string };
  const stringified = String(err);
  const message =
    (typeof e.message === "string" && e.message.length > 0 && e.message) ||
    (stringified !== "[object Object]" && stringified) ||
    e.name ||
    "DuckDB error";
  return new DbError(e.code ?? "DB_ERROR", message);
}

interface CatalogRow {
  table_schema: string;
}

interface RelationRow extends CatalogRow {
  table_name: string;
  table_type: string;
  estimated_size: string | number | null;
  comment?: string | null;
}

interface ColumnRow extends CatalogRow {
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: boolean;
  column_default: string | null;
  is_pk: boolean;
  comment?: string | null;
}

interface IndexRow extends CatalogRow {
  table_name: string;
  index_name: string;
  is_unique: boolean;
  expressions: string | null;
}

interface ForeignKeyRow extends CatalogRow {
  table_name: string;
  constraint_name: string | null;
  constraint_column_names: string[];
  referenced_table: string | null;
  referenced_column_names: string[];
}

interface TableLike {
  name: string;
  columns: ColumnDetail[];
  indexes: IndexItem[];
  foreignKeys: ForeignKeyItem[];
  rowEstimate: number | null;
  comment?: string;
}

interface ViewLike {
  name: string;
  columns: ColumnDetail[];
  comment?: string;
}

async function fetchRelations(conn: DuckDBConnection): Promise<RelationRow[]> {
  const reader = await conn.runAndReadAll(
    `SELECT t.table_schema AS table_schema,
            t.table_name AS table_name,
            t.table_type AS table_type,
            dt.estimated_size AS estimated_size,
            COALESCE(dt.comment, dv.comment) AS comment
       FROM information_schema.tables t
       LEFT JOIN duckdb_tables() dt
         ON dt.database_name = t.table_catalog
        AND dt.schema_name = t.table_schema
        AND dt.table_name  = t.table_name
       LEFT JOIN duckdb_views() dv
         ON dv.database_name = t.table_catalog
        AND dv.schema_name = t.table_schema
        AND dv.view_name   = t.table_name
       WHERE t.table_catalog = current_database()
       ORDER BY t.table_schema, t.table_name`
  );
  return reader.getRowObjectsJson() as unknown as RelationRow[];
}

async function fetchAllColumns(conn: DuckDBConnection): Promise<ColumnRow[]> {
  const reader = await conn.runAndReadAll(
    `WITH pk_columns AS (
       SELECT schema_name, table_name, unnest(constraint_column_names) AS column_name
         FROM duckdb_constraints()
        WHERE database_name = current_database()
          AND constraint_type = 'PRIMARY KEY'
     )
     SELECT c.schema_name     AS table_schema,
            c.table_name      AS table_name,
            c.column_name     AS column_name,
            c.data_type       AS data_type,
            c.is_nullable     AS is_nullable,
            c.column_default  AS column_default,
            (pk.column_name IS NOT NULL) AS is_pk,
            c.comment         AS comment
       FROM duckdb_columns() c
       LEFT JOIN pk_columns pk
         ON pk.schema_name = c.schema_name
        AND pk.table_name  = c.table_name
        AND pk.column_name = c.column_name
       WHERE c.database_name = current_database()
         AND NOT c.internal
       ORDER BY c.schema_name, c.table_name, c.column_index`
  );
  return reader.getRowObjectsJson() as unknown as ColumnRow[];
}

async function fetchAllIndexes(conn: DuckDBConnection): Promise<IndexRow[]> {
  const reader = await conn.runAndReadAll(
    `SELECT schema_name AS table_schema, table_name, index_name, is_unique, expressions
       FROM duckdb_indexes()
      WHERE database_name = current_database()
        AND NOT is_primary
      ORDER BY schema_name, table_name, index_name`
  );
  return reader.getRowObjectsJson() as unknown as IndexRow[];
}

async function fetchAllForeignKeys(
  conn: DuckDBConnection
): Promise<ForeignKeyRow[]> {
  const reader = await conn.runAndReadAll(
    `SELECT schema_name AS table_schema,
            table_name,
            constraint_name,
            constraint_column_names,
            referenced_table,
            referenced_column_names
       FROM duckdb_constraints()
      WHERE database_name = current_database()
        AND constraint_type = 'FOREIGN KEY'
      ORDER BY schema_name, table_name, constraint_name`
  );
  return reader.getRowObjectsJson() as unknown as ForeignKeyRow[];
}

export function parseExpressionList(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
    return [];
  }
  return trimmed
    .slice(1, -1)
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function parseRowEstimate(raw: string | number | null): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const est = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
  return Number.isFinite(est) && est >= 0 ? est : null;
}

function commentOf(comment: string | null | undefined): {
  comment?: string;
} {
  return comment ? { comment } : {};
}

function buildSchemaItem(
  relations: RelationRow[],
  columns: ColumnRow[],
  indexes: IndexRow[],
  foreignKeys: ForeignKeyRow[]
): { tables: TableLike[]; views: ViewLike[] } {
  const tables = new Map<string, TableLike>();
  const views = new Map<string, ViewLike>();

  for (const r of relations) {
    if (r.table_type === "VIEW") {
      views.set(r.table_name, {
        columns: [],
        name: r.table_name,
        ...commentOf(r.comment),
      });
    } else {
      tables.set(r.table_name, {
        columns: [],
        foreignKeys: [],
        indexes: [],
        name: r.table_name,
        rowEstimate: parseRowEstimate(r.estimated_size),
        ...commentOf(r.comment),
      });
    }
  }

  for (const c of columns) {
    const target = tables.get(c.table_name) ?? views.get(c.table_name);
    if (!target) {
      continue;
    }
    target.columns.push({
      dataType: c.data_type,
      defaultValue: c.column_default,
      isNullable: Boolean(c.is_nullable),
      isPrimaryKey: Boolean(c.is_pk),
      name: c.column_name,
      ...commentOf(c.comment),
    });
  }

  for (const i of indexes) {
    const table = tables.get(i.table_name);
    if (!table) {
      continue;
    }
    table.indexes.push({
      columns: parseExpressionList(i.expressions),
      isUnique: Boolean(i.is_unique),
      name: i.index_name,
    });
  }

  for (const f of foreignKeys) {
    const table = tables.get(f.table_name);
    if (!table || !f.referenced_table) {
      continue;
    }
    table.foreignKeys.push({
      columns: [...f.constraint_column_names],
      name: f.constraint_name ?? "",
      referencedColumns: [...f.referenced_column_names],
      referencedTable: f.referenced_table,
    });
  }

  return {
    tables: [...tables.values()],
    views: [...views.values()],
  };
}
