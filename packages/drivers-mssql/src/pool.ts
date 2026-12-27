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
  SchemaItem,
  SqlTransaction,
  SqlTransactions,
  TableItem,
  TabularResult,
  TransactionPort,
  ViewItem,
} from "@conch/core";
import type {
  ConnectionPool,
  IColumnMetadata,
  ISqlType,
  Request as MssqlRequest,
  Transaction,
} from "mssql";

import {
  applyRowWrites,
  changesRows,
  DbError,
  OpenTransactions,
  tooManyRows,
  validateSchemaName,
  WRITE_STATEMENT_TIMEOUT_MS,
} from "@conch/core";

import { exactValue } from "./exact-value.ts";

const POOL_CLOSED = new DbError("POOL_CLOSED", "MSSQL pool is closed");

function bindParams(request: MssqlRequest, params: BindValue[] = []): void {
  for (const [index, value] of params.entries()) {
    request.input(`p${index + 1}`, value);
  }
}

export function mapMssqlError(err: unknown): DbError {
  if (err instanceof DbError) {
    return err;
  }
  const e = err as { code?: string; message?: string; name?: string };
  const stringified = String(err);
  const message =
    (typeof e.message === "string" && e.message.length > 0 && e.message) ||
    (stringified !== "[object Object]" && stringified) ||
    e.name ||
    "MSSQL error";
  return new DbError(e.code ?? "DB_ERROR", message);
}

interface RelationRow {
  TABLE_SCHEMA: string;
  TABLE_NAME: string;
  TABLE_TYPE: string;
}

interface ColumnRow {
  TABLE_SCHEMA: string;
  TABLE_NAME: string;
  COLUMN_NAME: string;
  DATA_TYPE: string;
  IS_NULLABLE: string;
  COLUMN_DEFAULT: string | null;
  IS_PRIMARY_KEY: number | boolean;
}

interface IndexRow {
  TABLE_SCHEMA: string;
  TABLE_NAME: string;
  INDEX_NAME: string;
  IS_UNIQUE: number | boolean;
  COLUMN_NAME: string;
  KEY_ORDINAL: number;
}

interface ForeignKeyRow {
  TABLE_SCHEMA: string;
  TABLE_NAME: string;
  CONSTRAINT_NAME: string;
  ORDINAL: number;
  COLUMN_NAME: string;
  REFERENCED_TABLE_SCHEMA: string;
  REFERENCED_TABLE_NAME: string;
  REFERENCED_COLUMN_NAME: string;
}

function typeNameOf(meta: IColumnMetadata[string]): string {
  const factory = meta.type;
  const sqlType: ISqlType = typeof factory === "function" ? factory() : factory;
  const declaration = (sqlType as { type?: { declaration?: string } }).type
    ?.declaration;
  if (typeof declaration === "string" && declaration.length > 0) {
    return declaration;
  }
  return "";
}

type ColumnMetadata = IColumnMetadata[string];

// With `arrayRowMode` each row is an array, so two columns with the same name
// stay two columns. The library's types do not describe that shape.
interface ArrayResult {
  columns?: ColumnMetadata[][];
  recordset?: unknown[][];
  rowsAffected?: number[];
}

const toColumnInfo = (meta: ColumnMetadata): ColumnInfo => ({
  name: meta.name,
  typeName: typeNameOf(meta),
});

const toRow = (row: unknown[], columns: ColumnInfo[]): unknown[] =>
  columns.map((column, index) =>
    exactValue(row[index] ?? null, column.typeName)
  );

function isYes(value: unknown): boolean {
  if (typeof value === "string") {
    return value.toUpperCase() === "YES";
  }
  return Boolean(value);
}

function quoteIdentifier(name: string): string {
  return `[${name.replaceAll("]", "]]")}]`;
}

type RunInTransaction = (
  sql: string,
  params: BindValue[]
) => Promise<{ rows: unknown[][]; rowsAffected: number[] }>;

// The batch or a procedure in it committed or rolled back on its own.
const TRANSACTION_COUNT_MISMATCH = 266;

// One transaction, opened by us, that can still commit.
const STILL_OPEN =
  "IF XACT_STATE() <> 1 OR @@TRANCOUNT <> 1 THROW 50000, 'The transaction is gone.', 1;";

export class MssqlPool implements Pool, GuardedWrite, SqlTransactions {
  readonly dialect: DialectType = "tsql";
  readonly supportsExplain = false;
  #pool: ConnectionPool | null;
  readonly #defaultDatabase: string;
  readonly #openSession: (() => Promise<ConnectionPool>) | null;
  readonly #transactions = new OpenTransactions();

