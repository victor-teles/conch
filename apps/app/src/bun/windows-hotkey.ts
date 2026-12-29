import type { Notification } from "./alert-notifier.ts";
import type { Modifier } from "./hotkey-rules.ts";
import type { MonitorHotkey } from "./launcher-hotkey.ts";

import { readChord } from "./hotkey-rules.ts";

// Electrobun reads "Command" as Ctrl on Windows; "Super" is its Windows key.
const ELECTROBUN_NAMES: Record<Modifier, string> = {
  Command: "Super",
  Control: "Ctrl",
  Option: "Alt",
  Shift: "Shift",
};

export const windowsAccelerator = (accelerator: string): string | null => {
  const reading = readChord(accelerator, "win32");
  if (!reading.ok) {
    return null;
  }
  const { key, modifiers } = reading.chord;
  return [...modifiers.map((name) => ELECTROBUN_NAMES[name]), key].join("+");
};

// Electrobun's GlobalShortcut is RegisterHotKey on Windows: it works while
// Conch is in front, swallows the key and needs no permission.
export const createWindowsHotkey = (
  shortcuts: MonitorHotkey
): MonitorHotkey => ({
  register: (accelerator, onPress) => {
    const native = windowsAccelerator(accelerator);
    if (native === null) {
      console.error(`[hotkey] cannot read ${accelerator}`);
      return false;
    }
    const registered = shortcuts.register(native, onPress);
    if (!registered) {
      console.error(
        `[hotkey] Windows refused ${native}; another app probably holds it`
      );
    }
    return registered;
  },
  unregister: (accelerator) => {
    const native = windowsAccelerator(accelerator);
    return native !== null && shortcuts.unregister(native);
  },
});

export const missingHotkeyNotice = (accelerator: string): Notification => ({
  body: "Open Conch from its icon in the taskbar and choose another shortcut in Settings.",
  title: `Another app uses ${windowsAccelerator(accelerator) ?? accelerator}`,
});
