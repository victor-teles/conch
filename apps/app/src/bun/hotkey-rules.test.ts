import { describe, expect, it } from "vitest";

import {
  checkLauncherHotkey,
  NEEDS_MODIFIER_MESSAGE,
  UNKNOWN_KEY_MESSAGE,
  UNREADABLE_HOTKEY_MESSAGE,
} from "./hotkey-rules.ts";

describe("checkLauncherHotkey", () => {
  it.each([
    ["Option+Shift+Space", "Option+Shift+Space"],
    ["Control+Option+K", "Control+Option+K"],
    ["alt+ctrl+k", "Control+Option+K"],
    ["Cmd+Shift+1", "Shift+Command+1"],
    ["F5", "F5"],
    ["Shift+F12", "Shift+F12"],
    ["Control+return", "Control+Return"],
    ["Command+Option+Up", "Option+Command+Up"],
  ])("accepts %s as %s", (input, accelerator) => {
    expect(checkLauncherHotkey(input)).toStrictEqual({ accelerator, ok: true });
  });

  it.each([
    ["Command+Space", "That shortcut belongs to Spotlight. Choose another."],
    ["Cmd+Alt+Space", "That shortcut belongs to Spotlight. Choose another."],
    [
      "Control+Space",
      "That shortcut switches keyboard input sources. Choose another.",
    ],
    [
      "Ctrl+Option+Space",
      "That shortcut switches keyboard input sources. Choose another.",
    ],
  ])("refuses the macOS shortcut %s by name", (input, message) => {
    expect(checkLauncherHotkey(input)).toStrictEqual({ message, ok: false });
  });

  it.each(["K", "Space", "Shift+K", "Shift+Space"])(
    "refuses %s, which would get in the way of typing",
    (input) => {
      expect(checkLauncherHotkey(input)).toStrictEqual({
        message: NEEDS_MODIFIER_MESSAGE,
        ok: false,
      });
    }
  );

  it.each(["Control+§", "Option+Backspace", "Command+F13"])(
    "refuses the unknown key in %s",
    (input) => {
      expect(checkLauncherHotkey(input)).toStrictEqual({
        message: UNKNOWN_KEY_MESSAGE,
        ok: false,
      });
    }
  );

  it.each([null, 42, "", "   ", "Option+", "Hyper+K", "x".repeat(65)])(
    "refuses unreadable input %j",
    (input) => {
      expect(checkLauncherHotkey(input)).toStrictEqual({
        message: UNREADABLE_HOTKEY_MESSAGE,
        ok: false,
      });
    }
  );
});
