import type { LoginItemStatus, SetLauncherHotkeyResult } from "@conch/rpc";

import { DEFAULT_LAUNCHER_HOTKEY } from "@conch/rpc";

import type { EmitMessage } from "@/lib/browser-ipc-stub";

import { matchesAccelerator } from "@/lib/accelerator";

const HOTKEY_KEY = "conch-launcher-hotkey";
const LOGIN_ITEM_KEY = "conch-login-item";

const readHotkey = (): string =>
  localStorage.getItem(HOTKEY_KEY) ?? DEFAULT_LAUNCHER_HOTKEY;

const readLoginItem = (): LoginItemStatus =>
  localStorage.getItem(LOGIN_ITEM_KEY) === "enabled" ? "enabled" : "disabled";

// Bun's rules stay in bun; the browser build takes any recorded chord.
export const createHotkeyEmulator = (emit: EmitMessage) => {
  const state = { paused: false };
  return {
    getLauncherHotkey: readHotkey,
    getLoginItem: readLoginItem,
    matches: (event: KeyboardEvent): boolean =>
      !state.paused && matchesAccelerator(event, readHotkey()),
    pauseLauncherHotkey: ({ paused }: { paused: boolean }) => {
      state.paused = paused;
    },
    setLauncherHotkey: ({
      accelerator,
    }: {
      accelerator: string;
    }): SetLauncherHotkeyResult => {
      localStorage.setItem(HOTKEY_KEY, accelerator);
      emit("launcherHotkeyChanged", { accelerator });
      return { accelerator, ok: true };
    },
    setLoginItem: ({ enabled }: { enabled: boolean }): LoginItemStatus => {
      localStorage.setItem(LOGIN_ITEM_KEY, enabled ? "enabled" : "disabled");
      return readLoginItem();
    },
  };
};
