import type { RowWrite } from "@conch/core";
import type { Database } from "bun:sqlite";

import { describe, expect, it, vi } from "vitest";

import { SqlitePool } from "./pool.ts";

const CHECK = "SELECT status FROM orders WHERE id = 7";
const UPDATE = "UPDATE orders SET status = 'paid' WHERE id = 7";

const update = (expected: unknown[]): RowWrite => ({
  check: { expected, params: [], sql: CHECK },
  params: [],
  sql: UPDATE,
});

const withoutSetup = (statements: string[]) =>
  statements.filter((sql) => [CHECK, UPDATE, "COMMIT"].includes(sql));

const fakePool = (rows: unknown[][], changes: number) => {
  const statements: string[] = [];
  const db = {
    query: vi.fn((sql: string) => {
      statements.push(sql);
      return {
        columnNames: ["status"],
        columnTypes: ["TEXT"],
        run: () => ({ changes, lastInsertRowid: 0 }),
        safeIntegers: vi.fn(),
        values: () => rows,
      };
    }),
    run: vi.fn((sql: string) => {
      statements.push(sql);
    }),
  };
  return {
    pool: new SqlitePool(db as unknown as Database, "sqlite"),
    statements,
  };
};

const options = () => ({ schema: null, signal: new AbortController().signal });

describe("sqlitePool.executeRowWrites", () => {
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
