import type { Pool as MysqlPoolType } from "mysql2/promise";

import { describe, expect, it, vi } from "vitest";

import { MysqlPool } from "./pool.ts";

const setup = (answers: Record<string, unknown> = {}) => {
  const statements: string[] = [];
  const query = vi.fn(async (input: string | { sql: string }) => {
    await Promise.resolve();
    const sql = typeof input === "string" ? input : input.sql;
    statements.push(sql);
    const answer = answers[sql] ?? [[], []];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });
  const conn = { destroy: vi.fn(), query, threadId: 7 };
  const pool = {
    end: vi.fn(),
    getConnection: vi.fn().mockResolvedValue(conn),
    query: vi.fn().mockResolvedValue([[], []]),
  } as unknown as MysqlPoolType;
  return { conn, pool: new MysqlPool(pool, "app"), statements };
};

const failure = (code: string) => Object.assign(new Error("boom"), { code });

const options = { maxRows: 10, signal: new AbortController().signal };
const UNDO = "ROLLBACK TO SAVEPOINT conch_statement";

describe("mysqlPool.beginTransaction", () => {
  it("runs in the schema and counts changed rows", async () => {
    const { conn, pool, statements } = setup({
      "UPDATE a SET b = 1": [{ affectedRows: 3 }, undefined],
    });
    const transaction = await pool.beginTransaction("shop");
    await expect(
      transaction.run("UPDATE a SET b = 1", options)
    ).resolves.toMatchObject({ affectedRows: 3, result: { columns: [] } });
    await transaction.commit();
    expect(statements).toStrictEqual([
      "USE `shop`",
      "START TRANSACTION",
      "SAVEPOINT conch_statement",
      "UPDATE a SET b = 1",
      "RELEASE SAVEPOINT conch_statement",
      "COMMIT",
    ]);
    expect(conn.destroy).toHaveBeenCalledWith();
  });

  it("shows the first result of a stored procedure", async () => {
    const { pool } = setup({
      "CALL p()": [
        [[[1], [2]], { affectedRows: 0 }],
        [[{ columnType: 3, name: "id" }], undefined],
      ],
    });
    const transaction = await pool.beginTransaction(null);
    await expect(transaction.run("CALL p()", options)).resolves.toMatchObject({
      affectedRows: null,
      result: { columns: [{ name: "id" }], rows: [[1], [2]] },
    });
  });

  it.each([
    ["ER_LOCK_DEADLOCK", "TRANSACTION_LOST"],
    ["ER_TABLE_EXISTS_ERROR", "TRANSACTION_ENDED"],
  ])("tells what %s did to the transaction", async (code, expected) => {
    const { pool } = setup({
      "CALL p()": failure(code),
      [UNDO]: failure("ER_SP_DOES_NOT_EXIST"),
    });
    const transaction = await pool.beginTransaction(null);
    await expect(transaction.run("CALL p()", options)).rejects.toMatchObject({
      code: expected,
    });
  });
});
