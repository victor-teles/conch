import { isMac } from "./platform";

export interface HeldModifiers {
  metaKey: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
}

export interface KeyPress extends HeldModifiers {
  key: string;
}

// ⌘ on macOS, Ctrl elsewhere. Ctrl with Alt is AltGr on many layouts, which
// types a character, so it never counts.
export const hasPrimary = (event: HeldModifiers): boolean =>
  isMac()
    ? event.metaKey
    : Boolean(event.ctrlKey) && !(event.altKey || event.metaKey);

export const hasOnlyPrimary = (event: HeldModifiers): boolean =>
  hasPrimary(event) && !(isMac() && (event.ctrlKey || event.altKey));

// The key pressed together with the primary modifier. Off macOS, Caps Lock
// turns Ctrl+K into "K"; without Shift that is still the same shortcut.
export const primaryKey = (event: KeyPress): string | null => {
  if (!hasPrimary(event)) {
    return null;
  }
  const isCapsLocked = !isMac() && !event.shiftKey && event.key.length === 1;
  return isCapsLocked ? event.key.toLowerCase() : event.key;
};

const isCtrlShiftX = (event: KeyPress): boolean =>
  hasPrimary(event) &&
  Boolean(event.shiftKey) &&
  event.key.toLowerCase() === "x";

// ⌃X on macOS. Ctrl+X is cut elsewhere, so removing takes Ctrl+Shift+X.
export const isRemoveShortcut = (event: KeyPress): boolean =>
  isMac() ? Boolean(event.ctrlKey) && event.key === "x" : isCtrlShiftX(event);

// ⌘⌫ on macOS. Ctrl+Backspace deletes a word elsewhere, so this is
// Ctrl+Shift+X too.
export const isDeleteShortcut = (event: KeyPress): boolean =>
  isMac() ? event.metaKey && event.key === "Backspace" : isCtrlShiftX(event);

// Ctrl+N and Ctrl+P move like the arrows on macOS only; elsewhere Ctrl is the
// primary modifier and those keys have other jobs.
export const listStep = (event: KeyPress): -1 | 0 | 1 => {
  const isControlHeld = isMac() && event.ctrlKey;
  if (event.key === "ArrowDown" || (isControlHeld && event.key === "n")) {
    return 1;
  }
  if (event.key === "ArrowUp" || (isControlHeld && event.key === "p")) {
    return -1;
  }
  return 0;
};
