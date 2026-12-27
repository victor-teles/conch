import { describe, expect, it, vi } from "vitest";

import { PostgresPool } from "./pool.ts";

const setup = (failOn?: string) => {
  const statements: string[] = [];
  const query = vi.fn((input: string | { text: string }) => {
    const text = typeof input === "string" ? input : input.text;
    statements.push(text);
    if (text === failOn) {
      return Promise.reject(
        Object.assign(new Error("boom"), { code: "23505" })
      );
    }
    const result = {
      command: text.split(" ")[0],
      fields: [],
      rowCount: 3,
      rows: text.includes("pg_backend_pid") ? [{ pid: 42 }] : [],
    };
    return Promise.resolve(result);
  });
  const client = { query, release: vi.fn() };
  const outside = vi.fn().mockResolvedValue({ rows: [] });
  const pool = new PostgresPool({
    connect: vi.fn().mockResolvedValue(client),
    end: vi.fn(),
    query: outside,
  } as never);
  return { client, outside, pool, statements };
};

const options = (signal = new AbortController().signal) => ({
  maxRows: 10,
  signal,
});

// The statement never answers; BEGIN and the savepoints still do.
const stall = (
  query: ReturnType<typeof setup>["client"]["query"],
  promise: Promise<never>
) => {
  const answer = query.getMockImplementation();
  query.mockImplementation((input) =>
    typeof input === "object" ? promise : (answer?.(input) ?? promise)
  );
};

describe("postgresPool.beginTransaction", () => {
  it("keeps every statement on one connection until the commit", async () => {
    const { client, pool, statements } = setup();
    const transaction = await pool.beginTransaction("public");
    await expect(
      transaction.run("UPDATE a SET b = 1", options())
    ).resolves.toMatchObject({ affectedRows: 3 });
    await transaction.commit();
    expect(statements).toStrictEqual([
      "BEGIN",
      'SET LOCAL search_path TO "public"',
      "SELECT pg_backend_pid() AS pid",
      "SAVEPOINT conch_statement",
      "UPDATE a SET b = 1",
      "RELEASE SAVEPOINT conch_statement",
      "COMMIT",
    ]);
    expect(client.release).toHaveBeenCalledWith(true);
  });

  it("goes back to the savepoint when a statement fails", async () => {
    const { pool, statements } = setup("INSERT INTO a VALUES (1)");
    const transaction = await pool.beginTransaction(null);
    await expect(
      transaction.run("INSERT INTO a VALUES (1)", options())
    ).rejects.toMatchObject({ code: "23505" });
    expect(statements.at(-1)).toBe("ROLLBACK TO SAVEPOINT conch_statement");
    expect(transaction.isOpen).toBeTruthy();
  });

  it("cancels a statement from another connection", async () => {
    const { client, outside, pool } = setup();
    const transaction = await pool.beginTransaction(null);
    const controller = new AbortController();
    const { promise, reject } = Promise.withResolvers<never>();
    outside.mockImplementation(() => {
      reject(new Error("canceling statement due to user request"));
      const answer = { rows: [] };
      return Promise.resolve(answer);
    });
    stall(client.query, promise);
    const run = transaction.run(
      "SELECT pg_sleep(60)",
      options(controller.signal)
    );
    setTimeout(() => controller.abort(), 5);
    await expect(run).rejects.toMatchObject({ code: "QUERY_CANCELLED" });
    expect(outside).toHaveBeenCalledWith("SELECT pg_cancel_backend($1)", [42]);
  });

  it("closes the connection when the transaction can't start", async () => {
    const { client, pool } = setup("BEGIN");
    await expect(pool.beginTransaction(null)).rejects.toMatchObject({
      code: "23505",
    });
    expect(client.release).toHaveBeenCalledWith(true);
  });

  it("rolls back what is open when the pool closes", async () => {
    const { pool, statements } = setup();
    await pool.beginTransaction(null);
    await pool.close();
    expect(statements.at(-1)).toBe("ROLLBACK");
  });
});
