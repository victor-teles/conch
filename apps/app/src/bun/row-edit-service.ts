import type { DatabaseConnection, Pool, SchemaInfo } from "@conch/core";
import type { TableRef } from "@conch/core/table-rows";
import type {
  ActionOutcome,
  ActionPreview,
  ActionTargetSummary,
  RowChange,
  TableColumn,
  TableEditing,
  TablePage,
  TableTarget,
} from "@conch/rpc";

import { DbError, supportsGuardedWrites } from "@conch/core";
import {
  isEditableColumn,
  rowKeyOf,
  supportsTableRows,
  tablePageSql,
} from "@conch/core/table-rows";
import {
  ACTION_TOKEN_TTL_MS,
  OpenTableRequest,
  PrepareRowChangesRequest,
  TABLE_PAGE_ROWS,
} from "@conch/rpc";

import type { ResolvedCall } from "./action-executor.ts";
import type { AuditedRun, AuditedRunner } from "./audited-run.ts";
import type { LoadedRows } from "./row-edit-preview.ts";
import type { WritePermissions } from "./write-permissions.ts";

import { redactionFor } from "./audited-run.ts";
import { tabular } from "./connection-access.ts";
import { compiledChanges, planChanges, saveLabel } from "./row-edit-preview.ts";

export const MAX_TABLE_PAGES = 10;
const READ_TIMEOUT_MS = 30_000;

export interface RowEditDeps {
  findConnection(id: string): Promise<DatabaseConnection | null>;
  openPool(
    connection: DatabaseConnection
  ): Promise<{ pool: Pool; database: string }>;
  loadSchema(connectionId: string, database: string): Promise<SchemaInfo>;
  permissions: Pick<WritePermissions, "isAllowed">;
  runAudited: AuditedRunner;
  newId(): string;
  newToken(): string;
  now(): Date;
}

interface CachedPage extends LoadedRows {
  connectionId: string;
  database: string;
  editing: TableEditing;
}

interface Pending {
  run: AuditedRun;
  call: ResolvedCall;
  connectionId: string;
  expiresAt: number;
}

const failure = (code: string, message: string): DbError =>
  new DbError(code, message);

const connectionMissing = (): DbError =>
  failure("CONNECTION_MISSING", "This connection no longer exists.");

const writesOff = (connection: DatabaseConnection): DbError =>
  failure(
    "WRITES_NOT_ALLOWED",
    `Changes are off for ${connection.name}. Turn on Allow write actions in its settings.`
  );

const summaryOf = (connection: DatabaseConnection): ActionTargetSummary => ({
  environment: connection.environment ?? null,
  kind: "sql",
  name: connection.name,
});

const columnsOf = ({ dialect, table }: TableRef): TableColumn[] => {
  const key = new Set(rowKeyOf(dialect, table));
  return table.columns.map((column) => ({
    dataType: column.dataType,
    hasDefault: column.defaultValue !== null,
    isEditable: isEditableColumn(dialect, column),
    isKey: key.has(column),
    isNullable: column.isNullable,
    name: column.name,
  }));
};

const assertEditable = (
  { dialect, table }: TableRef,
  changes: readonly RowChange[]
): void => {
  const locked = new Set(
    table.columns
      .filter((column) => !isEditableColumn(dialect, column))
      .map((column) => column.name)
  );
  for (const change of changes) {
    const names = change.kind === "delete" ? [] : Object.keys(change.values);
    const refused = names.find((name) => locked.has(name));
    if (refused) {
      throw failure("COLUMN_READ_ONLY", `${refused} can't be edited here.`);
    }
  }
};

