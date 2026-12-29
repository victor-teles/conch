import { z } from "zod";

import { isFunctionKey, isKnownKey } from "./hotkey-combo.ts";
import { platformWords } from "./platform-words.ts";

export type HotkeyCheck =
  | { ok: true; accelerator: string }
  | { ok: false; message: string };

export type Modifier = "Control" | "Option" | "Shift" | "Command";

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

// "Command" is the Windows key there, and the main modifier is Control.
const WINDOWS_MODIFIER_NAMES: Record<string, Modifier> = {
  ...MODIFIER_NAMES,
  cmdorctrl: "Control",
  commandorcontrol: "Control",
  win: "Command",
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
const MACOS_RESERVED: Record<string, string> = {
  "Command+Space": SPOTLIGHT,
  "Control+Option+Space": INPUT_SOURCES,
  "Control+Space": INPUT_SOURCES,
  "Option+Command+Space": SPOTLIGHT,
};

const WINDOW_MENU =
  "That shortcut opens the menu of the current window. Choose another.";
const WINDOW_SWITCHER = "That shortcut switches windows. Choose another.";
const START_MENU = "That shortcut opens the Start menu. Choose another.";
const TASK_MANAGER = "That shortcut opens Task Manager. Choose another.";
const CLOSE_WINDOW = "That shortcut closes the current window. Choose another.";
const DEBUGGER = "Windows keeps F12 for debuggers. Choose another.";
const WINDOWS_KEY =
  "Windows keeps shortcuts with the Windows key for itself. Use Ctrl or Alt.";

const WINDOWS_RESERVED: Record<string, string> = {
  "Control+Escape": START_MENU,
  "Control+Option+Tab": WINDOW_SWITCHER,
  "Control+Shift+Escape": TASK_MANAGER,
  F12: DEBUGGER,
  "Option+Escape": WINDOW_SWITCHER,
  "Option+F4": CLOSE_WINDOW,
  "Option+Shift+Escape": WINDOW_SWITCHER,
  "Option+Shift+Tab": WINDOW_SWITCHER,
  "Option+Space": WINDOW_MENU,
  "Option+Tab": WINDOW_SWITCHER,
};

export const UNREADABLE_HOTKEY_MESSAGE =
  "That isn’t a shortcut Conch can read.";
export const UNKNOWN_KEY_MESSAGE =
  "Conch can’t use that key. Try a letter, a number, Space or an F-key.";
const acceleratorSchema = z.string().trim().min(1).max(64);

const keyName = (key: string): string => {
  const lower = key.toLowerCase();
  return KEY_NAMES[lower] ?? lower.toUpperCase();
};

export interface Chord {
  key: string;
  modifiers: readonly Modifier[];
}

type ChordReading = { ok: true; chord: Chord } | { ok: false; message: string };

const unreadable = (message: string) => ({ message, ok: false }) as const;

export const readChord = (
  input: unknown,
  platform: NodeJS.Platform = process.platform
): ChordReading => {
  const parsed = acceleratorSchema.safeParse(input);
  if (!parsed.success) {
    return unreadable(UNREADABLE_HOTKEY_MESSAGE);
  }
  const parts = parsed.data.split("+").map((part) => part.trim());
  const key = parts.at(-1);
  if (!key || parts.some((part) => part.length === 0)) {
    return unreadable(UNREADABLE_HOTKEY_MESSAGE);
  }
  const names = platform === "win32" ? WINDOWS_MODIFIER_NAMES : MODIFIER_NAMES;
  const modifiers = new Set<Modifier>();
  for (const name of parts.slice(0, -1)) {
    const modifier = names[name.toLowerCase()];
    if (!modifier) {
      return unreadable(UNREADABLE_HOTKEY_MESSAGE);
    }
    modifiers.add(modifier);
  }
  if (!isKnownKey(key)) {
    return unreadable(UNKNOWN_KEY_MESSAGE);
  }
  return {
    chord: {
      key: keyName(key),
      modifiers: MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)),
    },
    ok: true,
  };
};

const reservedMessage = (
  { modifiers }: Chord,
  accelerator: string,
  platform: NodeJS.Platform
): string | undefined => {
  if (platform !== "win32") {
    return MACOS_RESERVED[accelerator];
  }
  return modifiers.includes("Command")
    ? WINDOWS_KEY
    : WINDOWS_RESERVED[accelerator];
};

// Returns the shortcut in one spelling, so the same chord is never stored
// two ways.
export const checkLauncherHotkey = (
  input: unknown,
  platform: NodeJS.Platform = process.platform
): HotkeyCheck => {
  const reading = readChord(input, platform);
  if (!reading.ok) {
    return reading;
  }
  const { chord } = reading;
  const typingSafe = chord.modifiers.some((modifier) => modifier !== "Shift");
  if (!(typingSafe || isFunctionKey(chord.key))) {
    return { message: platformWords(platform).hotkeyNeedsModifier, ok: false };
  }
  const accelerator = [...chord.modifiers, chord.key].join("+");
  const reserved = reservedMessage(chord, accelerator, platform);
  return reserved
    ? { message: reserved, ok: false }
    : { accelerator, ok: true };
};
