import { dlopen, FFIType, ptr } from "bun:ffi";
import { Utils } from "electrobun/main";
import { existsSync } from "node:fs";

import type { LoginItemBinding } from "./login-item.ts";
import type { RegistryPort } from "./windows-login-item.ts";

import { readWideString, wideString } from "./wide-string.ts";
import { createWindowsLoginItem, installedApp } from "./windows-login-item.ts";

// HKEY_CURRENT_USER is 0x80000001, which winreg.h sign-extends to 64 bits.
const CURRENT_USER = 2n ** 64n - 2n ** 31n + 1n;
const REG_SZ = 1;
const RRF_RT_REG_SZ = 0x2;
const RRF_RT_REG_BINARY = 0x8;
const MAX_VALUE_BYTES = 2048;
const STARTUP_SETTINGS = "ms-settings:startupapps";

const openRegistry = (): RegistryPort => {
  const { symbols } = dlopen("advapi32.dll", {
    // (root, key, name) → Win32 error
    RegDeleteKeyValueW: {
      args: [FFIType.u64, FFIType.ptr, FFIType.ptr],
      returns: FFIType.i32,
    },
    // (root, key, name, type filter, out type, out data, in/out size)
    RegGetValueW: {
      args: [
        FFIType.u64,
        FFIType.ptr,
        FFIType.ptr,
        FFIType.u32,
        FFIType.ptr,
        FFIType.ptr,
        FFIType.ptr,
      ],
      returns: FFIType.i32,
    },
    // (root, key, name, type, data, size); creates the key when missing.
    RegSetKeyValueW: {
      args: [
        FFIType.u64,
        FFIType.ptr,
        FFIType.ptr,
        FFIType.u32,
        FFIType.ptr,
        FFIType.u32,
      ],
      returns: FFIType.i32,
    },
  });
  const read = (key: string, name: string, type: number) => {
    const data = new Uint8Array(MAX_VALUE_BYTES);
    const size = Uint32Array.of(MAX_VALUE_BYTES);
    const code = symbols.RegGetValueW(
      CURRENT_USER,
      wideString(key),
      wideString(name),
      type,
      null,
      ptr(data),
      ptr(size)
    );
    return code === 0 ? data.subarray(0, size[0]) : null;
  };
  return {
    readBytes: (key, name) => read(key, name, RRF_RT_REG_BINARY),
    readText: (key, name) => {
      const bytes = read(key, name, RRF_RT_REG_SZ);
      return bytes && readWideString(bytes);
    },
    remove: (key, name) =>
      symbols.RegDeleteKeyValueW(
        CURRENT_USER,
        wideString(key),
        wideString(name)
      ),
    writeText: (key, name, value) => {
      const data = wideString(value);
      return symbols.RegSetKeyValueW(
        CURRENT_USER,
        wideString(key),
        wideString(name),
        REG_SZ,
        data,
        data.byteLength
      );
    },
  };
};

export const openWindowsLoginItem = (): LoginItemBinding | null => {
  const app = installedApp(
    process.execPath,
    process.env.LOCALAPPDATA,
    existsSync
  );
  if (!app) {
    console.info(
      `[login-item] unavailable: ${process.execPath} is not an installed copy`
    );
    return null;
  }
  try {
    return createWindowsLoginItem(app, openRegistry(), () => {
      Utils.openExternal(STARTUP_SETTINGS);
    });
  } catch (error) {
    console.error(`[login-item] unavailable: ${String(error)}`);
    return null;
  }
};
