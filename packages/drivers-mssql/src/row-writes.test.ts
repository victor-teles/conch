import type { RowWrite } from "@conch/core";
import type { ConnectionPool } from "mssql";

import { describe, expect, it, vi } from "vitest";

import { MssqlPool } from "./pool.ts";

const CHECK = "SELECT status FROM orders WHERE id = 7";
const UPDATE = "UPDATE orders SET status = 'paid' WHERE id = 7";

const update = (expected: unknown[]): RowWrite => ({
  check: { expected, params: [], sql: CHECK },
  params: [],
  sql: UPDATE,
});

const withoutSetup = (statements: string[]) =>
  statements.filter((sql) => [CHECK, UPDATE, "COMMIT"].includes(sql));

const fakePool = (rows: unknown[][], rowsAffected: number[]) => {
  const statements: string[] = [];
  const log = (statement: string) => () => {
    statements.push(statement);
    return Promise.resolve();
  };
  const request = {
    cancel: vi.fn(),
    input: vi.fn(),
    query: vi.fn((sql: string) => {
      statements.push(sql);
      const result =
        sql === CHECK
          ? {
              columns: [[{ name: "status", type: "nvarchar" }]],
              recordset: rows,
              rowsAffected: [1],
            }
          : { rowsAffected };
      return Promise.resolve(result);
    }),
  };
  const transaction = {
    begin: log("BEGIN"),
    commit: log("COMMIT"),
    request: () => request,
    rollback: log("ROLLBACK"),
  };
  const pool = {
    request: () => request,
    transaction: () => transaction,
  } as unknown as ConnectionPool;
  return { pool: new MssqlPool(pool, "master"), statements };
};

const options = () => ({
  schema: "shop",
  signal: new AbortController().signal,
});

describe("mssqlPool.executeRowWrites", () => {
  it("checks the row, writes it and commits", async () => {
    const { pool, statements } = fakePool([["new"]], [1]);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).resolves.toStrictEqual({ affectedRows: 1 });
    expect(withoutSetup(statements)).toStrictEqual([CHECK, UPDATE, "COMMIT"]);
  });

  it("rolls back when the row changed since it was loaded", async () => {
    const { pool, statements } = fakePool([["shipped"]], [1]);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).rejects.toMatchObject({ code: "ROW_CHANGED" });
    expect(statements).not.toContain(UPDATE);
    expect(statements).toContain("ROLLBACK");
  });

  it("rolls back when the write reaches another number of rows", async () => {
    const { pool, statements } = fakePool([["new"]], [2]);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).rejects.toMatchObject({ code: "ROW_NOT_WRITTEN" });
    expect(statements).toContain("ROLLBACK");
    expect(statements).not.toContain("COMMIT");
  });

  it("ignores the row counts a trigger reports before the statement's own", async () => {
    const { pool, statements } = fakePool([["new"]], [4, 1]);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).resolves.toStrictEqual({ affectedRows: 1 });
    expect(statements).toContain("COMMIT");
  });
});
