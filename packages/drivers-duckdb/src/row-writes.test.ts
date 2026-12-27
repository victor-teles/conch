import type { RowWrite } from "@conch/core";

import { describe, expect, it } from "vitest";

import { DuckdbPool } from "./pool.ts";

const duckdb = await import("@duckdb/node-api").catch(() => null);

const update = (status: string | null, expected: string): RowWrite => ({
  check: {
    expected: [expected],
    params: ["2"],
    sql: "SELECT status FROM orders WHERE id = CAST(? AS BIGINT)",
  },
  params: [status, "2"],
  sql: "UPDATE orders SET status = CAST(? AS VARCHAR) WHERE id = CAST(? AS BIGINT)",
});

const insert = (id: number | string): RowWrite => ({
  check: null,
  params: [id],
  sql: "INSERT INTO orders (id) VALUES (CAST(? AS BIGINT))",
});

const options = () => ({
  schema: null,
  signal: new AbortController().signal,
});

describe.skipIf(!duckdb)("duckdbPool.executeRowWrites", () => {
  const open = async () => {
    const api = duckdb as NonNullable<typeof duckdb>;
    const instance = await api.DuckDBInstance.create(":memory:");
    const conn = await instance.connect();
    await conn.run("create table orders (id bigint primary key, status text)");
    await conn.run("insert into orders values (1, 'new'), (2, 'new')");
    const rows = async () => {
      const reader = await conn.runAndReadAll("from orders order by id");
      return reader.getRowsJson();
    };
    return { pool: new DuckdbPool(instance), rows };
  };

  it("commits every row together, with NULL and 64-bit values", async () => {
    const { pool, rows } = await open();
    await expect(
      pool.executeRowWrites(
        [update(null, "new"), insert(9_007_199_254_740_991)],
        options()
      )
    ).resolves.toStrictEqual({ affectedRows: 2 });
    await expect(rows()).resolves.toStrictEqual([
      ["1", "new"],
      ["2", null],
      ["9007199254740991", null],
    ]);
  });

  it("undoes the rows before one that changed", async () => {
    const { pool, rows } = await open();
    await expect(
      pool.executeRowWrites([insert("3"), update("paid", "shipped")], options())
    ).rejects.toMatchObject({ code: "ROW_CHANGED" });
    await expect(rows()).resolves.toStrictEqual([
      ["1", "new"],
      ["2", "new"],
    ]);
  });
});
