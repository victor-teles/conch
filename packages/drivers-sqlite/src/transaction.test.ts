import type { Database } from "bun:sqlite";

import { describe, expect, it, vi } from "vitest";

import { SqlitePool } from "./pool.ts";

const setup = (failOn?: string) => {
  const log: string[] = [];
  const act = (sql: string) => {
    log.push(sql);
    if (sql === failOn) {
      throw new Error("boom");
    }
  };
  const main = { close: vi.fn(), query: vi.fn(), run: vi.fn() };
  const session = {
    close: vi.fn(),
    query: (sql: string) => ({
      columnNames: [],
      run: () => {
        act(sql);
        return { changes: 3 };
      },
    }),
    run: act,
  };
  const pool = new SqlitePool(
    main as unknown as Database,
    "sqlite",
    () => session as unknown as Database
  );
  return { log, main, pool, session };
};

const options = { maxRows: 10, signal: new AbortController().signal };

describe("sqlitePool.beginTransaction", () => {
  it("uses a second connection, so reads don't see unsaved rows", async () => {
    const { log, main, pool, session } = setup();
    const transaction = await pool.beginTransaction("main");
    await expect(
      transaction.run("UPDATE a SET b = 1", options)
    ).resolves.toMatchObject({ affectedRows: 3, result: { rowCount: 0 } });
    await transaction.commit();
    expect(log).toStrictEqual([
      "PRAGMA busy_timeout = 2000",
      "BEGIN IMMEDIATE",
      "SAVEPOINT conch_statement",
      "UPDATE a SET b = 1",
      "RELEASE conch_statement",
      "COMMIT",
    ]);
    expect(main.run).not.toHaveBeenCalled();
    expect(session.close).toHaveBeenCalledWith();
  });

  it("goes back to the savepoint when a statement fails", async () => {
    const { log, pool } = setup("DELETE FROM a");
    const transaction = await pool.beginTransaction("main");
    await expect(
      transaction.run("DELETE FROM a", options)
    ).rejects.toMatchObject({ message: "boom" });
    expect(log.slice(-2)).toStrictEqual([
      "ROLLBACK TO conch_statement",
      "RELEASE conch_statement",
    ]);
    expect(transaction.isOpen).toBeTruthy();
  });

  it("closes the second connection when the file is locked", async () => {
    const { pool, session } = setup("BEGIN IMMEDIATE");
    await expect(pool.beginTransaction("main")).rejects.toThrow("boom");
    expect(session.close).toHaveBeenCalledWith();
  });

  it("refuses a database in memory", async () => {
    const { main } = setup();
    const pool = new SqlitePool(main as unknown as Database, "sqlite");
    expect(pool.transactional).toBeFalsy();
    await expect(pool.beginTransaction("main")).rejects.toMatchObject({
      code: "UNSUPPORTED",
    });
  });

  it("rolls back what is open when the pool closes", async () => {
    const { log, main, pool } = setup();
    await pool.beginTransaction("main");
    await pool.close();
    expect(log.at(-1)).toBe("ROLLBACK");
    expect(main.close).toHaveBeenCalledWith();
  });
});
