import type { ConnectionPool } from "mssql";

import { describe, expect, it, vi } from "vitest";

import { MssqlPool } from "./pool.ts";

const setup = (failures: Record<string, Error> = {}) => {
  const log: string[] = [];
  const request = {
    cancel: vi.fn(),
    query: vi.fn(async (sql: string) => {
      await Promise.resolve();
      log.push(sql.split("\n").at(-1) ?? "");
      const failed = Object.entries(failures).find(([part]) =>
        sql.includes(part)
      );
      if (failed) {
        throw failed[1];
      }
      return { recordset: undefined, rowsAffected: [1, 3] };
    }),
  };
  const step = (name: string) => () => {
    log.push(name);
    return Promise.resolve();
  };
  const session = {
    close: vi.fn().mockResolvedValue(null),
    query: request.query,
    transaction: () => ({
      begin: step("BEGIN"),
      commit: step("COMMIT"),
      request: () => request,
      rollback: step("ROLLBACK"),
    }),
  } as unknown as ConnectionPool;
  const pool = new MssqlPool({} as ConnectionPool, "master", () => {
    const opened = session;
    return Promise.resolve(opened);
  });
  return { log, pool, session };
};

const options = { maxRows: 10, signal: new AbortController().signal };

describe("mssqlPool.beginTransaction", () => {
  it("runs in a session of its own and closes it", async () => {
    const { log, pool, session } = setup();
    const transaction = await pool.beginTransaction("shop");
    await expect(
      transaction.run("UPDATE a SET b = 1", options)
    ).resolves.toMatchObject({ affectedRows: 3 });
    await transaction.commit();
    expect(log.filter((line) => !line.startsWith("IF"))).toStrictEqual([
      "USE [shop]",
      "BEGIN",
      "SAVE TRANSACTION conch_statement",
      "UPDATE a SET b = 1",
      "COMMIT",
    ]);
    expect(session.close).toHaveBeenCalledWith();
  });

  it("goes back to the savepoint when a statement fails", async () => {
    const { log, pool } = setup({ oops: new Error("no such table") });
    const transaction = await pool.beginTransaction(null);
    await expect(transaction.run("SELECT oops", options)).rejects.toMatchObject(
      { message: "no such table" }
    );
    expect(log.at(-1)).toBe("ROLLBACK TRANSACTION conch_statement;");
    expect(transaction.isOpen).toBeTruthy();
  });

  it("says when a procedure committed on its own", async () => {
    const { pool } = setup({
      EXEC: Object.assign(new Error("mismatching count"), { number: 266 }),
      XACT_STATE: new Error("gone"),
    });
    const transaction = await pool.beginTransaction(null);
    await expect(
      transaction.run("EXEC close_month", options)
    ).rejects.toMatchObject({ code: "TRANSACTION_ENDED" });
  });

  it("needs a way to open a session", async () => {
    const pool = new MssqlPool({} as ConnectionPool, "master");
    expect(pool.transactional).toBeFalsy();
    await expect(pool.beginTransaction(null)).rejects.toMatchObject({
      code: "UNSUPPORTED",
    });
  });
});
