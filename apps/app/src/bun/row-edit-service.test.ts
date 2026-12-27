import type { DatabaseConnection, SchemaInfo } from "@conch/core";
import type { ActionOutcome, RowChange } from "@conch/rpc";

import { TABLE_PAGE_ROWS } from "@conch/rpc";
import { describe, expect, it, vi } from "vitest";

import { createAuditedRunner } from "./audited-run.ts";
import { createRowEditService, MAX_TABLE_PAGES } from "./row-edit-service.ts";

const resolved = <T>(value: T): Promise<T> => {
  const settled = value;
  return Promise.resolve(settled);
};

const connection = {
  environment: "production",
  id: "pg",
  name: "shop-prod",
} as DatabaseConnection;

const column = (name: string, dataType: string, isPrimaryKey = false) => ({
  dataType,
  defaultValue: null,
  isNullable: !isPrimaryKey,
  isPrimaryKey,
  name,
});

const tableOf = (name: string, columns: ReturnType<typeof column>[]) => ({
  columns,
  foreignKeys: [],
  indexes: [],
  name,
  rowEstimate: null,
});

const schema: SchemaInfo = {
  schemas: [
    {
      name: "public",
      tables: [
        tableOf("orders", [
          column("id", "bigint", true),
          column("status", "text"),
          column("photo", "bytea"),
        ]),
        tableOf("events", [column("kind", "text")]),
      ],
      views: [{ columns: [column("id", "bigint")], name: "open_orders" }],
    },
  ],
};

const ROWS = [
  ["1", "new", null],
  ["2", "new", null],
  ["3", "paid", null],
];

const outcome: ActionOutcome = {
  affectedRows: 1,
  durationMs: 5,
  ok: true,
  summary: "1 row changed",
};

const setup = ({
  rows = ROWS as unknown[][],
  dialect = "postgresql" as string | null,
  writable = true,
} = {}) => {
  let time = Date.parse("2026-12-26T12:00:00.000Z");
  let ids = 0;
  const state = { allowed: true };
  const entries: Record<string, unknown>[] = [];
  const execute = vi.fn(
    (_sql: string, _limit: number, _db: string, signal: AbortSignal) => {
      const result = {
        columns: [],
        executionTimeMs: 0,
        isTruncated: false,
        resultType: "tabular",
        rowCount: rows.length,
        rows,
        signal,
      };
      return Promise.resolve(result);
    }
  );
  const pool = {
    dialect,
    execute,
    ...(writable ? { executeRowWrites: vi.fn(), executeWrite: vi.fn() } : {}),
  };
  const run = vi.fn(() => resolved(outcome));
  const nextId = () => {
    ids += 1;
    return `id-${ids}`;
  };
  const service = createRowEditService({
    findConnection: (id) => resolved(id === "pg" ? connection : null),
    loadSchema: () => resolved(schema),
    newId: nextId,
    newToken: () => `token-${nextId()}`,
    now: () => new Date(time),
    openPool: () => resolved({ database: "public", pool: pool as never }),
    permissions: { isAllowed: () => resolved(state.allowed) },
    runAudited: createAuditedRunner({
      audit: {
        append: (entry) => {
          entries.push(entry as Record<string, unknown>);
          return Promise.resolve();
        },
      },
      executor: { run },
      newId: nextId,
      now: () => new Date(time),
    }),
  });
  const open = (overrides = {}) =>
    service.openTable({
      connectionId: "pg",
      filter: "",
      offset: 0,
      schema: "public",
      table: "orders",
      ...overrides,
    });
  return {
    advance: (ms: number) => {
      time += ms;
    },
    entries,
    execute,
    open,
    prepare: async (changes: RowChange[]) => {
      const { pageId } = await open();
      return service.prepare({ changes, pageId });
    },
    run,
    service,
    state,
  };
};

const paid: RowChange = {
  kind: "update",
  rowIndex: 1,
  values: { status: "paid" },
};

describe("opening a table", () => {
  it("reads one page and says what can be edited", async () => {
    const { execute, open } = setup();
    await expect(
      open({ filter: "status = new", offset: 100 })
    ).resolves.toMatchObject({
      columns: [
        { isEditable: true, isKey: true, name: "id" },
        { isEditable: true, isKey: false, isNullable: true, name: "status" },
        { isEditable: false, name: "photo" },
      ],
      editing: { state: "ready" },
      hasMore: false,
      offset: 100,
      rows: ROWS,
    });
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining(
        'WHERE "status" = $1 ORDER BY "id" LIMIT 101 OFFSET 100'
      ),
      TABLE_PAGE_ROWS + 1,
      "public",
      expect.any(AbortSignal),
      { params: ["new"], readOnly: true }
    );
  });

  it("knows there is another page without counting the table", async () => {
    const rows = Array.from({ length: TABLE_PAGE_ROWS + 1 }, (_, index) => [
      String(index),
      "new",
      null,
    ]);
    const page = await setup({ rows }).open();
    expect(page.hasMore).toBeTruthy();
    expect(page.rows).toHaveLength(TABLE_PAGE_ROWS);
  });

  it("offers to turn changes on when they are off", async () => {
    const { open, state } = setup();
    state.allowed = false;
    await expect(open()).resolves.toMatchObject({ editing: { state: "off" } });
  });

  it.each([
    ["a table without a key", {}, { table: "events" }],
    ["a view", {}, { table: "open_orders" }],
    ["a database it can't write to", { writable: false }, {}],
  ])("only reads %s", async (_label, options, request) => {
    await expect(setup(options).open(request)).resolves.toMatchObject({
      editing: { reason: expect.any(String), state: "unavailable" },
    });
  });

  it.each([
    ["CONNECTION_MISSING", {}, { connectionId: "gone" }],
    ["TABLE_MISSING", {}, { table: "gone" }],
    ["UNSUPPORTED", { dialect: "clickhouse" }, {}],
    ["UNSUPPORTED", { dialect: null }, {}],
  ])("refuses with %s", async (code, options, request) => {
    await expect(setup(options).open(request)).rejects.toMatchObject({ code });
  });

  it("cancels the read a newer one replaces", async () => {
    const { execute, open } = setup();
    await Promise.all([open({ filter: "a" }), open({ filter: "ab" })]);
    const [first, second] = execute.mock.calls.map((call) => call[3]);
    expect(first?.aborted).toBeTruthy();
    expect(second?.aborted).toBeFalsy();
  });
});

