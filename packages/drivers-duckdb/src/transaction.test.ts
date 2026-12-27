import { DuckDBInstance } from "@duckdb/node-api";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DuckdbPool } from "./pool.ts";

const options = { maxRows: 2, signal: new AbortController().signal };

describe("duckdbPool.beginTransaction", () => {
  let pool: DuckdbPool;

  const saved = async () => {
    const result = await pool.execute(
      "select count(*) from t",
      1,
      null,
      options.signal
    );
    return result.resultType === "tabular" ? Number(result.rows[0]?.[0]) : null;
  };

  beforeEach(async () => {
    pool = new DuckdbPool(await DuckDBInstance.create(":memory:"));
    await pool.execute(
      "create table t (id int primary key)",
      1,
      null,
      options.signal
    );
  });
  afterEach(() => pool.close());

  it("shows changes inside the transaction and saves them on commit", async () => {
    const transaction = await pool.beginTransaction("main");
    await expect(
      transaction.run("insert into t values (1), (2), (3)", options)
    ).resolves.toMatchObject({ affectedRows: 3, result: { columns: [] } });
    await expect(
      transaction.run("select id from t order by id", options)
    ).resolves.toMatchObject({
      affectedRows: null,
      result: { isTruncated: true, rows: [[1], [2]] },
    });
    await expect(saved()).resolves.toBe(0);
    await transaction.commit();
    await expect(saved()).resolves.toBe(3);
  });

  it("keeps the transaction after a statement that never ran", async () => {
    const transaction = await pool.beginTransaction(null);
    await transaction.run("insert into t values (1)", options);
    await expect(transaction.run("selec 1", options)).rejects.toThrow(
      /syntax/i
    );
    await transaction.commit();
    await expect(saved()).resolves.toBe(1);
  });

  it("loses the transaction when a statement fails while it runs", async () => {
    const transaction = await pool.beginTransaction(null);
    await transaction.run("insert into t values (1)", options);
    await expect(
      transaction.run("insert into t values (1)", options)
    ).rejects.toMatchObject({ code: "TRANSACTION_LOST" });
    expect(transaction.isOpen).toBeFalsy();
    await expect(saved()).resolves.toBe(0);
  });
});
