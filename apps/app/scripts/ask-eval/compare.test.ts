import { describe, expect, it } from "vitest";

import type { ResultTable } from "./compare.ts";

import { compareResults } from "./compare.ts";

const table = (
  columns: string[],
  rows: readonly (readonly unknown[])[]
): ResultTable => ({
  columns,
  rows,
});

const regions = table(
  ["region", "revenue"],
  [
    ["EU", 120.5],
    ["US", 300],
    ["APAC", 80.25],
  ]
);

describe("compareResults", () => {
  it("passes identical results", () => {
    expect(compareResults(regions, regions, "ordered")).toStrictEqual({
      ok: true,
    });
  });

  it("ignores column names", () => {
    const renamed = table(["area", "total"], [...regions.rows]);
    expect(compareResults(regions, renamed, "set")).toStrictEqual({ ok: true });
  });

  it("matches permuted columns", () => {
    const permuted = table(
      ["revenue", "region"],
      regions.rows.map(([region, revenue]) => [revenue, region])
    );
    expect(compareResults(regions, permuted, "ordered")).toStrictEqual({
      ok: true,
    });
  });

  it("accepts float noise within the tolerance", () => {
    const noisy = table(
      ["region", "revenue"],
      [
        ["EU", 120.500_000_01],
        ["US", 300.000_000_1],
        ["APAC", 80.25],
      ]
    );
    expect(compareResults(regions, noisy, "ordered")).toStrictEqual({
      ok: true,
    });
  });

  it("rejects a difference beyond the tolerance", () => {
    const off = table(
      ["region", "revenue"],
      [
        ["EU", 120.51],
        ["US", 300],
        ["APAC", 80.25],
      ]
    );
    expect(compareResults(regions, off, "ordered")).toMatchObject({
      kind: "wrong-rows",
      ok: false,
    });
  });

  it("ignores row order for a set and checks it when ordered", () => {
    const shuffled = table(["region", "revenue"], regions.rows.toReversed());
    expect(compareResults(regions, shuffled, "set")).toStrictEqual({
      ok: true,
    });
    expect(compareResults(regions, shuffled, "ordered")).toMatchObject({
      kind: "wrong-rows",
      ok: false,
    });
  });

  it("treats a set as a multiset", () => {
    const gold = table(["n"], [[1], [1], [2]]);
    const generated = table(["n"], [[1], [2], [2]]);
    expect(compareResults(gold, generated, "set")).toMatchObject({
      kind: "wrong-rows",
    });
  });

  it("reports extra columns when the rows otherwise match", () => {
    const extra = table(
      ["id", "region", "revenue"],
      regions.rows.map((row, index) => [index + 1, ...row])
    );
    expect(compareResults(regions, extra, "ordered")).toStrictEqual({
      detail: "the rows match, plus 1 extra column(s)",
      kind: "extra-columns",
      ok: false,
    });
  });

  it("reports wrong rows when there are extra columns and the rows differ", () => {
    const extra = table(
      ["id", "region", "revenue"],
      regions.rows.map((row, index) => [index + 1, row[0], 1])
    );
    expect(compareResults(regions, extra, "set")).toMatchObject({
      kind: "wrong-rows",
    });
  });

  it("fails when columns are missing or the row count differs", () => {
    expect(
      compareResults(
        regions,
        table(["region"], [["EU"], ["US"], ["APAC"]]),
        "set"
      )
    ).toStrictEqual({
      detail: "expected 2 columns, got 1",
      kind: "wrong-rows",
      ok: false,
    });
    expect(
      compareResults(
        regions,
        table(["region", "revenue"], [["EU", 120.5]]),
        "set"
      )
    ).toStrictEqual({
      detail: "expected 3 rows, got 1",
      kind: "wrong-rows",
      ok: false,
    });
  });

  it("passes two empty results and fails an empty answer to a full one", () => {
    const empty = table(["n"], []);
    expect(compareResults(empty, empty, "set")).toStrictEqual({ ok: true });
    expect(compareResults(table(["n"], [[1]]), empty, "set")).toMatchObject({
      kind: "wrong-rows",
    });
  });

  it("treats null as equal to null only", () => {
    const gold = table(["a", "b"], [[null, 1]]);
    expect(
      compareResults(gold, table(["a", "b"], [[null, 1]]), "set")
    ).toStrictEqual({
      ok: true,
    });
    expect(
      compareResults(gold, table(["a", "b"], [[0, 1]]), "set")
    ).toMatchObject({ kind: "wrong-rows" });
  });

  it("trims strings, compares dates as ISO strings and numbers to bigints", () => {
    const gold = table(
      ["day", "name", "n"],
      [["2026-06-30T00:00:00.000Z", "Ada", 7]]
    );
    const generated = table(
      ["day", "name", "n"],
      [[new Date("2026-06-30T00:00:00Z"), " Ada ", 7n]]
    );
    expect(compareResults(gold, generated, "set")).toStrictEqual({ ok: true });
  });
});
