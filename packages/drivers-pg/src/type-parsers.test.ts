import { types } from "pg";
import { describe, expect, it } from "vitest";

import { exactTypes } from "./type-parsers.ts";

const { DATE, INT4, INTERVAL, TIMESTAMP, TIMESTAMPTZ } = types.builtins;
const DATE_ARRAY = 1182;

const parse = (oid: number, text: string): unknown =>
  exactTypes.getTypeParser(oid, "text")(text);

describe("exactTypes", () => {
  it.each([
    [DATE, "2025-12-03"],
    [DATE, "infinity"],
    [TIMESTAMP, "2025-12-03 14:00:00.123456"],
    [INTERVAL, "1 day 02:00:00"],
  ])("keeps the server's text for type %i", (oid, text) => {
    expect(parse(oid, text)).toBe(text);
  });

  it("keeps the text of each date in an array", () => {
    expect(parse(DATE_ARRAY, "{2025-12-03,NULL}")).toStrictEqual([
      "2025-12-03",
      null,
    ]);
  });

  it("leaves other types to pg", () => {
    expect(parse(INT4, "42")).toBe(42);
    expect(parse(TIMESTAMPTZ, "2025-12-03 14:00:00+00")).toStrictEqual(
      new Date("2025-12-03T14:00:00Z")
    );
  });
});
