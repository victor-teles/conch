import { z } from "zod";

import { isFunctionKey, isKnownKey } from "./hotkey-combo.ts";

export type HotkeyCheck =
  | { ok: true; accelerator: string }
  | { ok: false; message: string };

type Modifier = "Control" | "Option" | "Shift" | "Command";

// macOS menu order: ⌃⌥⇧⌘.
const MODIFIER_ORDER: readonly Modifier[] = [
  "Control",
  "Option",
  "Shift",
  "Command",
];

const MODIFIER_NAMES: Record<string, Modifier> = {
  alt: "Option",
  cmd: "Command",
  cmdorctrl: "Command",
  command: "Command",
  commandorcontrol: "Command",
  control: "Control",
  ctrl: "Control",
  meta: "Command",
  option: "Option",
  shift: "Shift",
  super: "Command",
};

const KEY_NAMES: Record<string, string> = {
  down: "Down",
  enter: "Return",
  escape: "Escape",
  left: "Left",
  return: "Return",
  right: "Right",
  space: "Space",
  tab: "Tab",
  up: "Up",
};

const SPOTLIGHT = "That shortcut belongs to Spotlight. Choose another.";
const INPUT_SOURCES =
  "That shortcut switches keyboard input sources. Choose another.";

// macOS's own defaults; Carbon accepts them and then never sees the keys.
const RESERVED: Record<string, string> = {
  "Command+Space": SPOTLIGHT,
  "Control+Option+Space": INPUT_SOURCES,
  "Control+Space": INPUT_SOURCES,
  "Option+Command+Space": SPOTLIGHT,
};

export const UNREADABLE_HOTKEY_MESSAGE =
  "That isn’t a shortcut Conch can read.";
export const UNKNOWN_KEY_MESSAGE =
  "Conch can’t use that key. Try a letter, a number, Space or an F-key.";
export const NEEDS_MODIFIER_MESSAGE =
  "Add ⌘, ⌥ or ⌃ so the shortcut doesn’t get in the way of typing.";

const acceleratorSchema = z.string().trim().min(1).max(64);

const keyName = (key: string): string => {
  const lower = key.toLowerCase();
  return KEY_NAMES[lower] ?? lower.toUpperCase();
};

// Returns the shortcut in one spelling, so the same chord is never stored
// two ways.
export const checkLauncherHotkey = (input: unknown): HotkeyCheck => {
  const parsed = acceleratorSchema.safeParse(input);
  if (!parsed.success) {
    return { message: UNREADABLE_HOTKEY_MESSAGE, ok: false };
  }
  const parts = parsed.data.split("+").map((part) => part.trim());
  const key = parts.at(-1);
  if (!key || parts.some((part) => part.length === 0)) {
    return { message: UNREADABLE_HOTKEY_MESSAGE, ok: false };
  }
  const modifiers = new Set<Modifier>();
  for (const name of parts.slice(0, -1)) {
    const modifier = MODIFIER_NAMES[name.toLowerCase()];
    if (!modifier) {
      return { message: UNREADABLE_HOTKEY_MESSAGE, ok: false };
    }
    modifiers.add(modifier);
  }
  if (!isKnownKey(key)) {
    return { message: UNKNOWN_KEY_MESSAGE, ok: false };
  }
  const typingSafe = [...modifiers].some((modifier) => modifier !== "Shift");
  if (!(typingSafe || isFunctionKey(key))) {
    return { message: NEEDS_MODIFIER_MESSAGE, ok: false };
  }
  const accelerator = [
    ...MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)),
    keyName(key),
  ].join("+");
  const reserved = RESERVED[accelerator];
  return reserved
    ? { message: reserved, ok: false }
    : { accelerator, ok: true };
};
