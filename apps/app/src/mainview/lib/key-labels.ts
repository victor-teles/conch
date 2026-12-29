import { getPlatform, isMac } from "./platform";

const NAMED_LABELS: Record<string, string> = {
  esc: "Esc",
  "↩": "Enter",
  "↵": "Enter",
  "⇥": "Tab",
  "⇧": "Shift",
  "⌃": "Ctrl",
  "⌘": "Ctrl",
  "⌥": "Alt",
  "⌫": "Backspace",
  "⏎": "Enter",
};

const REMOVE_LABELS = ["Ctrl", "Shift", "X"];

// Both would do something else to the text in a field; see `isRemoveShortcut`
// and `isDeleteShortcut`.
const CHORD_LABELS: Record<string, readonly string[]> = {
  "⌃X": REMOVE_LABELS,
  "⌘⌫": REMOVE_LABELS,
};

const MODIFIER_ORDER = ["Ctrl", "Alt", "Shift", "Win", "Super"];

const rankOf = (label: string): number => {
  const rank = MODIFIER_ORDER.indexOf(label);
  return rank === -1 ? MODIFIER_ORDER.length : rank;
};

export const systemKeyLabel = (): string =>
  getPlatform() === "windows" ? "Win" : "Super";

export const inMenuOrder = (labels: readonly string[]): string[] =>
  labels.toSorted((left, right) => rankOf(left) - rankOf(right));

// Shortcuts are written once, in macOS keys (`["⌘", "K"]`); this is the only
// place that turns them into what the keyboard in front of the user says.
export const keyLabels = (keys: readonly string[]): readonly string[] =>
  isMac()
    ? keys
    : (CHORD_LABELS[keys.join("")] ??
      inMenuOrder(keys.map((key) => NAMED_LABELS[key] ?? key)));

export const joinKeys = (labels: readonly string[]): string =>
  labels.join(isMac() ? "" : "+");

const KEYS_IN_TEXT = /[⌘⌥⌃⇧]+[^\s⌘⌥⌃⇧]|[↩↵⏎⌫⇥]|\besc\b/gu;

// The same for a sentence that names keys: "Press ⌘⌫ to keep it."
export const keyText = (text: string): string =>
  isMac()
    ? text
    : text.replaceAll(KEYS_IN_TEXT, (match) =>
        joinKeys(keyLabels(match === "esc" ? [match] : [...match]))
      );

// For `aria-keyshortcuts`, written with Meta for ⌘.
export const ariaKeys = (shortcut: string): string =>
  isMac() ? shortcut : shortcut.replace("Meta", "Control");
