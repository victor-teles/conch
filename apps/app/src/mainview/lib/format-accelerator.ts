import { inMenuOrder, joinKeys, systemKeyLabel } from "./key-labels";
import { isMac } from "./platform";

const MAC_SYMBOLS: Record<string, string> = {
  alt: "⌥",
  backspace: "⌫",
  cmd: "⌘",
  cmdorctrl: "⌘",
  command: "⌘",
  commandorcontrol: "⌘",
  control: "⌃",
  ctrl: "⌃",
  down: "↓",
  enter: "↩",
  escape: "esc",
  left: "←",
  meta: "⌘",
  option: "⌥",
  return: "↩",
  right: "→",
  shift: "⇧",
  space: "Space",
  super: "⌘",
  tab: "⇥",
  up: "↑",
};

const PC_LABELS: Record<string, string> = {
  alt: "Alt",
  backspace: "Backspace",
  cmdorctrl: "Ctrl",
  commandorcontrol: "Ctrl",
  control: "Ctrl",
  ctrl: "Ctrl",
  down: "↓",
  enter: "Enter",
  escape: "Esc",
  left: "←",
  option: "Alt",
  return: "Enter",
  right: "→",
  shift: "Shift",
  space: "Space",
  tab: "Tab",
  up: "↑",
};

const SYSTEM_KEYS = new Set(["cmd", "command", "meta", "super"]);

const pcLabelOf = (name: string): string | undefined =>
  SYSTEM_KEYS.has(name) ? systemKeyLabel() : PC_LABELS[name];

export const formatAccelerator = (accelerator: string): string[] => {
  const parts = accelerator
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (isMac()) {
    return parts.map(
      (part) => MAC_SYMBOLS[part.toLowerCase()] ?? part.toUpperCase()
    );
  }
  return inMenuOrder(
    parts.map((part) => pcLabelOf(part.toLowerCase()) ?? part.toUpperCase())
  );
};

export const acceleratorText = (accelerator: string): string =>
  joinKeys(formatAccelerator(accelerator));
