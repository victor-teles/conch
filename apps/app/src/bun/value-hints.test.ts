import type { ColumnRef } from "@conch/agent";
import type { TabularResult } from "@conch/core";

import { assertReadOnly } from "@conch/agent";
import { describe, expect, it, vi } from "vitest";

import type { ValueHintTarget } from "./value-hints.ts";

import {
  categoryValues,
  createValueHintCache,
  MAX_CATEGORY_VALUES,
  VALUE_HINT_TTL_MS,
  valueSampleSql,
} from "./value-hints.ts";

const STATUS: ColumnRef = {
  column: "status",
  schema: "public",
  table: "orders",
};
const PLAN: ColumnRef = { column: "plan", schema: "public", table: "accounts" };

const resultOf = (values: unknown[]): TabularResult => ({
  columns: [{ name: "status", typeName: "TEXT" }],
  executionTimeMs: 0,
  isTruncated: false,
  resultType: "tabular",
  rowCount: values.length,
  rows: values.map((value) => [value]),
});

const targetWith = (
  run: ValueHintTarget["run"],
  connectionId = "c1"
): ValueHintTarget => ({
  connectionId,
  database: "app",
  dialect: "postgresql",
  run,
});

const signal = () => new AbortController().signal;

describe("valueSampleSql", () => {
  it("samples a bounded, quoted, read-only distinct list", () => {
    const sql = valueSampleSql("postgresql", {
      column: 'we"ird',
      schema: "public",
      table: "orders",
    });
    expect(sql).toBe(
      'SELECT DISTINCT "we""ird" FROM (SELECT "we""ird" FROM "public"."orders" WHERE "we""ird" IS NOT NULL LIMIT 5000) AS s LIMIT 21'
    );
    expect(assertReadOnly(sql, "postgresql").ok).toBeTruthy();
  });

  it("uses each dialect's quoting and row limit", () => {
    expect(valueSampleSql("mysql", STATUS)).toContain(
      "FROM `public`.`orders` WHERE `status` IS NOT NULL LIMIT 5000"
    );
    expect(valueSampleSql("tsql", STATUS)).toBe(
      "SELECT DISTINCT TOP (21) [status] FROM (SELECT TOP (5000) [status] FROM [public].[orders] WHERE [status] IS NOT NULL) AS s"
    );
    expect(
      assertReadOnly(valueSampleSql("tsql", STATUS), "tsql").ok
    ).toBeTruthy();
  });
});

describe("categoryValues", () => {
  it("returns the sorted distinct values", () => {
    expect(categoryValues(resultOf(["paid", "void", "10", "2"]))).toStrictEqual(
      ["2", "10", "paid", "void"]
    );
  });

  it("treats more than 20 values as not a category", () => {
    const many = Array.from({ length: MAX_CATEGORY_VALUES + 1 }, (_, i) =>
      String(i)
    );
    expect(categoryValues(resultOf(many))).toStrictEqual([]);
    expect(categoryValues(resultOf(many.slice(1)))).toHaveLength(20);
  });

  it("treats a long value or a non-scalar as not a category", () => {
    expect(categoryValues(resultOf(["paid", "x".repeat(41)]))).toStrictEqual(
      []
    );
    expect(categoryValues(resultOf([{ a: 1 }]))).toStrictEqual([]);
  });

  it("renders numbers and booleans as text", () => {
    expect(categoryValues(resultOf([3, 1, true]))).toStrictEqual([
      "1",
      "3",
      "true",
    ]);
  });
});

describe("createValueHintCache", () => {
  it("runs one sample per column and keys the hints by column", async () => {
    const run = vi
      .fn<ValueHintTarget["run"]>()
      .mockResolvedValue(resultOf(["paid", "void"]));
    const hints = await createValueHintCache().load(
      targetWith(run),
      [STATUS, PLAN],
      signal()
    );
    expect(run).toHaveBeenCalledTimes(2);
    expect(hints.get("public.orders.status")).toStrictEqual(["paid", "void"]);
    expect(hints.get("public.accounts.plan")).toStrictEqual(["paid", "void"]);
  });

  it("serves a warm cache without querying", async () => {
    const run = vi
      .fn<ValueHintTarget["run"]>()
      .mockResolvedValue(resultOf(["paid"]));
    const cache = createValueHintCache();
    await cache.load(targetWith(run), [STATUS], signal());
    const hints = await cache.load(targetWith(run), [STATUS], signal());
    expect(run).toHaveBeenCalledOnce();
    expect(hints.get("public.orders.status")).toStrictEqual(["paid"]);
  });

  it("remembers a column that is not a category", async () => {
    const many = Array.from({ length: 21 }, (_, i) => String(i));
    const run = vi
      .fn<ValueHintTarget["run"]>()
      .mockResolvedValue(resultOf(many));
    const cache = createValueHintCache();
    const first = await cache.load(targetWith(run), [STATUS], signal());
    await cache.load(targetWith(run), [STATUS], signal());
    expect(first.size).toBe(0);
    expect(run).toHaveBeenCalledOnce();
  });

  it("samples again after invalidation or after an hour", async () => {
    let clock = 0;
    const run = vi
      .fn<ValueHintTarget["run"]>()
      .mockResolvedValue(resultOf(["paid"]));
    const cache = createValueHintCache(() => clock);
    await cache.load(targetWith(run), [STATUS], signal());
    cache.invalidate("c1");
    await cache.load(targetWith(run), [STATUS], signal());
    clock = VALUE_HINT_TTL_MS + 1;
    await cache.load(targetWith(run), [STATUS], signal());
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("keeps other connections when one is invalidated", async () => {
    const run = vi
      .fn<ValueHintTarget["run"]>()
      .mockResolvedValue(resultOf(["paid"]));
    const cache = createValueHintCache();
    await cache.load(targetWith(run, "c1"), [STATUS], signal());
    await cache.load(targetWith(run, "c2"), [STATUS], signal());
    cache.invalidate("c1");
    await cache.load(targetWith(run, "c2"), [STATUS], signal());
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("leaves out a column whose sample fails", async () => {
    const run = vi
      .fn<ValueHintTarget["run"]>()
      .mockRejectedValueOnce(new Error("permission denied"))
      .mockResolvedValue(resultOf(["pro"]));
    const hints = await createValueHintCache().load(
      targetWith(run),
      [STATUS, PLAN],
      signal()
    );
    expect([...hints.keys()]).toStrictEqual(["public.accounts.plan"]);
  });

  it("runs at most four samples at once", async () => {
    let running = 0;
    let peak = 0;
    const run = vi.fn<ValueHintTarget["run"]>(async () => {
      running += 1;
      peak = Math.max(peak, running);
      await Promise.resolve();
      running -= 1;
      return resultOf(["a"]);
    });
    const columns = Array.from({ length: 10 }, (_, i) => ({
      ...STATUS,
      column: `c${i}`,
    }));
    await createValueHintCache().load(targetWith(run), columns, signal());
    expect(run).toHaveBeenCalledTimes(10);
    expect(peak).toBe(4);
  });
});
