import type { RowWrite } from "@conch/core";

import { describe, expect, it, vi } from "vitest";

import { PostgresPool } from "./pool.ts";

const CHECK = "SELECT status FROM orders WHERE id = 7";
const UPDATE = "UPDATE orders SET status = 'paid' WHERE id = 7";

const update = (expected: unknown[]): RowWrite => ({
  check: { expected, params: [], sql: CHECK },
  params: [],
  sql: UPDATE,
});

const withoutSetup = (statements: string[]) =>
  statements.filter((sql) => [CHECK, UPDATE, "COMMIT"].includes(sql));

const fakePool = (rows: unknown[][], rowCount: number) => {
  const statements: string[] = [];
  const query = vi.fn((input: string | { text: string }): Promise<unknown> => {
    const text = typeof input === "string" ? input : input.text;
    statements.push(text);
    const result = {
      fields: [],
      rowCount,
      rows: text === CHECK ? rows : [],
    };
    return Promise.resolve(result);
  });
  const client = { query, release: vi.fn() };
  const pool = { connect: vi.fn().mockResolvedValue(client) };
  return { pool: new PostgresPool(pool as never), statements };
};

const options = () => ({
  schema: "public",
  signal: new AbortController().signal,
});

describe("postgresPool.executeRowWrites", () => {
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
