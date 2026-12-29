import { describe, expect, it } from "vitest";

import { ariaKeys, joinKeys, keyLabels, keyText } from "./key-labels";
import { setPlatform } from "./platform";

describe("key labels on macOS", () => {
  it("leaves every key as it was written", () => {
    const keys = ["⇧", "⌘", "↩"];
    expect(keyLabels(keys)).toBe(keys);
    expect(joinKeys(keys)).toBe("⇧⌘↩");
    expect(keyText("Press ⌘⌫ to keep it, esc to go back.")).toBe(
      "Press ⌘⌫ to keep it, esc to go back."
    );
    expect(ariaKeys("Meta+Shift+E")).toBe("Meta+Shift+E");
  });
});

describe("key labels on Windows", () => {
  it.each([
    [
      ["⌘", "K"],
      ["Ctrl", "K"],
    ],
    [
      ["⇧", "⌘", "↩"],
      ["Ctrl", "Shift", "Enter"],
    ],
    [
      ["⌥", "⇧", "Space"],
      ["Alt", "Shift", "Space"],
    ],
    [
      ["⌘", "↓"],
      ["Ctrl", "↓"],
    ],
    [
      ["⌃", "X"],
      ["Ctrl", "Shift", "X"],
    ],
    [
      ["⌘", "⌫"],
      ["Ctrl", "Shift", "X"],
    ],
    [["⌫"], ["Backspace"]],
    [["⇥"], ["Tab"]],
    [["esc"], ["Esc"]],
    [
      ["Ctrl", "Win", "K"],
      ["Ctrl", "Win", "K"],
    ],
  ])("names %j as %j", (keys, labels) => {
    setPlatform("windows");
    expect(keyLabels(keys)).toStrictEqual(labels);
  });

  it.each([
    ["Save App ⌘↵", "Save App Ctrl+Enter"],
    ["Saved · ⌥⏎ to run", "Saved · Alt+Enter to run"],
    ["Press ↵ again to delete", "Press Enter again to delete"],
    [
      "This row will be deleted. Press ⌘⌫ to keep it.",
      "This row will be deleted. Press Ctrl+Shift+X to keep it.",
    ],
    ["Press ⌃X again to delete", "Press Ctrl+Shift+X again to delete"],
    ["Discard · esc", "Discard · Esc"],
    ["A description of descending rows", "A description of descending rows"],
  ])("rewrites the keys in %j", (text, expected) => {
    setPlatform("windows");
    expect(keyText(text)).toBe(expected);
  });

  it("tells assistive technology about Control", () => {
    setPlatform("windows");
    expect(ariaKeys("Meta+Shift+E")).toBe("Control+Shift+E");
    expect(ariaKeys("Enter")).toBe("Enter");
  });
});
