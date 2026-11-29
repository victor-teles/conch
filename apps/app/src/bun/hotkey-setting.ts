import type { SetLauncherHotkeyResult } from "@conch/rpc";

import { z } from "zod";

import type { HotkeyChange } from "./launcher-hotkey.ts";

import { checkLauncherHotkey } from "./hotkey-rules.ts";

export interface HotkeyOwner {
  hotkeyAccelerator(): string;
  changeHotkey(accelerator: string): HotkeyChange;
  pauseHotkey(paused: boolean): void;
}

interface HotkeySettingDeps {
  owner: () => HotkeyOwner | null;
  write: (accelerator: string) => Promise<void>;
  announce: (accelerator: string) => void;
}

export const NOT_READY_MESSAGE =
  "The launcher isn’t ready yet. Try again in a moment.";
export const NOT_SAVED_MESSAGE =
  "Conch couldn’t save the shortcut, so it kept the old one.";

// Registered first, saved second: a shortcut that never worked is never
// written, and one that can't be saved is undone.
export const createHotkeySetting = ({
  owner,
  write,
  announce,
}: HotkeySettingDeps) => ({
  pause: (paused: unknown): void => {
    owner()?.pauseHotkey(z.boolean().parse(paused));
  },
  set: async (accelerator: unknown): Promise<SetLauncherHotkeyResult> => {
    const check = checkLauncherHotkey(accelerator);
    if (!check.ok) {
      return check;
    }
    const launcher = owner();
    if (!launcher) {
      return { message: NOT_READY_MESSAGE, ok: false };
    }
    const previous = launcher.hotkeyAccelerator();
    const change = launcher.changeHotkey(check.accelerator);
    if (!change.ok) {
      return change;
    }
    try {
      await write(check.accelerator);
    } catch (error) {
      console.error(`[hotkey] could not save ${check.accelerator}`, error);
      launcher.changeHotkey(previous);
      return { message: NOT_SAVED_MESSAGE, ok: false };
    }
    console.info(`[hotkey] now ${check.accelerator}: ${change.registration}`);
    announce(check.accelerator);
    return { accelerator: check.accelerator, ok: true };
  },
});
