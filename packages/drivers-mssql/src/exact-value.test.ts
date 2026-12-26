import { describe, expect, it } from "vitest";

import { exactValue } from "./exact-value.ts";

const at = (iso: string, nanosecondsDelta = 0): Date =>
  Object.assign(new Date(iso), { nanosecondsDelta });

describe("exactValue", () => {
  it.each([
    ["date", at("2025-12-03T00:00:00Z"), "2025-12-03"],
    ["time", at("1970-01-01T14:05:06Z"), "14:05:06"],
    ["datetime", at("2025-12-03T14:00:00Z"), "2025-12-03 14:00:00"],
    ["smalldatetime", at("2025-12-03T14:00:00Z"), "2025-12-03 14:00:00"],
    [
      "datetime2",
      at("2025-12-03T14:00:00.123Z", 0.000_456_7),
      "2025-12-03 14:00:00.1234567",
    ],
    ["datetimeoffset", at("2025-12-03T17:00:00Z"), "2025-12-03T17:00:00Z"],
  ])("writes %s as the server holds it", (typeName, value, text) => {
    expect(exactValue(value, typeName)).toBe(text);
  });

  it("writes binary as hexadecimal", () => {
    expect(exactValue(Buffer.from([171, 1]), "varbinary")).toBe("0xab01");
  });

  it("leaves other values alone", () => {
    expect(exactValue("9007199254740993", "bigint")).toBe("9007199254740993");
    expect(exactValue(null, "date")).toBeNull();
  });
});
