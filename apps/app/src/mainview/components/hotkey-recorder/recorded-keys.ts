import type { KeyChord } from "@/lib/accelerator";

export type RecordedKeys =
  | { kind: "held"; modifiers: string[] }
  | { kind: "combo"; accelerator: string }
  | { kind: "unsupported" };

const MODIFIER_CODES = new Set([
  "AltLeft",
  "AltRight",
  "CapsLock",
  "ControlLeft",
  "ControlRight",
  "Fn",
  "MetaLeft",
  "MetaRight",
  "OSLeft",
  "OSRight",
  "ShiftLeft",
  "ShiftRight",
]);

const NAMED_KEYS: Record<string, string> = {
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  Enter: "Return",
  Escape: "Escape",
  NumpadEnter: "Return",
  Space: "Space",
  Tab: "Tab",
};

const LETTER = /^Key([A-Z])$/;
const DIGIT = /^Digit(\d)$/;
const FUNCTION_KEY = /^F(?:[1-9]|1[0-2])$/;

// `code` names the physical key, so ⌥K is K on every layout and never "˚".
const keyNameOf = (code: string): string | null =>
  NAMED_KEYS[code] ??
  LETTER.exec(code)?.[1] ??
  DIGIT.exec(code)?.[1] ??
  (FUNCTION_KEY.test(code) ? code : null);

// macOS menu order: ⌃⌥⇧⌘.
export const heldModifiers = (event: KeyChord): string[] => {
  const held: string[] = [];
  if (event.ctrlKey) {
    held.push("Control");
  }
  if (event.altKey) {
    held.push("Option");
  }
  if (event.shiftKey) {
    held.push("Shift");
  }
  if (event.metaKey) {
    held.push("Command");
  }
  return held;
};

export const recordKeys = (event: KeyChord): RecordedKeys => {
  const modifiers = heldModifiers(event);
  if (MODIFIER_CODES.has(event.code)) {
    return { kind: "held", modifiers };
  }
  const key = keyNameOf(event.code);
  return key
    ? { accelerator: [...modifiers, key].join("+"), kind: "combo" }
    : { kind: "unsupported" };
};
