import type { Pointer } from "bun:ffi";

import { dlopen, FFIType } from "bun:ffi";

const LIBSYSTEM = "/usr/lib/libSystem.B.dylib";
const RTLD_DEFAULT = -2n;

const openLibSystem = () =>
  dlopen(LIBSYSTEM, {
    dlsym: { args: [FFIType.i64, FFIType.ptr], returns: FFIType.ptr },
  });

// Opened on first use: this file is imported on every platform, and a failed
// dlopen while modules load stops the whole app.
let libc: ReturnType<typeof openLibSystem> | null = null;

export const cString = (value: string): Buffer => Buffer.from(`${value}\0`);

// Data symbols (CF constants, objc_msgSend) need their address, which
// bun:ffi's dlopen does not expose.
export const symbolAddress = (name: string): Pointer => {
  libc ??= openLibSystem();
  const address = libc.symbols.dlsym(RTLD_DEFAULT, cString(name));
  if (!address || typeof address === "bigint") {
    throw new Error(`missing symbol ${name}`);
  }
  return address;
};
