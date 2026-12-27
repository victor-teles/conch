import type { DatabaseConnection, TransactionPort } from "@conch/core";
import type { EditorTransactionMessage, RecentAsk } from "@conch/rpc";

import { createSqlTransaction, DbError } from "@conch/core";
import { describe, expect, it, vi } from "vitest";

import { createAuditedRunner } from "./audited-run.ts";
import {
  createSqlEditorService,
  IDLE_TRANSACTION_MS,
} from "./sql-editor-service.ts";

const resolved = <T>(value: T): Promise<T> => {
  const settled = value;
  return Promise.resolve(settled);
};

const connection = {
  environment: "production",
  id: "pg",
  name: "shop-prod",
} as DatabaseConnection;

const tabular = (rows: unknown[][] = []) => ({
  columns: rows.length > 0 ? [{ name: "n", typeName: "int" }] : [],
  executionTimeMs: 1,
  isTruncated: false,
  resultType: "tabular" as const,
  rowCount: rows.length,
  rows,
});

const codeOf = async (run: Promise<unknown>): Promise<string | null> => {
  try {
    await run;
    return null;
  } catch (error) {
    return DbError.fromUnknown(error).code;
  }
};

const fakePort = (overrides: Partial<TransactionPort> = {}) => ({
  commit: vi.fn(() => resolved(null)),
  interrupt: vi.fn(() => resolved(null)),
  keep: vi.fn(() => resolved(null)),
  mapError: (error: unknown) => DbError.fromUnknown(error),
  mark: vi.fn(() => resolved(null)),
  query: vi.fn(async (sql: string) => {
    await resolved(null);
    if (sql.includes("boom")) {
      throw new DbError("QUERY_FAILED", "No such table: boom");
    }
    if (sql.startsWith("CREATE")) {
      return { affectedRows: null, result: tabular() };
    }
    return sql.startsWith("SELECT")
      ? { affectedRows: null, result: tabular([[1]]) }
      : { affectedRows: 2, result: tabular() };
  }),
  release: vi.fn(),
  rollback: vi.fn(() => resolved(null)),
  undo: vi.fn(() => resolved(null)),
  ...overrides,
});

