import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLauncherHotkey } from "./launcher-hotkey.ts";
import {
  createWindowsHotkey,
  missingHotkeyNotice,
  windowsAccelerator,
} from "./windows-hotkey.ts";

// Mirrors Electrobun's registry: one entry per spelling, refused when taken.
const fakeShortcuts = (taken: readonly string[] = []) => {
  const held = new Map<string, () => void>();
  let most = 0;
  return {
    held,
    most: () => most,
    register: (accelerator: string, onPress: () => void) => {
      if (taken.includes(accelerator) || held.has(accelerator)) {
        return false;
      }
      held.set(accelerator, onPress);
      most = Math.max(most, held.size);
      return true;
    },
    unregister: (accelerator: string) => held.delete(accelerator),
  };
};

const started = (
  shortcuts: ReturnType<typeof fakeShortcuts>,
  accelerator = "Option+Shift+Space"
) => {
  const onPress = vi.fn();
  const hotkey = createLauncherHotkey({
    accelerator,
    monitor: createWindowsHotkey(shortcuts),
    onPress,
    system: null,
  });
  return { hotkey, onPress, registration: hotkey.start() };
};

describe("windowsAccelerator", () => {
  it.each([
    ["Option+Shift+Space", "Alt+Shift+Space"],
    ["alt+shift+space", "Alt+Shift+Space"],
    ["CmdOrCtrl+K", "Ctrl+K"],
    ["Command+K", "Super+K"],
    ["F9", "F9"],
  ])("spells %s as %s for Electrobun", (accelerator, native) => {
    expect(windowsAccelerator(accelerator)).toBe(native);
  });

  it("refuses what it cannot read", () => {
    expect(windowsAccelerator("Hyper+K")).toBeNull();
  });
});

describe("the launcher hotkey on Windows", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockReturnValue();
  });
  afterEach(() => vi.restoreAllMocks());

  it("fires through RegisterHotKey", () => {
    const shortcuts = fakeShortcuts();
    const { onPress, registration } = started(shortcuts);
    expect(registration).toBe("monitor");
    shortcuts.held.get("Alt+Shift+Space")?.();
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("takes the new key before it lets go of the old one", () => {
    const shortcuts = fakeShortcuts();
    const { hotkey } = started(shortcuts);
    expect(hotkey.change("Control+Option+K")).toMatchObject({ ok: true });
    expect([...shortcuts.held.keys()]).toStrictEqual(["Ctrl+Alt+K"]);
    expect(shortcuts.most()).toBe(2);
  });

  it("keeps the old key when another app holds the new one", () => {
    const shortcuts = fakeShortcuts(["Ctrl+Alt+K"]);
    const { hotkey } = started(shortcuts);
    expect(hotkey.change("Control+Option+K")).toMatchObject({ ok: false });
    expect([...shortcuts.held.keys()]).toStrictEqual(["Alt+Shift+Space"]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("Windows refused Ctrl+Alt+K")
    );
  });

  it("releases a key stored in another spelling", () => {
    const shortcuts = fakeShortcuts();
    const { hotkey } = started(shortcuts, "alt+shift+space");
    hotkey.change("Option+Shift+Space");
    hotkey.pause(true);
    expect(shortcuts.held.size).toBe(0);
    hotkey.pause(false);
    expect([...shortcuts.held.keys()]).toStrictEqual(["Alt+Shift+Space"]);
  });

  it("reports a key taken at launch and an unreadable one as failed", () => {
    expect(started(fakeShortcuts(["Alt+Shift+Space"])).registration).toBe(
      "failed"
    );
    expect(started(fakeShortcuts(), "Hyper+K").registration).toBe("failed");
  });
});

describe("missingHotkeyNotice", () => {
  it("names the shortcut the Windows way", () => {
    expect(missingHotkeyNotice("Option+Shift+Space").title).toBe(
      "Another app uses Alt+Shift+Space"
    );
  });
});
