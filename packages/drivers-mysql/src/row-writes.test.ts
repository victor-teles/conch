import type { RowWrite } from "@conch/core";
import type { Pool as MysqlPoolType } from "mysql2/promise";

import { describe, expect, it, vi } from "vitest";

import { MysqlPool } from "./pool.ts";

const CHECK = "SELECT status FROM orders WHERE id = 7";
const UPDATE = "UPDATE orders SET status = 'paid' WHERE id = 7";

const update = (expected: unknown[]): RowWrite => ({
  check: { expected, params: [], sql: CHECK },
  params: [],
  sql: UPDATE,
});

const withoutSetup = (statements: string[]) =>
  statements.filter((sql) => [CHECK, UPDATE, "COMMIT"].includes(sql));

const fakePool = (rows: unknown[][], affectedRows: number) => {
  const statements: string[] = [];
  const run = vi.fn((input: string | { sql: string }) => {
    const sql = typeof input === "string" ? input : input.sql;
    statements.push(sql);
    return Promise.resolve([sql === CHECK ? rows : { affectedRows }, []]);
  });
  const conn = {
    destroy: vi.fn(),
    execute: run,
    query: run,
    release: vi.fn(),
  };
  const pool = {
    getConnection: vi.fn().mockResolvedValue(conn),
  } as unknown as MysqlPoolType;
  return { pool: new MysqlPool(pool, "app"), statements };
};

const options = () => ({
  schema: "shop",
  signal: new AbortController().signal,
});

describe("mysqlPool.executeRowWrites", () => {
  it("checks the row, writes it and commits", async () => {
    const { pool, statements } = fakePool([["new"]], 1);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).resolves.toStrictEqual({ affectedRows: 1 });
    expect(withoutSetup(statements)).toStrictEqual([CHECK, UPDATE, "COMMIT"]);
  });

  it("rolls back when the row changed since it was loaded", async () => {
    const { pool, statements } = fakePool([["shipped"]], 1);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).rejects.toMatchObject({ code: "ROW_CHANGED" });
    expect(statements).not.toContain(UPDATE);
    expect(statements).toContain("ROLLBACK");
  });

  it("rolls back when the write reaches another number of rows", async () => {
    const { pool, statements } = fakePool([["new"]], 2);
    await expect(
      pool.executeRowWrites([update(["new"])], options())
    ).rejects.toMatchObject({ code: "ROW_NOT_WRITTEN" });
    expect(statements).toContain("ROLLBACK");
    expect(statements).not.toContain("COMMIT");
  });
});
