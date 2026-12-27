import { describe, expect, it } from "vitest";

import type { TransactionPort } from "./sql-transaction";

import { DbError } from "./error";
import { createSqlTransaction, OpenTransactions } from "./sql-transaction";

type Step = "commit" | "interrupt" | "keep" | "mark" | "query" | "undo";

const setup = (
  failing: readonly Step[] = [],
  overrides: Partial<TransactionPort> = {}
) => {
  const log: string[] = [];
  const fails = new Set<Step>(failing);
  const step = (name: Step) => async () => {
    await Promise.resolve();
    log.push(name);
    if (fails.has(name)) {
      throw new DbError("BOOM", `${name} failed.`);
    }
  };
  const outcome = {
    affectedRows: 2,
    result: {
      columns: [],
      executionTimeMs: 0,
      isTruncated: false,
      resultType: "tabular" as const,
      rowCount: 0,
      rows: [],
    },
  };
  const port: TransactionPort = {
    commit: step("commit"),
    interrupt: step("interrupt"),
    keep: step("keep"),
    mapError: (error) => DbError.fromUnknown(error),
    mark: step("mark"),
    query: async () => {
      await step("query")();
      return outcome;
    },
    release: () => log.push("release"),
    rollback: async () => {
      await Promise.resolve();
      log.push("rollback");
    },
    undo: step("undo"),
    ...overrides,
  };
  return { log, outcome, port, transaction: createSqlTransaction(port) };
};

const options = (signal = new AbortController().signal) => ({
  maxRows: 10,
  signal,
});

describe("sql transaction", () => {
  it("runs each statement between a mark and its release", async () => {
    const { log, outcome, transaction } = setup();
    await expect(transaction.run("select 1", options())).resolves.toBe(outcome);
    await transaction.commit();
    expect(log).toStrictEqual(["mark", "query", "keep", "commit", "release"]);
    expect(transaction.isOpen).toBeFalsy();
  });

  it("undoes only the statement that failed", async () => {
    const { log, transaction } = setup(["query"]);
    await expect(transaction.run("oops", options())).rejects.toMatchObject({
      code: "BOOM",
    });
    expect(log).toStrictEqual(["mark", "query", "undo"]);
    expect(transaction.isOpen).toBeTruthy();
  });

  it("says when the database dropped the whole transaction", async () => {
    const { log, transaction } = setup(["query", "undo"]);
    await expect(transaction.run("oops", options())).rejects.toMatchObject({
      code: "TRANSACTION_LOST",
      message: "query failed. The database rolled back the whole transaction.",
    });
    expect(log.slice(-2)).toStrictEqual(["rollback", "release"]);
    expect(transaction.isOpen).toBeFalsy();
  });

  it.each<[string, Step[], Partial<TransactionPort>]>([
    ["and succeeded", ["keep"], {}],
    ["and then failed", ["query", "undo"], { committedBy: () => true }],
  ])(
    "says when a statement ended the transaction %s",
    async (_label, failing, overrides) => {
      const { transaction } = setup(failing, overrides);
      await expect(
        transaction.run("call p()", options())
      ).rejects.toMatchObject({ code: "TRANSACTION_ENDED" });
      expect(transaction.isOpen).toBeFalsy();
    }
  );

  it("closes when the connection is gone before a statement", async () => {
    const { transaction } = setup(["mark"]);
    await expect(transaction.run("select 1", options())).rejects.toMatchObject({
      code: "TRANSACTION_LOST",
    });
    expect(transaction.isOpen).toBeFalsy();
  });

  it("interrupts a cancelled statement and keeps the rest", async () => {
    const controller = new AbortController();
    const { promise, reject } = Promise.withResolvers<never>();
    const { log, transaction } = setup([], {
      interrupt: async () => {
        await Promise.resolve();
        reject(new Error("canceling statement"));
      },
      query: () => promise,
    });
    const run = transaction.run(
      "select pg_sleep(60)",
      options(controller.signal)
    );
    setTimeout(() => controller.abort(), 5);
    await expect(run).rejects.toMatchObject({ code: "QUERY_CANCELLED" });
    expect(log).toStrictEqual(["mark", "undo"]);
    expect(transaction.isOpen).toBeTruthy();
  });

  it("never starts a statement that is already cancelled", async () => {
    const { log, transaction } = setup();
    await expect(
      transaction.run("select 1", options(AbortSignal.abort()))
    ).rejects.toMatchObject({ code: "QUERY_CANCELLED" });
    expect(log).toStrictEqual([]);
  });

  it("runs one statement at a time", async () => {
    const { transaction } = setup();
    const first = transaction.run("select 1", options());
    await expect(transaction.run("select 2", options())).rejects.toMatchObject({
      code: "TRANSACTION_BUSY",
    });
    await expect(first).resolves.toBeDefined();
  });

  it("rolls back when the commit fails", async () => {
    const { log, transaction } = setup(["commit"]);
    await expect(transaction.commit()).rejects.toMatchObject({
      message: "commit failed. Nothing was saved.",
    });
    expect(log).toStrictEqual(["commit", "rollback", "release"]);
  });

  it("refuses to run once it is closed", async () => {
    const { log, transaction } = setup();
    await transaction.rollback();
    await transaction.rollback();
    expect(log).toStrictEqual(["rollback", "release"]);
    await expect(transaction.run("select 1", options())).rejects.toMatchObject({
      code: "TRANSACTION_CLOSED",
    });
  });
});

describe("open transactions", () => {
  it("rolls back only what is still open", async () => {
    const open = new OpenTransactions();
    const done = setup();
    const left = setup();
    await open.start(done.port).commit();
    const transaction = open.start(left.port);
    await open.rollbackAll();
    expect(done.log).toStrictEqual(["commit", "release"]);
    expect(left.log).toStrictEqual(["rollback", "release"]);
    expect(transaction.isOpen).toBeFalsy();
  });
});