  constructor(
    pool: ConnectionPool,
    defaultDatabase: string,
    openSession: (() => Promise<ConnectionPool>) | null = null
  ) {
    this.#pool = pool;
    this.#defaultDatabase = defaultDatabase;
    this.#openSession = openSession;
  }

  get transactional(): boolean {
    return this.#openSession !== null;
  }

  get defaultDatabase(): string {
    return this.#defaultDatabase;
  }

  async fetchVersion(): Promise<string> {
    try {
      const pool = this.#requirePool();
      const r = await pool.query("SELECT @@VERSION AS version");
      const raw = r.recordset?.[0]?.version;
      const text = typeof raw === "string" ? raw : "";
      if (!text) {
        return "";
      }
      const firstLine = text.split(/\r?\n/)[0]?.trim() ?? "";
      return firstLine;
    } catch (error) {
      throw mapMssqlError(error);
    }
  }

  async listDatabases(): Promise<string[]> {
    try {
      const pool = this.#requirePool();
      const r = await pool.query(
        `SELECT name FROM sys.databases
         WHERE name NOT IN ('master', 'tempdb', 'model', 'msdb')
         ORDER BY name`
      );
      const rows = (r.recordset ?? []) as { name?: string }[];
      return rows
        .map((row) => row.name)
        .filter((n): n is string => typeof n === "string");
    } catch (error) {
      throw mapMssqlError(error);
    }
  }

  async fetchSchema(database: string): Promise<SchemaInfo> {
    validateSchemaName(database);
    try {
      const pool = this.#requirePool();
      const [relations, columns, indexes, foreignKeys] = await Promise.all([
        fetchRelations(pool, database),
        fetchColumns(pool, database),
        fetchIndexes(pool, database),
        fetchForeignKeys(pool, database),
      ]);
      return {
        schemas: buildSchemaItems(relations, columns, indexes, foreignKeys),
      };
    } catch (error) {
      throw mapMssqlError(error);
    }
  }

  async execute(
    sql: string,
    maxRows: number,
    schema: string | null,
    signal: AbortSignal,
    options: ExecuteOptions = {}
  ): Promise<ExecuteResult> {
    if (signal.aborted) {
      throw signal.reason instanceof DbError
        ? signal.reason
        : DbError.cancelled();
    }
    if (schema) {
      validateSchemaName(schema);
    }
    const pool = this.#requirePool();
    const request = pool.request();
    const onAbort = () => {
      try {
        request.cancel();
      } catch {
        // best-effort
      }
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      if (schema) {
        await request.query(`USE ${quoteIdentifier(schema)}`);
      }
      bindParams(request, options.params);
      request.arrayRowMode = true;
      const result: unknown = await request.query(
        options.readOnly ? inRolledBackTransaction(sql) : sql
      );
      return shapeExecuteResult(result as ArrayResult, maxRows);
    } catch (error) {
      if (signal.aborted) {
        throw signal.reason instanceof DbError
          ? signal.reason
          : DbError.cancelled();
      }
      throw mapMssqlError(error);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  executeWrite(
    sql: string,
    params: BindValue[],
    { maxAffectedRows, ...options }: GuardedWriteOptions
  ): Promise<{ affectedRows: number }> {
    return this.#inWriteTransaction(options, async (run) => {
      const { rowsAffected } = await run(sql, params);
      const affectedRows = rowsAffected.reduce((sum, count) => sum + count, 0);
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
    return this.#inWriteTransaction(options, (run) =>
      applyRowWrites(
        writes,
        {
          read: async (sql, params) => {
            const { rows } = await run(sql, params);
            return rows;
          },
          // Triggers report their own counts first; the statement's is last.
          write: async (sql, params) => {
            const { rowsAffected } = await run(sql, params);
            return rowsAffected.at(-1) ?? 0;
          },
        },
        options.signal
      )
    );
  }

  // A session of its own, closed afterwards: whatever it sets stays out of
  // the pool.
  async beginTransaction(schema: string | null): Promise<SqlTransaction> {
    if (schema) {
      validateSchemaName(schema);
    }
    this.#requirePool();
    const session = await this.#openSession?.();
    if (!session) {
      throw DbError.unsupported("This connection can't open a transaction.");
    }
    try {
      if (schema) {
        await session.query(`USE ${quoteIdentifier(schema)}`);
      }
      const transaction = session.transaction();
      await transaction.begin();
      return this.#transactions.start(
        mssqlTransaction(transaction, () => closeQuietly(session))
      );
    } catch (error) {
      await closeQuietly(session);
      throw mapMssqlError(error);
    }
  }

