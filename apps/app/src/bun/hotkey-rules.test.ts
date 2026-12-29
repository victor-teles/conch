import { describe, expect, it } from "vitest";

import {
  checkLauncherHotkey,
  UNKNOWN_KEY_MESSAGE,
  UNREADABLE_HOTKEY_MESSAGE,
} from "./hotkey-rules.ts";
import { platformWords } from "./platform-words.ts";

describe("checkLauncherHotkey", () => {
  const check = (input: unknown) => checkLauncherHotkey(input, "darwin");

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
    expect(check(input)).toStrictEqual({ accelerator, ok: true });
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
    expect(check(input)).toStrictEqual({ message, ok: false });
  });

  it.each(["K", "Space", "Shift+K", "Shift+Space"])(
    "refuses %s, which would get in the way of typing",
    (input) => {
      expect(check(input)).toStrictEqual({
        message: platformWords("darwin").hotkeyNeedsModifier,
        ok: false,
      });
    }
  );

  it.each(["Control+§", "Option+Backspace", "Command+F13"])(
    "refuses the unknown key in %s",
    (input) => {
      expect(check(input)).toStrictEqual({
        message: UNKNOWN_KEY_MESSAGE,
        ok: false,
      });
    }
  );

  it.each([null, 42, "", "   ", "Option+", "Hyper+K", "x".repeat(65)])(
    "refuses unreadable input %j",
    (input) => {
      expect(check(input)).toStrictEqual({
        message: UNREADABLE_HOTKEY_MESSAGE,
        ok: false,
      });
    }
  );
});

describe("checkLauncherHotkey on Windows", () => {
  const check = (input: unknown) => checkLauncherHotkey(input, "win32");

  it.each([
    ["Option+Shift+Space", "Option+Shift+Space"],
    ["CmdOrCtrl+Shift+K", "Control+Shift+K"],
    ["ctrl+alt+space", "Control+Option+Space"],
    ["Control+Space", "Control+Space"],
    ["F9", "F9"],
  ])("accepts %s as %s", (input, accelerator) => {
    expect(check(input)).toStrictEqual({ accelerator, ok: true });
  });

  it.each([
    ["Alt+Space", "menu of the current window"],
    ["Alt+Tab", "switches windows"],
    ["Alt+Shift+Tab", "switches windows"],
    ["Alt+Escape", "switches windows"],
    ["Alt+F4", "closes the current window"],
    ["Ctrl+Escape", "Start menu"],
    ["Ctrl+Shift+Escape", "Task Manager"],
    ["F12", "debuggers"],
    ["Command+Space", "Windows key"],
    ["Win+Shift+K", "Windows key"],
    ["Meta+L", "Windows key"],
  ])("refuses %s, which Windows keeps", (input, reason) => {
    expect(check(input)).toMatchObject({
      message: expect.stringContaining(reason),
      ok: false,
    });
  });

  it("asks for a Windows modifier", () => {
    expect(check("Shift+K")).toStrictEqual({
      message: platformWords("win32").hotkeyNeedsModifier,
      ok: false,
    });
  });
});