// Pages and saves for one table at a time. Bun keeps the rows it showed, so
// a save names rows by their place and bun checks them against the server.
export const createRowEditService = (deps: RowEditDeps) => {
  const pages = new Map<string, CachedPage>();
  const tokens = new Map<string, Pending>();
  const reading: { controller: AbortController | null } = { controller: null };

  const requireConnection = async (id: string): Promise<DatabaseConnection> => {
    const connection = await deps.findConnection(id);
    if (!connection) {
      throw connectionMissing();
    }
    return connection;
  };

  const rememberPage = (page: CachedPage): string => {
    const pageId = deps.newId();
    pages.set(pageId, page);
    for (const id of [...pages.keys()].slice(0, -MAX_TABLE_PAGES)) {
      pages.delete(id);
    }
    return pageId;
  };

  const pruneTokens = (): void => {
    const now = deps.now().getTime();
    for (const [token, pending] of tokens) {
      if (pending.expiresAt <= now) {
        tokens.delete(token);
      }
    }
  };

  const resolveTable = async (
    connection: DatabaseConnection,
    { schema, table: name }: TableTarget
  ) => {
    const { database, pool } = await deps.openPool(connection);
    const { dialect } = pool;
    if (!(dialect && supportsTableRows(dialect))) {
      throw DbError.unsupported(
        "Opening tables doesn't work with this database yet."
      );
    }
    const info = await deps.loadSchema(connection.id, database);
    const table = info.schemas
      .find((item) => item.name === schema)
      ?.tables.find((item) => item.name === name);
    if (!table) {
      throw failure("TABLE_MISSING", `${name} no longer exists.`);
    }
    return { database, pool, ref: { dialect, schema, table } };
  };

  const editingOf = async (
    connection: DatabaseConnection,
    pool: Pool,
    { dialect, table }: TableRef
  ): Promise<TableEditing> => {
    if (!supportsGuardedWrites(pool)) {
      return {
        reason: "Conch can't change rows in this database.",
        state: "unavailable",
      };
    }
    if (!rowKeyOf(dialect, table)) {
      return {
        reason: `${table.name} has no primary key, so its rows can't be told apart.`,
        state: "unavailable",
      };
    }
    return (await deps.permissions.isAllowed("connection", connection.id))
      ? { state: "ready" }
      : { state: "off" };
  };

  // A newer request replaces the one before it: only one table is on screen.
  const readRows = async (
    pool: Pool,
    database: string,
    ref: TableRef,
    { filter, offset }: { filter: string; offset: number }
  ): Promise<unknown[][]> => {
    const controller = new AbortController();
    reading.controller?.abort(DbError.cancelled());
    reading.controller = controller;
    const timer = setTimeout(
      () => controller.abort(DbError.timeout()),
      READ_TIMEOUT_MS
    );
    const limit = TABLE_PAGE_ROWS + 1;
    const { params, sql } = tablePageSql(ref, { filter, limit, offset });
    try {
      const result = await pool.execute(
        sql,
        limit,
        database,
        controller.signal,
        { params, readOnly: true }
      );
      return tabular(result).rows;
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    discardToken(token: unknown): void {
      tokens.delete(String(token));
    },

    async execute(token: string): Promise<ActionOutcome> {
      const pending = tokens.get(token);
      tokens.delete(token);
      if (!pending || deps.now().getTime() >= pending.expiresAt) {
        throw failure(
          "TOKEN_EXPIRED",
          "This confirmation expired. Review your changes again."
        );
      }
      const connection = await requireConnection(pending.connectionId);
      if (!(await deps.permissions.isAllowed("connection", connection.id))) {
        throw writesOff(connection);
      }
      return deps.runAudited(pending.run, pending.call);
    },

    async openTable(input: unknown): Promise<TablePage> {
      const request = OpenTableRequest.parse(input);
      const connection = await requireConnection(request.connectionId);
      const { database, pool, ref } = await resolveTable(connection, request);
      const read = await readRows(pool, database, ref, request);
      const rows = read.slice(0, TABLE_PAGE_ROWS);
      const editing = await editingOf(connection, pool, ref);
      return {
        columns: columnsOf(ref),
        editing,
        hasMore: read.length > TABLE_PAGE_ROWS,
        offset: request.offset,
        pageId: rememberPage({
          connectionId: connection.id,
          database,
          editing,
          ref,
          rows,
        }),
        rows,
      };
    },

    owns: (token: unknown): token is string =>
      typeof token === "string" && tokens.has(token),

    async prepare(input: unknown): Promise<ActionPreview> {
      const { changes, pageId } = PrepareRowChangesRequest.parse(input);
      const page = pages.get(pageId);
      if (!page) {
        throw failure(
          "PAGE_EXPIRED",
          "These rows were loaded too long ago. Reload the table to save changes."
        );
      }
      const connection = await requireConnection(page.connectionId);
      if (page.editing.state === "unavailable") {
        throw failure("NOT_EDITABLE", page.editing.reason);
      }
      if (!(await deps.permissions.isAllowed("connection", connection.id))) {
        throw writesOff(connection);
      }
      assertEditable(page.ref, changes);
      const planned = planChanges(page, changes);
      const writes = planned.map(({ write }) => write);
      const label = saveLabel(changes.length, page.ref.table.name);
      const bound = planned.flatMap((change) => change.bound);
      const compiled = compiledChanges(writes);
      const summary = summaryOf(connection);
      const expiresAt = deps.now().getTime() + ACTION_TOKEN_TTL_MS;
      const token = deps.newToken();
      pruneTokens();
      tokens.set(token, {
        call: {
          connectionId: connection.id,
          database: page.database,
          kind: "rows",
          writes,
        },
        connectionId: connection.id,
        expiresAt,
        run: {
          actionId: "row-edit",
          auditWidgetId: null,
          bound,
          compiled,
          effect: "write",
          label,
          redact: redactionFor(connection),
          summary,
        },
      });
      return {
        bound,
        compiled,
        effect: "write",
        expiresAt: new Date(expiresAt).toISOString(),
        label,
        limits: { maxAffectedRows: writes.length },
        target: summary,
        token,
      };
    },
  };
};

export type RowEditService = ReturnType<typeof createRowEditService>;
