import { describe, expect, it, vi } from "vitest";

import type { RowWrite } from "./traits.ts";

import {
  applyRowWrites,
  assertOneRowWritten,
  assertRowUnchanged,
} from "./row-writes.ts";

const write = (sql: string, check: RowWrite["check"] = null): RowWrite => ({
  check,
  params: [sql],
  sql,
});

const session = (rows: unknown[][], affected = 1) => {
  const log: string[] = [];
  return {
    log,
    session: {
      read: vi.fn((sql: string) => {
        log.push(sql);
        return Promise.resolve(rows);
      }),
      write: vi.fn((sql: string) => {
        log.push(sql);
        return Promise.resolve(affected);
      }),
    },
  };
};

describe("assertRowUnchanged", () => {
  it("accepts the row as it was loaded", () => {
    expect(() =>
      assertRowUnchanged([["new", null, [1]]], ["new", null, [1]])
    ).not.toThrow();
  });

  it.each([
    ["ROW_GONE", []],
    ["ROW_NOT_UNIQUE", [["new"], ["new"]]],
    ["ROW_CHANGED", [["paid"]]],
  ])("refuses with %s", (code, rows) => {
    expect(() => assertRowUnchanged(rows, ["new"])).toThrow(
      expect.objectContaining({ code })
    );
  });

  it("tells a null from the text null", () => {
    expect(() => assertRowUnchanged([[null]], ["null"])).toThrow(
      expect.objectContaining({ code: "ROW_CHANGED" })
    );
  });
});

describe("assertOneRowWritten", () => {
  it.each([0, 2])("refuses %i changed rows", (count) => {
    expect(() => assertOneRowWritten(count)).toThrow(
      expect.objectContaining({ code: "ROW_NOT_WRITTEN" })
    );
  });
});

describe("applyRowWrites", () => {
  it("checks each row just before writing it", async () => {
    const { log, session: db } = session([["new"]]);
    const check = { expected: ["new"], params: [1], sql: "check" };
    await expect(
      applyRowWrites(
        [write("update", check), write("insert")],
        db,
        new AbortController().signal
      )
    ).resolves.toStrictEqual({ affectedRows: 2 });
    expect(log).toStrictEqual(["check", "update", "insert"]);
    expect(db.read).toHaveBeenCalledWith("check", [1]);
  });

  it("stops before the write when the row changed", async () => {
    const { log, session: db } = session([["paid"]]);
    const check = { expected: ["new"], params: [], sql: "check" };
    await expect(
      applyRowWrites([write("update", check)], db, new AbortController().signal)
    ).rejects.toMatchObject({ code: "ROW_CHANGED" });
    expect(log).toStrictEqual(["check"]);
  });

  it("stops when cancelled", async () => {
    const { log, session: db } = session([]);
    await expect(
      applyRowWrites([write("insert")], db, AbortSignal.abort())
    ).rejects.toMatchObject({ code: "QUERY_CANCELLED" });
    expect(log).toStrictEqual([]);
  });
});
