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
  FieldDef,
  Pool as PgPoolType,
  PoolClient,
  QueryArrayConfig,
  QueryArrayResult,
} from "pg";

import {
  applyRowWrites,
  DbError,
  guardDestructive,
  OpenTransactions,
  parsePostgres,
  rowsBySchema,
  schemaNames,
  tooManyRows,
  validateSchemaName,
  WRITE_STATEMENT_TIMEOUT_MS,
} from "@conch/core";
import { tlsFailure } from "@conch/core/tls";
import { types } from "pg";

const OID_TO_NAME = buildOidToName();

function buildOidToName(): Map<number, string> {
  const map = new Map<number, string>();
  for (const [name, oid] of Object.entries(types.builtins)) {
    if (typeof oid === "number") {
      map.set(oid, name);
    }
  }
  return map;
}

function typeNameForOid(oid: number): string {
  return OID_TO_NAME.get(oid) ?? `OID_${oid}`;
}

const NOOP = (): void => {
  // intentionally empty: swallows pool/transaction cleanup errors
};

export class PostgresPool implements Pool, GuardedWrite, SqlTransactions {
  readonly transactional = true;
  readonly dialect: DialectType = "postgresql";
  readonly supportsExplain = true;
  readonly #pool: PgPoolType;
  readonly #transactions = new OpenTransactions();

  constructor(pool: PgPoolType) {
    this.#pool = pool;
  }

  get raw(): PgPoolType {
    return this.#pool;
  }

