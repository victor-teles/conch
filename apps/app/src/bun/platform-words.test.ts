import { describe, expect, it } from "vitest";

import { platformWords } from "./platform-words.ts";

describe("platformWords", () => {
  it("keeps the macOS wording everywhere but Windows", () => {
    expect(platformWords("darwin").openTray).toBe("Open the menu bar");
    expect(platformWords("linux")).toBe(platformWords("darwin"));
  });

  it("never names the Mac on Windows", () => {
    const text = Object.values(platformWords("win32")).join(" ");
    expect(text).not.toMatch(/macOS|menu bar|[⌘⌥⌃]/);
    expect(text).toContain("Ctrl or Alt");
  });
});