  async #inWriteTransaction<T>(
    { schema, signal }: RowWriteOptions,
    work: (run: RunInTransaction) => Promise<T>
  ): Promise<T> {
    if (signal.aborted) {
      throw signal.reason instanceof DbError
        ? signal.reason
        : DbError.cancelled();
    }
    if (schema) {
      validateSchemaName(schema);
    }
    const transaction = this.#requirePool().transaction();
    await transaction.begin();
    let running: MssqlRequest | null = null;
    const cancel = () => {
      try {
        running?.cancel();
      } catch {
        // best-effort
      }
    };
    const run: RunInTransaction = async (sql, params) => {
      const request = transaction.request();
      running = request;
      bindParams(request, params);
      request.arrayRowMode = true;
      const result: unknown = await request.query(sql);
      const { rowsAffected } = result as ArrayResult;
      return {
        rows: shapeExecuteResult(
          result as ArrayResult,
          Number.POSITIVE_INFINITY
        ).rows,
        rowsAffected: rowsAffected ?? [],
      };
    };
    const timer = setTimeout(cancel, WRITE_STATEMENT_TIMEOUT_MS);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      if (schema) {
        await run(`USE ${quoteIdentifier(schema)}`, []);
      }
      const result = await work(run);
      if (signal.aborted) {
        throw DbError.cancelled();
      }
      await transaction.commit();
      return result;
    } catch (error) {
      await transaction.rollback().catch(() => null);
      if (signal.aborted) {
        throw signal.reason instanceof DbError
          ? signal.reason
          : DbError.cancelled();
      }
      throw mapMssqlError(error);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }

  explain(
    _sql: string,
    _analyze: boolean,
    _schema: string | null,
    _signal: AbortSignal
  ): Promise<ExplainResult> {
    return Promise.reject(
      DbError.unsupported(`${this.dialect} does not support EXPLAIN`)
    );
  }

  async close(): Promise<void> {
    const pool = this.#pool;
    if (!pool) {
      return;
    }
    this.#pool = null;
    await this.#transactions.rollbackAll();
    await closeQuietly(pool);
  }

  #requirePool(): ConnectionPool {
    if (!this.#pool) {
      throw POOL_CLOSED;
    }
    return this.#pool;
  }
}

async function closeQuietly(pool: ConnectionPool): Promise<void> {
  try {
    await pool.close();
  } catch {
    // pool may already be closing
  }
}

function mssqlTransaction(
  transaction: Transaction,
  release: () => void
): TransactionPort {
  const control = (sql: string) => transaction.request().query(sql);
  let running: MssqlRequest | null = null;
  return {
    commit: () => transaction.commit(),
    committedBy: (error) =>
      (error as { number?: number }).number === TRANSACTION_COUNT_MISMATCH,
    interrupt: async () => {
      await Promise.resolve();
      running?.cancel();
    },
    keep: () => control(STILL_OPEN),
    mapError: mapMssqlError,
    mark: () => control("SAVE TRANSACTION conch_statement"),
    query: async (sql, maxRows) => {
      const request = transaction.request();
      running = request;
      request.arrayRowMode = true;
      const raw: unknown = await request.query(sql);
      const answer = raw as ArrayResult;
      const result = shapeExecuteResult(answer, maxRows);
      return {
        // Triggers report their own counts first; the statement's is last.
        affectedRows: changesRows(sql, "tsql")
          ? (answer.rowsAffected?.at(-1) ?? 0)
          : null,
        result: { ...result, rowCount: result.rows.length },
      };
    },
    release,
    rollback: () => transaction.rollback(),
    undo: () => control(`${STILL_OPEN}\nROLLBACK TRANSACTION conch_statement;`),
  };
}

// SQL Server has no read-only transactions; one batch keeps BEGIN and ROLLBACK
// on one connection, and XACT_ABORT rolls back when the statement fails.
function inRolledBackTransaction(sql: string): string {
  const statement = sql.trim().replace(/;[\s;]*$/, "");
  return `SET XACT_ABORT ON;\nBEGIN TRANSACTION;\n${statement}\n;\nIF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;`;
}