  async fetchVersion(): Promise<string> {
    try {
      const r = await this.#pool.query<{ version: string }>("SELECT version()");
      const full = r.rows[0]?.version ?? "";
      return full.split(/\s+/).slice(0, 2).join(" ");
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async listDatabases(): Promise<string[]> {
    try {
      const r = await this.#pool.query<{ schema_name: string }>(
        `SELECT schema_name FROM information_schema.schemata
         WHERE schema_name NOT IN ('pg_catalog','information_schema','pg_toast')
         ORDER BY schema_name`
      );
      return r.rows.map((row) => row.schema_name);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async fetchSchema(schemaName: string): Promise<SchemaInfo> {
    validateSchemaName(schemaName);
    try {
      const [relations, columns, indexes, foreignKeys] = await Promise.all([
        fetchRelations(this.#pool),
        fetchAllColumns(this.#pool),
        fetchAllIndexes(this.#pool),
        fetchAllForeignKeys(this.#pool),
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
      throw mapPgError(error);
    }
  }

  async execute(
    sql: string,
    maxRows: number,
    schema: string | null,
    signal: AbortSignal,
    options: ExecuteOptions = {}
  ): Promise<ExecuteResult> {
    const client = await this.#pool.connect();
    const release = bindAbort(client, signal);
    try {
      if (schema) {
        validateSchemaName(schema);
        await client.query(`SET search_path TO "${schema}"`);
      }
      let rows: unknown[][];
      let columns: ColumnInfo[];
      let isTruncated = false;
      try {
        const query = toArrayQuery(sql, options.params);
        const result = options.readOnly
          ? await queryReadOnly(client, query, signal)
          : await client.query(query);
        if (Array.isArray(result.rows) && result.rows.length > maxRows) {
          rows = result.rows.slice(0, maxRows) as unknown[][];
          isTruncated = true;
        } else {
          rows = (result.rows ?? []) as unknown[][];
        }
        columns = (result.fields ?? []).map(toColumnInfo);
      } finally {
        if (schema && !signal.aborted) {
          try {
            await client.query("RESET search_path");
          } catch {
            // best-effort
          }
        }
      }
      return {
        columns,
        executionTimeMs: 0,
        isTruncated,
        resultType: "tabular",
        rowCount: rows.length,
        rows: rows.map(jsonifyRow) as never,
      };
    } catch (error) {
      if (signal.aborted && signal.reason instanceof DbError) {
        throw signal.reason;
      }
      throw mapPgError(error);
    } finally {
      release();
    }
  }

  executeWrite(
    sql: string,
    params: BindValue[],
    { maxAffectedRows, ...options }: GuardedWriteOptions
  ): Promise<{ affectedRows: number }> {
    return this.#inWriteTransaction(options, async (client) => {
      const affectedRows = await writeRows(client, sql, params);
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
    return this.#inWriteTransaction(options, (client) =>
      applyRowWrites(
        writes,
        {
          read: async (sql, params) => {
            const result = await runSingle(client, toArrayQuery(sql, params));
            return result.rows.map(jsonifyRow);
          },
          write: (sql, params) => writeRows(client, sql, params),
        },
        options.signal
      )
    );
  }

  async beginTransaction(schema: string | null): Promise<SqlTransaction> {
    if (schema) {
      validateSchemaName(schema);
    }
    try {
      const client = await this.#pool.connect();
      return await this.#startTransaction(client, schema);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async #startTransaction(
    client: PoolClient,
    schema: string | null
  ): Promise<SqlTransaction> {
    try {
      await client.query("BEGIN");
      if (schema) {
        await client.query(`SET LOCAL search_path TO "${schema}"`);
      }
      const { rows } = await client.query<{ pid: number }>(
        "SELECT pg_backend_pid() AS pid"
      );
      return this.#transactions.start({
        commit: () => client.query("COMMIT"),
        interrupt: () =>
          this.#pool.query("SELECT pg_cancel_backend($1)", [rows[0]?.pid]),
        keep: () => client.query("RELEASE SAVEPOINT conch_statement"),
        mapError: mapPgError,
        mark: () => client.query("SAVEPOINT conch_statement"),
        query: (sql, maxRows) => queryStatement(client, sql, maxRows),
        // Closed, not handed back: whatever the session set stays out of
        // the pool.
        release: () => client.release(true),
        rollback: () => client.query("ROLLBACK"),
        undo: () => client.query("ROLLBACK TO SAVEPOINT conch_statement"),
      });
    } catch (error) {
      client.release(true);
      throw error;
    }
  }

  async #inWriteTransaction<T>(
    { schema, signal }: RowWriteOptions,
    work: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.#pool.connect();
    const release = bindAbort(client, signal);
    try {
      await client.query("BEGIN");
      try {
        await client.query(
          `SET LOCAL statement_timeout = ${WRITE_STATEMENT_TIMEOUT_MS}`
        );
        if (schema) {
          validateSchemaName(schema);
          await client.query(`SET LOCAL search_path TO "${schema}"`);
        }
        const result = await work(client);
        if (signal.aborted) {
          throw DbError.cancelled();
        }
        await client.query("COMMIT");
        return result;
      } catch (error) {
        if (!signal.aborted) {
          await client.query("ROLLBACK").catch(NOOP);
        }
        throw error;
      }
    } catch (error) {
      if (signal.aborted && signal.reason instanceof DbError) {
        throw signal.reason;
      }
      throw mapPgError(error);
    } finally {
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
    const opts = analyze
      ? "ANALYZE, BUFFERS, VERBOSE, FORMAT JSON"
      : "VERBOSE, FORMAT JSON";
    const wrapped = `EXPLAIN (${opts}) ${trimmed}`;

    const client = await this.#pool.connect();
    const release = bindAbort(client, signal);
    const start = performance.now();
    try {
      await client.query("BEGIN");
      try {
        if (analyze) {
          await client.query("SET TRANSACTION READ ONLY");
        }
        if (schema) {
          validateSchemaName(schema);
          await client.query(`SET LOCAL search_path TO "${schema}"`);
        }
        const result = await client.query<{ "QUERY PLAN": unknown }>(wrapped);
        const raw = (result.rows[0] as { "QUERY PLAN": unknown } | undefined)?.[
          "QUERY PLAN"
        ];
        const root = parsePostgres((Array.isArray(raw) ? raw : [raw]) as never);
        return {
          analyzeRan: analyze,
          engine: "postgresql",
          executionTimeMs: Math.round(performance.now() - start),
          raw: JSON.stringify(raw, null, 2),
          root,
          supportsAnalyze: true,
        };
      } finally {
        if (!signal.aborted) {
          try {
            await client.query("ROLLBACK");
          } catch {
            // best-effort
          }
        }
      }
    } catch (error) {
      if (signal.aborted && signal.reason instanceof DbError) {
        throw signal.reason;
      }
      throw mapExplainError(error, analyze);
    } finally {
      release();
    }
  }

  async close(): Promise<void> {
    await this.#transactions.rollbackAll();
    try {
      await this.#pool.end();
    } catch {
      // pool may already be ending
    }
  }
}

function toArrayQuery(sql: string, params?: BindValue[]): QueryArrayConfig {
  if (!params || params.length === 0) {
    return { rowMode: "array", text: sql };
  }
  return { rowMode: "array", text: sql, values: params };
}

// The extended protocol takes exactly one statement, so SQL that hides a
// second one (a COMMIT, then a write) is refused by the server itself.
interface SingleStatementQuery extends QueryArrayConfig {
  queryMode: "extended";
}

const singleStatement = (query: QueryArrayConfig): SingleStatementQuery => ({
  ...query,
  queryMode: "extended",
});

const multipleResults = (): DbError =>
  new DbError("MULTIPLE_STATEMENTS", "Only one statement can run at a time.");

async function runSingle(
  client: PoolClient,
  query: QueryArrayConfig
): Promise<QueryArrayResult> {
  const result: unknown = await client.query(singleStatement(query));
  if (Array.isArray(result)) {
    throw multipleResults();
  }
  return result as QueryArrayResult;
}

const ROW_COMMANDS = new Set(["DELETE", "INSERT", "MERGE", "UPDATE"]);

async function queryStatement(
  client: PoolClient,
  sql: string,
  maxRows: number
): Promise<StatementOutcome> {
  const { command, fields, rowCount, rows } = await runSingle(
    client,
    toArrayQuery(sql)
  );
  const shown = rows.slice(0, maxRows).map(jsonifyRow);
  return {
    affectedRows: ROW_COMMANDS.has(command) ? rowCount : null,
    result: {
      columns: fields.map(toColumnInfo),
      executionTimeMs: 0,
      isTruncated: rows.length > maxRows,
      resultType: "tabular",
      rowCount: shown.length,
      rows: shown,
    },
  };
}

async function writeRows(
  client: PoolClient,
  sql: string,
  params: BindValue[]
): Promise<number> {
  const { rowCount } = await runSingle(client, {
    rowMode: "array",
    text: sql,
    values: params,
  });
  if (rowCount === null) {
    throw multipleResults();
  }
  return rowCount;
}

async function queryReadOnly(
  client: PoolClient,
  query: QueryArrayConfig,
  signal: AbortSignal
): Promise<QueryArrayResult> {
  await client.query("BEGIN READ ONLY");
  try {
    return await runSingle(client, query);
  } finally {
    if (!signal.aborted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // best-effort
      }
    }
  }
}

function toColumnInfo(field: FieldDef): ColumnInfo {
  return { name: field.name, typeName: typeNameForOid(field.dataTypeID) };
}

function jsonifyRow(row: unknown[]): unknown[] {
  return row.map(jsonifyValue);
}

function jsonifyValue(v: unknown): unknown {
  if (v === null) {
    return null;
  }
  if (v instanceof Date) {
    return v.toISOString();
  }
  if (Buffer.isBuffer(v)) {
    return `\\x${v.toString("hex")}`;
  }
  if (typeof v === "bigint") {
    return v.toString();
  }
  if (Array.isArray(v)) {
    return v.map(jsonifyValue);
  }
  if (typeof v === "object") {
    const obj = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(obj)) {
      out[k] = jsonifyValue(val);
    }
    return out;
  }
  return v;
}

function bindAbort(client: PoolClient, signal: AbortSignal): () => void {
  let released = false;
  const releaseOnce = (destroy: boolean) => {
    if (released) {
      return;
    }
    released = true;
    try {
      client.release(destroy ? true : undefined);
    } catch {
      // pool may have already reaped the client
    }
  };
  if (signal.aborted) {
    releaseOnce(true);
    throw DbError.cancelled();
  }
  signal.addEventListener("abort", () => releaseOnce(true), { once: true });
  return () => releaseOnce(false);
}

export function mapPgError(err: unknown): DbError {
  if (err instanceof DbError) {
    return err;
  }
  const tls = tlsFailure(err);
  if (tls) {
    return tls;
  }
  if (err instanceof AggregateError && err.errors.length > 0) {
    const [inner, ...rest] = err.errors;
    const mapped = mapPgError(inner);
    if (rest.length === 0) {
      return mapped;
    }
    const extras = rest
      .map((sub) => (sub instanceof Error ? sub.message : String(sub)))
      .filter((m) => m.length > 0);
    const combined =
      extras.length > 0
        ? `${mapped.message} (also: ${extras.join("; ")})`
        : mapped.message;
    return new DbError(mapped.code, combined);
  }
  const e = err as { code?: string; message?: string; name?: string };
  const code = e.code ?? "DB_ERROR";
  const stringified = String(err);
  const message =
    (typeof e.message === "string" && e.message.length > 0 && e.message) ||
    (stringified !== "[object Object]" && stringified) ||
    e.name ||
    code;
  return new DbError(code, message);
}

function mapExplainError(err: unknown, analyze: boolean): DbError {
  const e = err as { code?: string };
  if (analyze && e.code === "25006") {
    return new DbError(
      "EXPLAIN_DESTRUCTIVE",
      "Refusing to EXPLAIN ANALYZE a statement that would modify data. Turn off ANALYZE to see the estimated plan."
    );
  }
  return mapPgError(err);
}

interface CatalogRow {
  table_schema: string;
}

interface RelationRow extends CatalogRow {
  name: string;
  kind: "r" | "p" | "f" | "v" | "m";
  row_estimate: string | null;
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
  columns: (string | null)[] | null;
}

interface ForeignKeyRow extends CatalogRow {
  table_name: string;
  constraint_name: string;
  column_name: string;
  referenced_schema: string;
  referenced_table: string;
  referenced_column: string;
}

// Schemas the server or an extension keeps for itself.
const USER_SCHEMAS = `n.nspname !~ '^(pg_|_timescaledb_)'
       AND n.nspname <> 'information_schema'
       AND has_schema_privilege(n.oid, 'USAGE')`;

const VIEW_KINDS = new Set<RelationRow["kind"]>(["v", "m"]);

async function fetchRelations(pool: PgPoolType): Promise<RelationRow[]> {
  const r = await pool.query<RelationRow>(
    `SELECT n.nspname AS table_schema,
            c.relname AS name,
            c.relkind AS kind,
            CASE WHEN c.relkind IN ('r', 'p') THEN c.reltuples::bigint ELSE NULL END AS row_estimate,
            obj_description(c.oid, 'pg_class') AS comment
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p', 'f', 'v', 'm')
       AND ${USER_SCHEMAS}
     ORDER BY n.nspname, c.relname`
  );
  return r.rows;
}

// information_schema.columns leaves out materialized views, so this reads the
// catalog and keeps the type names that view would have given.
async function fetchAllColumns(pool: PgPoolType): Promise<ColumnRow[]> {
  const r = await pool.query<ColumnRow>(
    `SELECT n.nspname AS table_schema,
            c.relname AS table_name,
            a.attname AS column_name,
            CASE
              WHEN t.typelem <> 0 AND t.typlen = -1 THEN 'ARRAY'
              WHEN tn.nspname = 'pg_catalog' THEN format_type(t.oid, NULL)
              ELSE 'USER-DEFINED'
            END AS data_type,
            NOT (a.attnotnull OR (declared.typtype = 'd' AND declared.typnotnull)) AS is_nullable,
            CASE WHEN a.attgenerated = '' THEN pg_get_expr(d.adbin, d.adrelid) END AS column_default,
            COALESCE(a.attnum = ANY (pk.indkey), FALSE) AS is_pk,
            col_description(c.oid, a.attnum) AS comment
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_type declared ON declared.oid = a.atttypid
     JOIN pg_type t
       ON t.oid = CASE WHEN declared.typtype = 'd' THEN declared.typbasetype ELSE declared.oid END
     JOIN pg_namespace tn ON tn.oid = t.typnamespace
     LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
     LEFT JOIN pg_index pk ON pk.indrelid = c.oid AND pk.indisprimary
     WHERE a.attnum > 0
       AND NOT a.attisdropped
       AND c.relkind IN ('r', 'p', 'f', 'v', 'm')
       AND ${USER_SCHEMAS}
     ORDER BY n.nspname, c.relname, a.attnum`
  );
  return r.rows;
}

async function fetchAllIndexes(pool: PgPoolType): Promise<IndexRow[]> {
  const r = await pool.query<IndexRow>(
    `SELECT n.nspname AS table_schema,
            t.relname AS table_name,
            i.relname AS index_name,
            ix.indisunique AS is_unique,
            array_agg(COALESCE(a.attname, '(expression)') ORDER BY k.ord) AS columns
     FROM pg_index ix
     JOIN pg_class t ON t.oid = ix.indrelid
     JOIN pg_class i ON i.oid = ix.indexrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN LATERAL generate_subscripts(ix.indkey, 1) AS k(ord) ON TRUE
     LEFT JOIN pg_attribute a
       ON a.attrelid = t.oid
      AND a.attnum   = ix.indkey[k.ord]
      AND ix.indkey[k.ord] <> 0
     WHERE t.relkind IN ('r', 'p')
       AND ${USER_SCHEMAS}
     GROUP BY n.nspname, t.relname, i.relname, ix.indisunique
     ORDER BY n.nspname, t.relname, i.relname`
  );
  return r.rows;
}

async function fetchAllForeignKeys(pool: PgPoolType): Promise<ForeignKeyRow[]> {
  const r = await pool.query<ForeignKeyRow>(
    `SELECT n.nspname  AS table_schema,
            c.relname  AS table_name,
            con.conname AS constraint_name,
            a.attname  AS column_name,
            rn.nspname AS referenced_schema,
            rc.relname AS referenced_table,
            ra.attname AS referenced_column
     FROM pg_constraint con
     JOIN pg_class c ON c.oid = con.conrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_class rc ON rc.oid = con.confrelid
     JOIN pg_namespace rn ON rn.oid = rc.relnamespace
     JOIN LATERAL generate_subscripts(con.conkey, 1) AS k(ord) ON TRUE
     JOIN pg_attribute a
       ON a.attrelid = con.conrelid AND a.attnum = con.conkey[k.ord]
     JOIN pg_attribute ra
       ON ra.attrelid = con.confrelid AND ra.attnum = con.confkey[k.ord]
     WHERE con.contype = 'f'
       AND con.conparentid = 0
       AND ${USER_SCHEMAS}
     ORDER BY n.nspname, c.relname, con.conname, k.ord`
  );
  return r.rows;
}

const referencedTableOf = (row: ForeignKeyRow): string =>
  row.referenced_schema === row.table_schema
    ? row.referenced_table
    : `${row.referenced_schema}.${row.referenced_table}`;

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

function parseRowEstimate(raw: string | null): number | null {
  if (raw === null) {
    return null;
  }
  const est = Number.parseInt(String(raw), 10);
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
    if (VIEW_KINDS.has(r.kind)) {
      views.set(r.name, { columns: [], name: r.name, ...commentOf(r.comment) });
    } else {
      tables.set(r.name, {
        columns: [],
        foreignKeys: [],
        indexes: [],
        name: r.name,
        rowEstimate: parseRowEstimate(r.row_estimate),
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
      columns: Array.isArray(i.columns)
        ? i.columns.filter((col): col is string => typeof col === "string")
        : [],
      isUnique: Boolean(i.is_unique),
      name: i.index_name,
    });
  }

  const fkByTable = new Map<string, Map<string, ForeignKeyItem>>();
  for (const f of foreignKeys) {
    if (!tables.has(f.table_name)) {
      continue;
    }
    let perTable = fkByTable.get(f.table_name);
    if (!perTable) {
      perTable = new Map<string, ForeignKeyItem>();
      fkByTable.set(f.table_name, perTable);
    }
    let entry = perTable.get(f.constraint_name);
    if (!entry) {
      entry = {
        columns: [],
        name: f.constraint_name,
        referencedColumns: [],
        referencedTable: referencedTableOf(f),
      };
      perTable.set(f.constraint_name, entry);
    }
    entry.columns.push(f.column_name);
    entry.referencedColumns.push(f.referenced_column);
  }
  for (const [tableName, perTable] of fkByTable) {
    const table = tables.get(tableName);
    if (table) {
      table.foreignKeys = [...perTable.values()];
    }
  }

  return {
    tables: [...tables.values()],
    views: [...views.values()],
  };
}

export { NOOP };