const setup = ({
  port = fakePort(),
  dialect = "postgresql" as string | null,
  transactional = true,
} = {}) => {
  let ids = 0;
  const state = { allowed: true };
  const entries: Record<string, unknown>[] = [];
  const messages: EditorTransactionMessage[] = [];
  const remembered: RecentAsk[] = [];
  const timers = new Map<number, () => void>();
  const execute = vi.fn((..._args: unknown[]) => resolved(tabular([[1]])));
  const schemaChanged = vi.fn();
  const nextId = () => {
    ids += 1;
    return `id-${ids}`;
  };
  const pool = {
    beginTransaction: vi.fn(() => resolved(createSqlTransaction(port))),
    dialect,
    execute,
    transactional,
  };
  const service = createSqlEditorService({
    clearTimer: (timer) => {
      timers.delete(Number(timer));
    },
    findConnection: (id) => resolved(id === "pg" ? connection : null),
    newId: nextId,
    newToken: nextId,
    now: () => new Date("2026-12-26T12:00:00.000Z"),
    openPool: () => resolved({ database: "public", pool: pool as never }),
    permissions: { isAllowed: () => resolved(state.allowed) },
    remember: (statement) => {
      remembered.push(statement);
      return Promise.resolve();
    },
    runAudited: createAuditedRunner({
      audit: {
        append: (entry) => {
          entries.push(entry as Record<string, unknown>);
          return Promise.resolve();
        },
      },
      executor: {
        run: async (call) => {
          try {
            const outcome = await (
              call as { run(): Promise<{ ok: true; summary: string }> }
            ).run();
            return { ...outcome, durationMs: 1 };
          } catch (error) {
            const { code, message } = DbError.fromUnknown(error);
            return { code, durationMs: 1, message, ok: false };
          }
        },
      },
      newId: nextId,
      now: () => new Date("2026-12-26T12:00:00.000Z"),
    }),
    schemaChanged,
    send: (message) => {
      messages.push(message);
    },
    setTimer: (run, ms) => {
      const id = timers.size + ms;
      timers.set(id, run);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
  });
  const run = (sql: string, overrides = {}) =>
    service.run({
      connectionId: "pg",
      remember: true,
      runId: "r1",
      sql,
      ...overrides,
    });
  return {
    entries,
    execute,
    messages,
    pool,
    port,
    remembered,
    run,
    schemaChanged,
    service,
    state,
    timers,
  };
};

const open = { connectionId: "pg" };

describe("reading in the editor", () => {
  it("runs a query read only, outside any transaction", async () => {
    const { execute, pool, run } = setup();
    await expect(run("SELECT 1;")).resolves.toMatchObject({
      kind: "rows",
      result: { rowCount: 1 },
    });
    expect(execute).toHaveBeenCalledWith(
      "SELECT 1",
      2000,
      "public",
      expect.any(AbortSignal),
      { readOnly: true }
    );
    expect(pool.beginTransaction).not.toHaveBeenCalled();
  });

  it("remembers what ran as SQL, on one line", async () => {
    const { remembered, run } = setup();
    await run("SELECT 1\n  AS n");
    expect(remembered).toMatchObject([
      { origin: "sql", prompt: "SELECT 1 AS n", sql: "SELECT 1\n  AS n" },
    ]);
    await run("SELECT 2", { remember: false });
    expect(remembered).toHaveLength(1);
  });

  it("refuses several statements, none, and a missing connection", async () => {
    const { run } = setup();
    await expect(run("SELECT 1; SELECT 2")).rejects.toThrow(
      "Run one statement at a time."
    );
    await expect(run("-- nothing")).rejects.toThrow(
      "There is no statement to run."
    );
    await expect(run("SELECT 1", { connectionId: "x" })).rejects.toThrow(
      "This connection no longer exists."
    );
  });

  it("refuses engines without SQL and writes where nothing can be undone", async () => {
    await expect(setup({ dialect: null }).run("SELECT 1")).rejects.toThrow(
      "Running SQL works with SQL databases for now."
    );
    await expect(
      setup({ transactional: false }).run("DELETE FROM t")
    ).rejects.toThrow("Conch only reads from this database");
  });
});

describe("changing data in the editor", () => {
  it("opens a transaction and keeps it for the next statements", async () => {
    const { execute, messages, pool, run, service } = setup();
    await expect(run("UPDATE t SET a = 1")).resolves.toMatchObject({
      affectedRows: 2,
      kind: "changed",
    });
    await run("DELETE FROM t");
    await run("SELECT 1");
    expect(pool.beginTransaction).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
    expect(service.getTransaction(open)).toMatchObject({
      changedRows: 4,
      statements: 2,
    });
    expect(messages.at(-1)?.transaction?.statements).toBe(2);
  });

  it("needs the connection's write permission", async () => {
    const { pool, run, state } = setup();
    state.allowed = false;
    await expect(run("UPDATE t SET a = 1")).rejects.toThrow(
      "Changes are off for shop-prod."
    );
    expect(pool.beginTransaction).not.toHaveBeenCalled();
  });

  it("leaves no transaction behind when the first statement fails", async () => {
    const { port, run, service } = setup();
    await expect(run("DELETE FROM boom")).rejects.toThrow("No such table");
    expect(port.rollback).toHaveBeenCalledOnce();
    expect(service.getTransaction(open)).toBeNull();
  });

  it("keeps the transaction when a later statement fails", async () => {
    const { run, service } = setup();
    await run("UPDATE t SET a = 1");
    await expect(run("DELETE FROM boom")).rejects.toThrow("No such table");
    expect(service.getTransaction(open)?.statements).toBe(1);
  });

  it("logs a transaction that a statement ended by itself", async () => {
    const keep = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("no savepoint"));
    const { entries, run, service } = setup({ port: fakePort({ keep }) });
    await run("UPDATE t SET a = 1");
    await expect(run("CALL archive()")).rejects.toThrow("may already be saved");
    expect(service.getTransaction(open)).toBeNull();
    expect(entries.at(-1)).toMatchObject({
      actionLabel: "Run 2 statements",
      outcome: { code: "TRANSACTION_ENDED", ok: false },
      phase: "finished",
    });
  });
});

