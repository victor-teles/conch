import type { ColumnDetail, TabularResult } from "@conch/core/client";
import type {
  ActionOutcome,
  ActionPreview,
  BoundValue,
  OpenTableRequest,
  RowChange,
  TablePage,
} from "@conch/rpc";

import { DbError, relationsOf } from "@conch/core/client";
import { rowsPhrase, TABLE_PAGE_ROWS } from "@conch/rpc";

import { DEMO_SCHEMA } from "@/lib/browser-schema-stub";

const DEMO_ROWS = 230;
const TOKEN_TTL_MS = 120_000;
const COMPARISON = /^(?<name>\w+)\s*=\s*(?<value>.+)$/;
const REGIONS = ["EMEA", "APAC", "Americas", null];
const STATUSES = ["paid", "pending", "refunded"];
const NAMES = [
  "Ada Lovelace",
  "Grace Hopper",
  "Alan Turing",
  "Edsger Dijkstra",
];

type Row = unknown[];

const DEMO_VALUES: Record<string, (index: number) => unknown> = {
  created_at: (index) =>
    `2026-11-${String((index % 28) + 1).padStart(2, "0")} 09:30:00+00`,
  customer_id: (index) => (index % 40) + 1,
  email: (index) => `customer${index + 1}@example.com`,
  id: (index) => index + 1,
  name: (index) => NAMES[index % NAMES.length],
  region: (index) => REGIONS[index % REGIONS.length],
  status: (index) => STATUSES[index % STATUSES.length],
  total: (index) => (((index * 37) % 900) + 12.5).toFixed(2),
};

const demoCell = ({ name }: ColumnDetail, index: number): unknown =>
  (DEMO_VALUES[name] ?? (() => `${name} ${index + 1}`))(index);

interface TableStubDeps {
  connectionName: (id: string) => {
    name: string;
    environment: string | null;
  };
  isAllowed: (connectionId: string) => boolean;
}

interface StubTable {
  columns: ColumnDetail[];
  isView: boolean;
  rows: Row[];
}

interface StubPage {
  request: OpenTableRequest;
  rows: Row[];
}

interface StubSave {
  pageId: string;
  changes: readonly RowChange[];
}

const matcherFor = (columns: readonly ColumnDetail[], filter: string) => {
  const wanted = filter.trim().toLowerCase();
  const { name, value } = COMPARISON.exec(wanted)?.groups ?? {};
  const column = columns.findIndex((item) => item.name === name);
  if (column !== -1) {
    return (row: Row) => String(row[column]).toLowerCase() === value;
  }
  return (row: Row) =>
    row.some((cell) => String(cell).toLowerCase().includes(wanted));
};

const boundOf = (
  { columns }: StubTable,
  page: StubPage,
  change: RowChange,
  index: number
): BoundValue[] => {
  if (change.kind === "insert") {
    return Object.entries(change.values).map(([name, value]) => ({
      detail: `new row ${index + 1}`,
      from: "input",
      name,
      value,
    }));
  }
  const row = page.rows[change.rowIndex] ?? [];
  const id = `id ${String(row[0])}`;
  if (change.kind === "delete") {
    return [{ detail: "deleted", from: "row", name: "row", value: id }];
  }
  return Object.entries(change.values).map(([name, value]) => ({
    detail: `${id} · was ${String(row[columns.findIndex((item) => item.name === name)] ?? "NULL")}`,
    from: "input",
    name,
    value,
  }));
};

const statementOf = (table: string, { kind }: RowChange): string => {
  const statements: Record<RowChange["kind"], string> = {
    delete: `DELETE FROM "${table}" WHERE "id" = $1;`,
    insert: `INSERT INTO "${table}" DEFAULT VALUES;`,
    update: `UPDATE "${table}" SET … WHERE "id" = $1;`,
  };
  return statements[kind];
};

const applyChange = (table: StubTable, page: StubPage, change: RowChange) => {
  if (change.kind === "insert") {
    const id = Math.max(0, ...table.rows.map(([value]) => Number(value))) + 1;
    table.rows.push(
      table.columns.map(
        ({ name }) => change.values[name] ?? (name === "id" ? id : null)
      )
    );
    return;
  }
  const row = page.rows[change.rowIndex];
  const index = row ? table.rows.indexOf(row) : -1;
  if (index === -1) {
    throw new DbError("ROW_CHANGED", "This row changed since it was loaded.");
  }
  if (change.kind === "delete") {
    table.rows.splice(index, 1);
    return;
  }
  table.rows[index] = table.columns.map(({ name }, column) =>
    name in change.values ? change.values[name] : row?.[column]
  );
};

