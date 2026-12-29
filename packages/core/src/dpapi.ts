// Packages that import @conch/core don't all load these types.
/// <reference types="bun" />
import type { KeyProtector } from "./key-file.ts";

import { windowsSystemFile } from "./windows-paths.ts";

const CRYPTPROTECT_UI_FORBIDDEN = 0x1;

// DATA_BLOB on x64: DWORD cbData, 4 bytes of padding, BYTE *pbData.
const BLOB_SIZE = 16;
const BLOB_POINTER_OFFSET = 8;

export const createDpapiProtector = async (): Promise<KeyProtector> => {
  const { dlopen, FFIType, ptr, toArrayBuffer } = await import("bun:ffi");

  // (in, description, entropy, reserved, prompt, flags, out) → BOOL
  const transform = {
    args: [
      FFIType.ptr,
      FFIType.ptr,
      FFIType.ptr,
      FFIType.ptr,
      FFIType.ptr,
      FFIType.u32,
      FFIType.ptr,
    ],
    returns: FFIType.i32,
  } as const;
  const crypt32 = dlopen(windowsSystemFile("crypt32.dll"), {
    CryptProtectData: transform,
    CryptUnprotectData: transform,
  });
  const kernel32 = dlopen(windowsSystemFile("kernel32.dll"), {
    LocalFree: { args: [FFIType.u64], returns: FFIType.u64 },
  });

  const blobOf = (data: Uint8Array): Buffer => {
    const blob = Buffer.alloc(BLOB_SIZE);
    blob.writeUInt32LE(data.byteLength, 0);
    blob.writeBigUInt64LE(BigInt(ptr(data)), BLOB_POINTER_OFFSET);
    return blob;
  };

  const takeOutput = (blob: Buffer): Uint8Array => {
    const address = blob.readBigUInt64LE(BLOB_POINTER_OFFSET);
    const native = new Uint8Array(
      toArrayBuffer(address, 0, blob.readUInt32LE(0))
    );
    try {
      return Uint8Array.from(native);
    } finally {
      native.fill(0);
      kernel32.symbols.LocalFree(address);
    }
  };

  const run = (
    name: "CryptProtectData" | "CryptUnprotectData",
    input: Uint8Array
  ): Uint8Array => {
    const output = Buffer.alloc(BLOB_SIZE);
    const succeeded = crypt32.symbols[name](
      blobOf(input),
      null,
      null,
      null,
      null,
      CRYPTPROTECT_UI_FORBIDDEN,
      output
    );
    if (succeeded === 0) {
      throw new Error(`${name} failed`);
    }
    return takeOutput(output);
  };

  return {
    protect: (plain) => run("CryptProtectData", plain),
    unprotect: (sealed) => run("CryptUnprotectData", sealed),
  };
};
