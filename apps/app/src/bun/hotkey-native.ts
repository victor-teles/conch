import { dlopen, FFIType, JSCallback } from "bun:ffi";
import { PATHS } from "electrobun/main";
import { existsSync } from "node:fs";
import path from "node:path";

import type { HotkeyCombo } from "./hotkey-combo.ts";
import type { SystemHotkey } from "./launcher-hotkey.ts";

const LIBRARY_NAME = "libconch-hotkey.dylib";

const openLibrary = (libraryPath: string) =>
  dlopen(libraryPath, {
    // (key code, Carbon modifiers, callback) → OSStatus
    conch_hotkey_register: {
      args: [FFIType.u32, FFIType.u32, FFIType.function],
      returns: FFIType.i32,
    },
    // Same arguments; registers first and keeps the old key on failure.
    conch_hotkey_replace: {
      args: [FFIType.u32, FFIType.u32, FFIType.function],
      returns: FFIType.i32,
    },
    conch_hotkey_unregister: { args: [], returns: FFIType.void },
  });

// Carbon calls back on the main thread; bun runs on a worker.
const callbackFor = (onPress: () => void) =>
  new JSCallback(onPress, { args: [], returns: "void", threadsafe: true });

export const createSystemHotkey = (): SystemHotkey | null => {
  const libraryPath = path.join(
    PATHS.RESOURCES_FOLDER,
    "app/bun",
    LIBRARY_NAME
  );
  if (process.platform !== "darwin" || !existsSync(libraryPath)) {
    return null;
  }
  try {
    const { symbols } = openLibrary(libraryPath);
    let pressed: JSCallback | null = null;
    const adopt = (next: JSCallback) => {
      pressed?.close();
      pressed = next;
    };
    const unregister = () => {
      symbols.conch_hotkey_unregister();
      pressed?.close();
      pressed = null;
    };
    return {
      register: ({ keyCode, modifiers }: HotkeyCombo, onPress) => {
        const next = callbackFor(onPress);
        const status = symbols.conch_hotkey_register(keyCode, modifiers, next);
        if (status !== 0) {
          unregister();
          next.close();
          console.error(`[hotkey] system registration failed (${status})`);
          return false;
        }
        adopt(next);
        return true;
      },
      replace: ({ keyCode, modifiers }: HotkeyCombo, onPress) => {
        const next = callbackFor(onPress);
        const status = symbols.conch_hotkey_replace(keyCode, modifiers, next);
        if (status !== 0) {
          next.close();
          console.error(`[hotkey] system replace refused (${status})`);
          return false;
        }
        adopt(next);
        return true;
      },
      unregister,
    };
  } catch (error) {
    console.error(`[hotkey] native helper unavailable: ${String(error)}`);
    return null;
  }
};