function shapeExecuteResult(
  result: ArrayResult,
  maxRows: number
): TabularResult {
  const { recordset } = result;
  if (!recordset) {
    const totalAffected = (result.rowsAffected ?? []).reduce(
      (sum, n) => sum + n,
      0
    );
    return {
      columns: [],
      executionTimeMs: 0,
      isTruncated: false,
      resultType: "tabular",
      rowCount: totalAffected,
      rows: [],
    };
  }
  const columns = (result.columns?.[0] ?? []).map(toColumnInfo);
  const rows = recordset.slice(0, maxRows).map((row) => toRow(row, columns));
  return {
    columns,
    executionTimeMs: 0,
    isTruncated: recordset.length > maxRows,
    resultType: "tabular",
    rowCount: rows.length,
    rows,
  };
}

async function fetchRelations(
  pool: ConnectionPool,
  database: string
): Promise<RelationRow[]> {
  const r = await pool.query(
    `SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE
     FROM ${quoteIdentifier(database)}.INFORMATION_SCHEMA.TABLES
     ORDER BY TABLE_SCHEMA, TABLE_NAME`
  );
  return (r.recordset ?? []) as unknown as RelationRow[];
}

async function fetchColumns(
  pool: ConnectionPool,
  database: string
): Promise<ColumnRow[]> {
  const dbName = quoteIdentifier(database);
  const r = await pool.query(
    `SELECT c.TABLE_SCHEMA, c.TABLE_NAME, c.COLUMN_NAME, c.DATA_TYPE,
            c.IS_NULLABLE, c.COLUMN_DEFAULT,
            CASE WHEN pk.COLUMN_NAME IS NULL THEN 0 ELSE 1 END AS IS_PRIMARY_KEY
     FROM ${dbName}.INFORMATION_SCHEMA.COLUMNS c
     LEFT JOIN (
       SELECT kcu.TABLE_SCHEMA, kcu.TABLE_NAME, kcu.COLUMN_NAME
       FROM ${dbName}.INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
       JOIN ${dbName}.INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
         ON tc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
         AND tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
       WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
     ) pk
       ON pk.TABLE_SCHEMA = c.TABLE_SCHEMA
       AND pk.TABLE_NAME = c.TABLE_NAME
       AND pk.COLUMN_NAME = c.COLUMN_NAME
     ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION`
  );
  return (r.recordset ?? []) as unknown as ColumnRow[];
}

async function fetchIndexes(
  pool: ConnectionPool,
  database: string
): Promise<IndexRow[]> {
  const dbName = quoteIdentifier(database);
  const r = await pool.query(
    `SELECT s.name AS TABLE_SCHEMA, t.name AS TABLE_NAME,
            i.name AS INDEX_NAME, i.is_unique AS IS_UNIQUE,
            c.name AS COLUMN_NAME, ic.key_ordinal AS KEY_ORDINAL
     FROM ${dbName}.sys.indexes i
     JOIN ${dbName}.sys.index_columns ic
       ON i.object_id = ic.object_id AND i.index_id = ic.index_id
     JOIN ${dbName}.sys.columns c
       ON ic.object_id = c.object_id AND ic.column_id = c.column_id
     JOIN ${dbName}.sys.tables t ON i.object_id = t.object_id
     JOIN ${dbName}.sys.schemas s ON t.schema_id = s.schema_id
     WHERE i.is_primary_key = 0 AND i.is_hypothetical = 0 AND i.name IS NOT NULL
     ORDER BY s.name, t.name, i.name, ic.key_ordinal`
  );
  return (r.recordset ?? []) as unknown as IndexRow[];
}

async function fetchForeignKeys(
  pool: ConnectionPool,
  database: string
): Promise<ForeignKeyRow[]> {
  const dbName = quoteIdentifier(database);
  const r = await pool.query(
    `SELECT s.name AS TABLE_SCHEMA, t.name AS TABLE_NAME,
            fk.name AS CONSTRAINT_NAME,
            fkc.constraint_column_id AS ORDINAL,
            c.name AS COLUMN_NAME,
            rs.name AS REFERENCED_TABLE_SCHEMA,
            rt.name AS REFERENCED_TABLE_NAME,
            rc.name AS REFERENCED_COLUMN_NAME
     FROM ${dbName}.sys.foreign_keys fk
     JOIN ${dbName}.sys.foreign_key_columns fkc
       ON fk.object_id = fkc.constraint_object_id
     JOIN ${dbName}.sys.tables t ON fk.parent_object_id = t.object_id
     JOIN ${dbName}.sys.schemas s ON t.schema_id = s.schema_id
     JOIN ${dbName}.sys.columns c
       ON fkc.parent_object_id = c.object_id
       AND fkc.parent_column_id = c.column_id
     JOIN ${dbName}.sys.tables rt ON fk.referenced_object_id = rt.object_id
     JOIN ${dbName}.sys.schemas rs ON rt.schema_id = rs.schema_id
     JOIN ${dbName}.sys.columns rc
       ON fkc.referenced_object_id = rc.object_id
       AND fkc.referenced_column_id = rc.column_id
     ORDER BY s.name, t.name, fk.name, fkc.constraint_column_id`
  );
  return (r.recordset ?? []) as unknown as ForeignKeyRow[];
}

