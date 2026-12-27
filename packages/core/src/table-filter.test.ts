import { describe, expect, it } from "vitest";

import { parseTableFilter } from "./table-filter.ts";
import { column } from "./test-table.ts";

const status = column("status", "text");
const total = column("Total due", "numeric");
const columns = [status, total];

describe("parseTableFilter", () => {
  it("reads an empty filter as every row", () => {
    expect(parseTableFilter("  ", columns)).toStrictEqual({ kind: "all" });
  });

  it.each([
    ["status = paid", status, "=", "paid"],
    ["STATUS=paid", status, "=", "paid"],
    ["status != 'on hold'", status, "<>", "on hold"],
    ["status <> x", status, "<>", "x"],
    ["Total due >= 10", total, ">=", "10"],
    ["total due < 10", total, "<", "10"],
    ["status ~ pai", status, "contains", "pai"],
    ["status = a=b", status, "=", "a=b"],
    ["status =", status, "=", ""],
    ["status = 'null'", status, "=", "null"],
  ])("compares one column: %s", (input, target, operator, value) => {
    expect(parseTableFilter(input, columns)).toStrictEqual({
      column: target,
      kind: "compare",
      operator,
      value,
    });
  });

  it.each([
    ["status = null", false],
    ["status != NULL", true],
  ])("reads %s as a null test", (input, negated) => {
    expect(parseTableFilter(input, columns)).toStrictEqual({
      column: status,
      kind: "null",
      negated,
    });
  });

  it.each(["paid", "a@b.co", "price = 3", "x < y"])(
    "searches every column for %s",
    (input) => {
      expect(parseTableFilter(input, columns)).toStrictEqual({
        kind: "search",
        text: input,
      });
    }
  );
});
