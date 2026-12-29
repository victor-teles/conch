import { dlopen, FFIType, ptr } from "bun:ffi";

import type { PowerSource } from "./watch-policy.ts";

import { POWER_STATUS_BYTES, windowsPowerSource } from "./power-status.ts";

const IOKIT = "/System/Library/Frameworks/IOKit.framework/IOKit";
// kIOPSTimeRemainingUnlimited: the Mac is drawing from an external source.
const UNLIMITED = -2;

type PowerProbe = () => PowerSource;

const openMacProbe = (): PowerProbe => {
  const iokit = dlopen(IOKIT, {
    IOPSGetTimeRemainingEstimate: { args: [], returns: FFIType.f64 },
  });
  return () =>
    iokit.symbols.IOPSGetTimeRemainingEstimate() === UNLIMITED
      ? "ac"
      : "battery";
};

const openWindowsProbe = (): PowerProbe => {
  const kernel32 = dlopen("kernel32.dll", {
    GetSystemPowerStatus: { args: [FFIType.ptr], returns: FFIType.i32 },
  });
  return () => {
    const status = new Uint8Array(POWER_STATUS_BYTES);
    const isKnown = kernel32.symbols.GetSystemPowerStatus(ptr(status)) !== 0;
    return isKnown ? windowsPowerSource(status) : "ac";
  };
};

export const createPowerProbe = (): PowerProbe | null => {
  try {
    switch (process.platform) {
      case "darwin": {
        return openMacProbe();
      }
      case "win32": {
        return openWindowsProbe();
      }
      default: {
        return null;
      }
    }
  } catch (error) {
    console.error(`[power] unavailable: ${String(error)}`);
    return null;
  }
};