// Browser mode keeps the demo tables in memory, so an edit shows after a save
// and a reload of the page brings the first rows back.
export const createTableEmulator = (deps: TableStubDeps) => {
  const tables = new Map<string, StubTable>();
  const pages = new Map<string, StubPage>();
  const saves = new Map<string, StubSave>();

  const tableFor = (name: string): StubTable => {
    const known = tables.get(name);
    if (known) {
      return known;
    }
    const relation = relationsOf(DEMO_SCHEMA).find(
      (item) => item.table.name === name
    );
    if (!relation) {
      throw new DbError("TABLE_MISSING", `${name} no longer exists.`);
    }
    const { columns } = relation.table;
    const table = {
      columns,
      isView: relation.type === "view",
      rows: Array.from({ length: DEMO_ROWS }, (_, index) =>
        columns.map((column) => demoCell(column, index))
      ),
    };
    tables.set(name, table);
    return table;
  };

  return {
    discard: (token: string): boolean => saves.delete(token),

    execute: (token: string): ActionOutcome | null => {
      const save = saves.get(token);
      const page = save && pages.get(save.pageId);
      if (!page) {
        return null;
      }
      saves.delete(token);
      const table = tableFor(page.request.table);
      for (const change of save.changes) {
        applyChange(table, page, change);
      }
      const affectedRows = save.changes.length;
      return {
        affectedRows,
        durationMs: 12,
        ok: true,
        summary: `${rowsPhrase(affectedRows)} changed`,
      };
    },

    openTable: (request: OpenTableRequest): TablePage => {
      const { columns, isView, rows } = tableFor(request.table);
      const matching = rows.filter(matcherFor(columns, request.filter));
      const end = request.offset + TABLE_PAGE_ROWS;
      const page = { request, rows: matching.slice(request.offset, end) };
      const pageId = crypto.randomUUID();
      pages.set(pageId, page);
      return {
        columns: columns.map((column) => ({
          dataType: column.dataType,
          hasDefault: column.isPrimaryKey,
          isEditable: true,
          isKey: column.isPrimaryKey,
          isNullable: column.isNullable,
          name: column.name,
        })),
        editing: isView
          ? { reason: "Rows of a view can't be edited.", state: "unavailable" }
          : { state: deps.isAllowed(request.connectionId) ? "ready" : "off" },
        hasMore: matching.length > end,
        offset: request.offset,
        pageId,
        rows: page.rows,
      };
    },

    prepareRowChanges: ({
      changes,
      pageId,
    }: {
      changes: RowChange[];
      pageId: string;
    }): ActionPreview => {
      const page = pages.get(pageId);
      if (!page) {
        throw new DbError("PAGE_EXPIRED", "Reload the table to save changes.");
      }
      const { connectionId, table: name } = page.request;
      const table = tableFor(name);
      const token = crypto.randomUUID().replaceAll("-", "").slice(0, 22);
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      saves.set(token, { changes, pageId });
      return {
        bound: changes.flatMap((change, index) =>
          boundOf(table, page, change, index)
        ),
        compiled: {
          kind: "sql",
          params: [],
          statement: changes
            .map((change) => statementOf(name, change))
            .join("\n"),
        },
        effect: "write",
        expiresAt: new Date(expiresAt).toISOString(),
        label: `Save ${changes.length} ${changes.length === 1 ? "change" : "changes"} to ${name}`,
        limits: { maxAffectedRows: changes.length },
        target: { kind: "sql", ...deps.connectionName(connectionId) },
        token,
      };
    },

    preview: (name: string, limit: number): TabularResult | null => {
      if (!relationsOf(DEMO_SCHEMA).some(({ table }) => table.name === name)) {
        return null;
      }
      const { columns, rows } = tableFor(name);
      const shown = rows.slice(0, limit);
      return {
        columns: columns.map((column) => ({
          name: column.name,
          typeName: column.dataType,
        })),
        executionTimeMs: 8,
        isTruncated: rows.length > limit,
        resultType: "tabular",
        rowCount: shown.length,
        rows: shown,
      };
    },
  };
};
