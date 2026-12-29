import { dlopen, FFIType } from "bun:ffi";

import type { InstancePort, SingleInstance } from "./single-instance.ts";

import { createSingleInstance } from "./single-instance.ts";
import { wideString } from "./wide-string.ts";

const WAIT_OBJECT_0 = 0;
// The last owner ended without releasing; the lock is ours now.
const WAIT_ABANDONED = 0x80;
// ASFW_ANY
const ANY_PROCESS = 2 ** 32 - 1;

const openPort = (name: string): InstancePort => {
  const kernel32 = dlopen("kernel32.dll", {
    CreateEventW: {
      args: [FFIType.ptr, FFIType.i32, FFIType.i32, FFIType.ptr],
      returns: FFIType.u64,
    },
    CreateMutexW: {
      args: [FFIType.ptr, FFIType.i32, FFIType.ptr],
      returns: FFIType.u64,
    },
    SetEvent: { args: [FFIType.u64], returns: FFIType.i32 },
    WaitForSingleObject: {
      args: [FFIType.u64, FFIType.u32],
      returns: FFIType.u32,
    },
  });
  const user32 = dlopen("user32.dll", {
    AllowSetForegroundWindow: { args: [FFIType.u32], returns: FFIType.i32 },
  });
  const { symbols } = kernel32;
  const lock = symbols.CreateMutexW(
    null,
    0,
    wideString(`Local\\${name}.running`)
  );
  // Auto-reset: one successful wait consumes the ring.
  const bell = symbols.CreateEventW(
    null,
    0,
    0,
    wideString(`Local\\${name}.show`)
  );
  if (!(lock && bell)) {
    throw new Error("Windows refused the lock");
  }
  return {
    rang: () => symbols.WaitForSingleObject(bell, 0) === WAIT_OBJECT_0,
    ring: () => {
      user32.symbols.AllowSetForegroundWindow(ANY_PROCESS);
      symbols.SetEvent(bell);
    },
    tryLock: () => {
      const result = symbols.WaitForSingleObject(lock, 0);
      return result === WAIT_OBJECT_0 || result === WAIT_ABANDONED;
    },
  };
};

export const openSingleInstance = (name: string): SingleInstance | null => {
  if (process.platform !== "win32") {
    return null;
  }
  try {
    return createSingleInstance({
      port: openPort(name),
      setInterval,
      sleep: (ms) => Bun.sleep(ms),
    });
  } catch (error) {
    console.error(`[launch] cannot tell copies apart: ${String(error)}`);
    return null;
  }
};
