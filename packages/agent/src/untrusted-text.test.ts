import { describe, expect, it } from "vitest";

import { plainLines, singleLine } from "./untrusted-text.ts";

describe("singleLine", () => {
  it("folds newlines, tabs and control characters into single spaces", () => {
    expect(singleLine("one\nrow\r\nper\tcheckout\u0000 ‮!", 80)).toBe(
      "one row per checkout !"
    );
  });

  it("clips long text with an ellipsis", () => {
    const clipped = singleLine("x".repeat(200), 160);
    expect(clipped).toHaveLength(160);
    expect(clipped.endsWith("…")).toBeTruthy();
  });

  it("leaves short text alone", () => {
    expect(singleLine("  paid  ", 40)).toBe("paid");
  });
});

describe("plainLines", () => {
  it("keeps line breaks, drops blank lines and strips control characters", () => {
    expect(plainLines("a = 1\n\n\u0007b = 2\r\n", 100)).toBe("a = 1\nb = 2");
  });

  it("clips the whole text", () => {
    expect(plainLines("abc\ndef", 5)).toBe("abc…");
  });
});
