import { describe, expect, it } from "vitest";

import { acceleratorText, formatAccelerator } from "./format-accelerator";
import { setPlatform } from "./platform";

describe("formatAccelerator", () => {
  it("renders the default launcher hotkey as macOS symbols", () => {
    expect(formatAccelerator("Option+Shift+Space")).toStrictEqual([
      "⌥",
      "⇧",
      "Space",
    ]);
  });

  it("maps command aliases and uppercases letters", () => {
    expect(formatAccelerator("CommandOrControl+k")).toStrictEqual(["⌘", "K"]);
    expect(formatAccelerator("cmd+shift+p")).toStrictEqual(["⌘", "⇧", "P"]);
  });

  it("ignores empty segments and surrounding spaces", () => {
    expect(formatAccelerator(" Control + Return ")).toStrictEqual(["⌃", "↩"]);
    expect(formatAccelerator("")).toStrictEqual([]);
  });
});

describe("formatAccelerator off macOS", () => {
  it("spells the keys out in the Windows order", () => {
    setPlatform("windows");
    expect(formatAccelerator("Option+Shift+Space")).toStrictEqual([
      "Alt",
      "Shift",
      "Space",
    ]);
    expect(formatAccelerator("Shift+Command+k")).toStrictEqual([
      "Shift",
      "Win",
      "K",
    ]);
    expect(formatAccelerator("Shift+CommandOrControl+Return")).toStrictEqual([
      "Ctrl",
      "Shift",
      "Enter",
    ]);
    expect(acceleratorText("Control+Option+K")).toBe("Ctrl+Alt+K");
  });

  it("calls the system key Super on Linux", () => {
    setPlatform("linux");
    expect(acceleratorText("Command+K")).toBe("Super+K");
  });
});