describe("ending a transaction", () => {
  it("commits only through a confirmation, and logs it", async () => {
    const { entries, run, schemaChanged, service } = setup();
    await run("UPDATE t SET a = 1");
    await expect(run("COMMIT")).resolves.toStrictEqual({
      kind: "needs-commit",
    });
    const preview = await service.prepareCommit(open);
    expect(preview).toMatchObject({
      compiled: { statement: "UPDATE t SET a = 1;\n-- 2 rows" },
      effect: "write",
      label: "Commit 1 statement",
    });
    await expect(service.execute(preview.token)).resolves.toMatchObject({
      ok: true,
      summary: "Committed · 2 rows changed",
    });
    expect(entries.map((entry) => entry.phase)).toStrictEqual([
      "started",
      "finished",
    ]);
    expect(schemaChanged).toHaveBeenCalledWith("pg");
  });

  it("counts no rows for a commit that only changed the schema", async () => {
    const { run, service } = setup();
    await run("CREATE TABLE t (a int)");
    const { token } = await service.prepareCommit(open);
    await expect(service.execute(token)).resolves.toMatchObject({
      summary: "Committed",
    });
  });

  it("asks again when another statement ran after the review", async () => {
    const { port, run, service } = setup();
    await run("UPDATE t SET a = 1");
    const { token } = await service.prepareCommit(open);
    await run("DELETE FROM t");
    await expect(service.execute(token)).rejects.toThrow(
      "This confirmation expired."
    );
    expect(port.commit).not.toHaveBeenCalled();
  });

  it("refuses to commit once changes are turned off", async () => {
    const { run, service, state } = setup();
    await run("UPDATE t SET a = 1");
    const { token } = await service.prepareCommit(open);
    state.allowed = false;
    await expect(service.execute(token)).rejects.toThrow("Changes are off");
  });

  it("rolls back at once", async () => {
    const { messages, port, run } = setup();
    await run("BEGIN");
    await run("UPDATE t SET a = 1");
    await expect(run("ROLLBACK")).resolves.toStrictEqual({ kind: "ended" });
    expect(port.rollback).toHaveBeenCalledOnce();
    expect(messages.at(-1)).toStrictEqual({
      connectionId: "pg",
      reason: null,
      transaction: null,
    });
    await expect(run("ROLLBACK")).rejects.toThrow("No transaction is open.");
  });

  it("commits without a review when nothing changed", async () => {
    const { port, run } = setup();
    await run("BEGIN");
    await expect(run("BEGIN")).rejects.toThrow("already open");
    await run("SELECT 1");
    await expect(run("COMMIT")).resolves.toStrictEqual({ kind: "ended" });
    expect(port.commit).toHaveBeenCalledOnce();
  });

  it("rolls back a transaction nobody used for ten minutes", async () => {
    const { messages, port, run, timers } = setup();
    await run("UPDATE t SET a = 1");
    timers.get(IDLE_TRANSACTION_MS)?.();
    await vi.waitFor(() => expect(messages.at(-1)?.reason).toContain("10 min"));
    expect(port.rollback).toHaveBeenCalledOnce();
  });

  it("rolls back when the connection closes", async () => {
    const { messages, run, service } = setup();
    await run("UPDATE t SET a = 1");
    await service.connectionClosing("pg");
    expect(messages.at(-1)).toMatchObject({
      reason: expect.stringContaining("connection was closed"),
      transaction: null,
    });
  });
});

describe("statements that run alone", () => {
  it("runs one after its own confirmation", async () => {
    const { execute, run, service } = setup();
    await expect(run("VACUUM t")).resolves.toStrictEqual({
      kind: "needs-confirmation",
    });
    expect(execute).not.toHaveBeenCalled();
    const { token } = await service.prepareStatement({
      ...open,
      sql: "VACUUM t",
    });
    await expect(service.execute(token)).resolves.toMatchObject({ ok: true });
    expect(execute).toHaveBeenCalledWith(
      "VACUUM t",
      2000,
      "public",
      expect.any(AbortSignal)
    );
  });

  it("refuses one while a transaction is open, and any other statement", async () => {
    const { run, service } = setup();
    await expect(
      service.prepareStatement({ ...open, sql: "DELETE FROM t" })
    ).rejects.toThrow("runs on its own");
    await run("UPDATE t SET a = 1");
    await expect(
      service.prepareStatement({ ...open, sql: "VACUUM t" })
    ).rejects.toThrow("Commit or roll back first.");
  });
});

describe("one run at a time", () => {
  it("refuses a second statement and cancels the first", async () => {
    const { promise, reject } = Promise.withResolvers<never>();
    const { execute, run, service } = setup();
    execute.mockImplementationOnce((...args) => {
      const signal = args[3] as AbortSignal;
      signal.addEventListener("abort", () => reject(signal.reason));
      return promise;
    });
    const first = codeOf(run("SELECT 1"));
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    await expect(run("SELECT 2")).rejects.toThrow("still running");
    service.cancelRun("r1");
    await expect(first).resolves.toBe("QUERY_CANCELLED");
    await expect(run("SELECT 3")).resolves.toMatchObject({ kind: "rows" });
  });
});
