import type * as BunFfi from "bun:ffi";

import { beforeEach, describe, expect, it, vi } from "vitest";

const BLOB_POINTER_OFFSET = 8;
const UI_FORBIDDEN = 0x1;

const native = vi.hoisted(() => ({
  freed: [] as bigint[],
  libraries: [] as string[],
  memory: new Map<bigint, ArrayBuffer>(),
  transform: vi.fn(),
}));

vi.mock<typeof BunFfi>(
  import("bun:ffi"),
  () =>
    ({
      FFIType: {},
      dlopen: (library: string) => {
        native.libraries.push(library);
        return {
          symbols: {
            CryptProtectData: native.transform,
            CryptUnprotectData: native.transform,
            LocalFree: (address: bigint) => {
              native.freed.push(address);
              return 0n;
            },
          },
        };
      },
      ptr: () => 4096,
      toArrayBuffer: (address: bigint) => native.memory.get(address),
    }) as unknown as typeof BunFfi
);

vi.unmock("./dpapi.ts");

const { createDpapiProtector } = await import("./dpapi.ts");

const ADDRESS = 140_733_500_000_000n;

const answerWith =
  (bytes: number[]) =>
  (...args: unknown[]): number => {
    native.memory.set(ADDRESS, new Uint8Array(bytes).buffer);
    const output = args.at(-1) as Buffer;
    output.writeUInt32LE(bytes.length, 0);
    output.writeBigUInt64LE(ADDRESS, BLOB_POINTER_OFFSET);
    return 1;
  };

const memoryAt = (address: bigint): Uint8Array =>
  new Uint8Array(native.memory.get(address) ?? []);

const firstCall = (): unknown[] => native.transform.mock.calls[0] ?? [];

describe("createDpapiProtector", () => {
  beforeEach(() => {
    native.freed.length = 0;
    native.libraries.length = 0;
    native.memory.clear();
    native.transform.mockReset();
  });

  it("loads the libraries by their full path", async () => {
    await createDpapiProtector();
    expect(native.libraries).toHaveLength(2);
    for (const library of native.libraries) {
      expect(library).toMatch(/^[A-Z]:\\.+\\System32\\\w+\.dll$/iu);
    }
  });

  it("asks for the current account's protection and never for a prompt", async () => {
    native.transform.mockImplementation(answerWith([9, 8, 7]));
    const protector = await createDpapiProtector();
    expect(protector.protect(new Uint8Array(32))).toStrictEqual(
      new Uint8Array([9, 8, 7])
    );
    const [input, ...rest] = firstCall();
    expect((input as Buffer).readUInt32LE(0)).toBe(32);
    expect((input as Buffer).readBigUInt64LE(BLOB_POINTER_OFFSET)).toBe(4096n);
    expect(rest.slice(0, 5)).toStrictEqual([
      null,
      null,
      null,
      null,
      UI_FORBIDDEN,
    ]);
  });

  it("clears and frees the memory Windows returned", async () => {
    native.transform.mockImplementation(answerWith([1, 2, 3]));
    const protector = await createDpapiProtector();
    expect(protector.unprotect(new Uint8Array(4))).toStrictEqual(
      new Uint8Array([1, 2, 3])
    );
    expect(memoryAt(ADDRESS)).toStrictEqual(new Uint8Array(3));
    expect(native.freed).toStrictEqual([ADDRESS]);
  });

  it("throws and frees nothing when Windows refuses", async () => {
    native.transform.mockReturnValue(0);
    const protector = await createDpapiProtector();
    expect(() => protector.unprotect(new Uint8Array(4))).toThrow(
      "CryptUnprotectData failed"
    );
    expect(native.freed).toHaveLength(0);
  });
});
