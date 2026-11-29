import type { HotkeyCombo } from "./hotkey-combo.ts";

import { parseHotkeyCombo } from "./hotkey-combo.ts";

export interface SystemHotkey {
  register(combo: HotkeyCombo, onPress: () => void): boolean;
  // Registers the new key before releasing the old; a refusal keeps the old.
  replace(combo: HotkeyCombo, onPress: () => void): boolean;
  unregister(): void;
}

export interface MonitorHotkey {
  register(accelerator: string, onPress: () => void): boolean;
  unregister(accelerator: string): boolean;
}

export type HotkeyRegistration = "system" | "monitor" | "failed";

export type HotkeyChange =
  | { ok: true; registration: "system" | "monitor" }
  | { ok: false; message: string };

export const HOTKEY_PAUSE_MS = 30_000;

export const REFUSED_HOTKEY_MESSAGE =
  "macOS wouldn’t let Conch use that shortcut. Choose another.";

interface RegisterLauncherHotkeyOptions {
  accelerator: string;
  onPress: () => void;
  system: SystemHotkey | null;
  monitor: Pick<MonitorHotkey, "register">;
}

// The system hot key needs no Accessibility trust and swallows the keystroke.
// The event monitor is the fallback for a key the system refuses.
export const registerLauncherHotkey = ({
  accelerator,
  onPress,
  system,
  monitor,
}: RegisterLauncherHotkeyOptions): HotkeyRegistration => {
  const combo = parseHotkeyCombo(accelerator);
  if (system && combo && system.register(combo, onPress)) {
    return "system";
  }
  return monitor.register(accelerator, onPress) ? "monitor" : "failed";
};

const sameChord = (a: string, b: string): boolean => {
  const left = parseHotkeyCombo(a);
  const right = parseHotkeyCombo(b);
  if (!(left && right)) {
    return a.toLowerCase() === b.toLowerCase();
  }
  return left.keyCode === right.keyCode && left.modifiers === right.modifiers;
};

interface LauncherHotkeyOptions {
  accelerator: string;
  onPress: () => void;
  system: SystemHotkey | null;
  monitor: MonitorHotkey;
}

export interface LauncherHotkey {
  current(): { accelerator: string; registration: HotkeyRegistration };
  start(): HotkeyRegistration;
  change(accelerator: string): HotkeyChange;
  pause(paused: boolean): void;
  reregisterMonitor(): void;
}

// Every change takes the new key before it lets go of the old one, so a
// refusal anywhere leaves the previous hotkey working.
export const createLauncherHotkey = ({
  accelerator: initial,
  onPress,
  system,
  monitor,
}: LauncherHotkeyOptions): LauncherHotkey => {
  let accelerator = initial;
  let registration: HotkeyRegistration = "failed";
  let paused = false;
  let resumeTimer: ReturnType<typeof setTimeout> | null = null;

  const register = () => {
    registration = registerLauncherHotkey({
      accelerator,
      monitor,
      onPress,
      system,
    });
    return registration;
  };

  const release = () => {
    if (registration === "system") {
      system?.unregister();
    } else if (registration === "monitor") {
      monitor.unregister(accelerator);
    }
  };

  const resume = () => {
    if (!paused) {
      return;
    }
    paused = false;
    if (resumeTimer) {
      clearTimeout(resumeTimer);
      resumeTimer = null;
    }
    register();
  };

  const takeSystem = (combo: ReturnType<typeof parseHotkeyCombo>) => {
    if (!(system && combo)) {
      return false;
    }
    return registration === "system"
      ? system.replace(combo, onPress)
      : system.register(combo, onPress);
  };

  const change = (next: string): HotkeyChange => {
    resume();
    if (registration !== "failed" && sameChord(next, accelerator)) {
      accelerator = next;
      return { ok: true, registration };
    }
    if (takeSystem(parseHotkeyCombo(next))) {
      if (registration === "monitor") {
        monitor.unregister(accelerator);
      }
      accelerator = next;
      registration = "system";
      return { ok: true, registration };
    }
    if (monitor.register(next, onPress)) {
      release();
      accelerator = next;
      registration = "monitor";
      return { ok: true, registration };
    }
    return { message: REFUSED_HOTKEY_MESSAGE, ok: false };
  };

  const pause = (next: boolean) => {
    if (!next) {
      resume();
      return;
    }
    if (paused) {
      return;
    }
    release();
    paused = true;
    // A recorder that never says it finished must not cost the hotkey.
    resumeTimer = setTimeout(resume, HOTKEY_PAUSE_MS);
  };

  return {
    change,
    current: () => ({ accelerator, registration }),
    pause,
    reregisterMonitor: () => {
      if (paused || registration !== "monitor") {
        return;
      }
      monitor.unregister(accelerator);
      monitor.register(accelerator, onPress);
    },
    start: register,
  };
};