describe("saving rows", () => {
  it("shows the whole save, deletes first and new rows last", async () => {
    const { prepare } = setup();
    await expect(
      prepare([
        { kind: "insert", values: { id: "9", status: null } },
        paid,
        { kind: "delete", rowIndex: 0 },
      ])
    ).resolves.toMatchObject({
      bound: [
        { detail: "deleted", name: "row", value: "id 1" },
        { detail: "id 2 · was new", name: "status", value: "paid" },
        { detail: "new row", name: "id", value: "9" },
        { detail: "new row", name: "status", value: null },
      ],
      compiled: {
        kind: "sql",
        params: ["1", "paid", "2", "9", null],
        statement: [
          'DELETE FROM "public"."orders" WHERE "id" = $1;',
          'UPDATE "public"."orders" SET "status" = $1 WHERE "id" = $2;',
          'INSERT INTO "public"."orders" ("id", "status") VALUES ($1, $2);',
        ].join("\n"),
      },
      effect: "write",
      label: "Save 3 changes to orders",
      limits: { maxAffectedRows: 3 },
      target: { environment: "production", name: "shop-prod" },
    });
  });

  it("shows a statement that repeats once", async () => {
    const { prepare } = setup();
    const { compiled } = await prepare([paid, { ...paid, rowIndex: 0 }]);
    expect(compiled).toMatchObject({
      statement:
        'UPDATE "public"."orders" SET "status" = $1 WHERE "id" = $2; -- 2 rows',
    });
  });

  it("runs exactly the reviewed writes", async () => {
    const { prepare, run, service } = setup();
    const { token } = await prepare([paid]);
    expect(service.owns(token)).toBeTruthy();
    await expect(service.execute(token)).resolves.toStrictEqual(outcome);
    expect(run).toHaveBeenCalledWith(
      {
        connectionId: "pg",
        database: "public",
        kind: "rows",
        writes: [
          expect.objectContaining({
            check: expect.objectContaining({ expected: ["new"] }),
            params: ["paid", "2"],
          }),
        ],
      },
      expect.any(AbortSignal)
    );
  });

  it("logs a save before and after it runs, and only once", async () => {
    const { entries, prepare, service } = setup();
    const { token } = await prepare([paid]);
    await service.execute(token);
    await expect(service.execute(token)).rejects.toMatchObject({
      code: "TOKEN_EXPIRED",
    });
    expect(entries.map((entry) => entry.phase)).toStrictEqual([
      "started",
      "finished",
    ]);
    expect(entries[0]).toMatchObject({
      actionId: "row-edit",
      actionLabel: "Save 1 change to orders",
      widgetId: null,
    });
  });

  it("refuses a confirmation that waited too long", async () => {
    const { advance, prepare, run, service } = setup();
    const { token } = await prepare([paid]);
    advance(121_000);
    await expect(service.execute(token)).rejects.toMatchObject({
      code: "TOKEN_EXPIRED",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses once changes are turned off, even with a confirmation", async () => {
    const { prepare, run, service, state } = setup();
    const { token } = await prepare([paid]);
    state.allowed = false;
    await expect(service.execute(token)).rejects.toMatchObject({
      code: "WRITES_NOT_ALLOWED",
    });
    await expect(prepare([paid])).rejects.toMatchObject({
      code: "WRITES_NOT_ALLOWED",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("forgets a confirmation that was cancelled", async () => {
    const { prepare, service } = setup();
    const { token } = await prepare([paid]);
    service.discardToken(token);
    expect(service.owns(token)).toBeFalsy();
  });

  it("refuses a column it only shows", async () => {
    await expect(
      setup().prepare([{ ...paid, values: { photo: "x" } }])
    ).rejects.toMatchObject({ code: "COLUMN_READ_ONLY" });
  });

  it("refuses a table without a key", async () => {
    const { open, service } = setup({ rows: [["click"]] });
    const { pageId } = await open({ table: "events" });
    await expect(
      service.prepare({
        changes: [{ kind: "insert", values: { kind: "x" } }],
        pageId,
      })
    ).rejects.toMatchObject({ code: "NOT_EDITABLE" });
  });

  it("refuses rows it no longer holds", async () => {
    const { open, service } = setup();
    const { pageId } = await open();
    await expect(
      service.prepare({ changes: [{ kind: "delete", rowIndex: 50 }], pageId })
    ).rejects.toMatchObject({ code: "KEY_UNREADABLE" });
    for (let count = 0; count < MAX_TABLE_PAGES; count += 1) {
      // oxlint-disable-next-line no-await-in-loop -- pages leave in the order they came
      await open();
    }
    await expect(
      service.prepare({ changes: [paid], pageId })
    ).rejects.toMatchObject({ code: "PAGE_EXPIRED" });
  });
});
