import { describe, expect, it } from "vitest";

import {
  exactText,
  groupDigits,
  isPlainInteger,
  isPlainNumber,
} from "./exact-text.ts";

describe("exactText", () => {
  it.each([
    [{ a: 1 }, '{"a":1}'],
    [["x", null], '["x",null]'],
    ["02134", "02134"],
    [2.345_67, "2.34567"],
    [false, "false"],
    [null, ""],
  ])("writes %o in full", (value, text) => {
    expect(exactText(value)).toBe(text);
  });
});

describe("groupDigits", () => {
  it.each([
    ["9007199254740993", "9,007,199,254,740,993"],
    ["-1234567.891234", "-1,234,567.891234"],
    ["999", "999"],
  ])("groups %s without rounding", (text, grouped) => {
    expect(groupDigits(text)).toBe(grouped);
  });
});

describe("number tests", () => {
  it("does not take a code with a leading zero for a number", () => {
    expect(isPlainNumber("02134")).toBeFalsy();
    expect(isPlainNumber("-0.5")).toBeTruthy();
    expect(isPlainInteger("12.5")).toBeFalsy();
    expect(isPlainInteger("0")).toBeTruthy();
  });
});
