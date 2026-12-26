import { describe, expect, it } from "vitest";

import type { ColumnFormat } from "./card-spec.ts";

import { formatCell } from "./cell-format.ts";

const usd: ColumnFormat = { currency: "USD", kind: "currency" };

describe("formatCell", () => {
  it.each([
    [{ a: 1 }, '{"a":1}'],
    [123_456, "123456"],
    ["9007199254740993", "9007199254740993"],
    ["02134", "02134"],
    [2.345_67, "2.34567"],
    ["2025-12-03 14:00:00.123456", "2025-12-03 14:00:00.123456"],
    ["", ""],
  ])("shows %o exactly when the column has no format", (value, text) => {
    expect(formatCell(value)).toBe(text);
  });

  it("tells NULL from empty text", () => {
    expect(formatCell(null)).toBeNull();
    expect(formatCell(undefined, usd)).toBeNull();
    expect(formatCell("", usd)).toBe("");
  });

  it.each<[unknown, ColumnFormat, string]>([
    ["9007199254740993", { kind: "integer" }, "9,007,199,254,740,993"],
    ["41.6", { kind: "integer" }, "41.6"],
    [18_226, { kind: "compact" }, "18,226"],
    ["02134", { kind: "integer" }, "02134"],
    ["1258000.5", usd, "$1,258,000.50"],
    ["-12.3456", usd, "-$12.3456"],
    ["9.0000", usd, "$9"],
    [12.3456, { kind: "percent" }, "12.3456%"],
    ["02134", { kind: "text" }, "02134"],
  ])("formats %o without rounding", (value, format, text) => {
    expect(formatCell(value, format)).toBe(text);
  });

  it("scales fractions written as percentages", () => {
    expect(
      formatCell(0.123_456, { kind: "percent" }, { percentScale: 100 })
    ).toBe("12.3456%");
  });

  it.each<[string, ColumnFormat, string]>([
    ["2026-08-03", { kind: "date" }, "Aug 3, 2026"],
    ["2026-08-03T00:00:00.000Z", { kind: "date" }, "Aug 3, 2026"],
    ["2026-08-03 14:00:00", { kind: "date" }, "2026-08-03 14:00:00"],
    ["2026-08-01", { kind: "month" }, "Aug 2026"],
    ["2026-08-03", { kind: "month" }, "2026-08-03"],
    ["infinity", { kind: "date" }, "infinity"],
  ])("never drops part of a date: %s", (value, format, text) => {
    expect(formatCell(value, format)).toBe(text);
  });
});
