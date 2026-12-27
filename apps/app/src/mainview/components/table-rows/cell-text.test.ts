import { describe, expect, it } from "vitest";

import { cellText, keepLineBreaks, shownText } from "./cell-text";

describe("cell text", () => {
  it("shows the edit over the loaded value", () => {
    expect(cellText(["new"], 0, "status", { status: "paid" })).toBe("paid");
    expect(cellText(["new"], 0, "status", { status: null })).toBeNull();
    expect(cellText(["new"], 0, "status", { total: "1" })).toBe("new");
  });

  it("keeps values exact", () => {
    expect(cellText([1_000_000], 0, "n", null)).toBe("1000000");
    expect(cellText([false], 0, "b", null)).toBe("false");
    expect(cellText([{ a: 1 }], 0, "j", null)).toBe('{"a":1}');
    expect(cellText([null], 0, "x", null)).toBeNull();
  });

  it("leaves a new row's untouched cells to the database", () => {
    expect(cellText(null, 0, "status", {})).toBeUndefined();
  });

  it("clips only what it shows", () => {
    expect(shownText("a".repeat(500))).toHaveLength(301);
    expect(shownText("short")).toBe("short");
  });

  it("keeps Windows line breaks", () => {
    expect(keepLineBreaks("a\r\nb", "a\nc")).toBe("a\r\nc");
    expect(keepLineBreaks("a\nb", "a\nc")).toBe("a\nc");
  });
});