const tableKey = (row: { TABLE_SCHEMA: string; TABLE_NAME: string }): string =>
  JSON.stringify([row.TABLE_SCHEMA, row.TABLE_NAME]);

function buildSchemaItems(
  relations: RelationRow[],
  columns: ColumnRow[],
  indexes: IndexRow[],
  foreignKeys: ForeignKeyRow[]
): SchemaItem[] {
  const colsByTable = groupBy(columns, tableKey);
  const idxByTable = groupBy(indexes, tableKey);
  const fksByTable = groupBy(foreignKeys, tableKey);
  const toView = (rel: RelationRow): ViewItem => ({
    columns: (colsByTable.get(tableKey(rel)) ?? []).map(toColumnDetail),
    name: rel.TABLE_NAME,
  });
  const toTable = (rel: RelationRow): TableItem => ({
    ...toView(rel),
    foreignKeys: shapeForeignKeys(fksByTable.get(tableKey(rel)) ?? []),
    indexes: shapeIndexes(idxByTable.get(tableKey(rel)) ?? []),
    rowEstimate: null,
  });
  return [...groupBy(relations, (rel) => rel.TABLE_SCHEMA)].map(
    ([name, members]) => ({
      name,
      tables: members.filter((rel) => rel.TABLE_TYPE !== "VIEW").map(toTable),
      views: members.filter((rel) => rel.TABLE_TYPE === "VIEW").map(toView),
    })
  );
}

const referencedTableOf = (row: ForeignKeyRow): string =>
  row.REFERENCED_TABLE_SCHEMA === row.TABLE_SCHEMA
    ? row.REFERENCED_TABLE_NAME
    : `${row.REFERENCED_TABLE_SCHEMA}.${row.REFERENCED_TABLE_NAME}`;

function toColumnDetail(c: ColumnRow): ColumnDetail {
  return {
    dataType: c.DATA_TYPE,
    defaultValue: c.COLUMN_DEFAULT,
    isNullable: isYes(c.IS_NULLABLE),
    isPrimaryKey: Boolean(c.IS_PRIMARY_KEY),
    name: c.COLUMN_NAME,
  };
}

function shapeIndexes(rows: IndexRow[]): IndexItem[] {
  const grouped = new Map<string, IndexRow[]>();
  for (const r of rows) {
    const list = grouped.get(r.INDEX_NAME) ?? [];
    list.push(r);
    grouped.set(r.INDEX_NAME, list);
  }
  return [...grouped.entries()].map(([name, group]) => {
    const ordered = [...group].toSorted(
      (a, b) => a.KEY_ORDINAL - b.KEY_ORDINAL
    );
    return {
      columns: ordered.map((g) => g.COLUMN_NAME),
      isUnique: Boolean(group[0]?.IS_UNIQUE),
      name,
    };
  });
}

function shapeForeignKeys(rows: ForeignKeyRow[]): ForeignKeyItem[] {
  const grouped = new Map<string, ForeignKeyRow[]>();
  for (const r of rows) {
    const list = grouped.get(r.CONSTRAINT_NAME) ?? [];
    list.push(r);
    grouped.set(r.CONSTRAINT_NAME, list);
  }
  return [...grouped.entries()].map(([name, group]) => {
    const ordered = [...group].toSorted((a, b) => a.ORDINAL - b.ORDINAL);
    return {
      columns: ordered.map((g) => g.COLUMN_NAME),
      name,
      referencedColumns: ordered.map((g) => g.REFERENCED_COLUMN_NAME),
      referencedTable: ordered[0] ? referencedTableOf(ordered[0]) : "",
    };
  });
}

function groupBy<T, K>(arr: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of arr) {
    const key = keyOf(item);
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return map;
}

export type { MssqlRequest };
