import type * as NodeOs from "node:os";

import { mkdtempSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { KeyProtector } from "./key-file.ts";

const TMP_HOME = mkdtempSync(path.join(os.tmpdir(), "conch-core-key-file-"));

vi.mock<typeof NodeOs>(import("node:os"), async () => {
  const actual = await vi.importActual<typeof NodeOs>("node:os");
  return {
    ...actual,
    default: { ...actual, homedir: () => TMP_HOME },
    homedir: () => TMP_HOME,
  };
});

const {
  decryptLine,
  encryptLine,
  resetCryptoCache,
  setKeyProtectorLoader,
  setLegacyKeyLoader,
} = await import("./crypto.ts");
const { b64decode, b64encode } = await import("./base64.ts");
const { boardsPath, keyPath, mcpSettingsPath } = await import("./paths.ts");
const { readRecords } = await import("./records.ts");
const { readMcpSettings } = await import("./mcp-store.ts");
const { appConfigDir } = await import("./test-utils.ts");

const PREFIX = "conch-key:v1:dpapi:";
const MASK = 90;
const PLAIN_KEY = b64encode(Uint8Array.from({ length: 32 }, (_, i) => i));

const masked = (bytes: Uint8Array): Uint8Array =>
  // oxlint-disable-next-line no-bitwise -- a reversible stand-in for DPAPI
  Uint8Array.from(bytes, (byte) => byte ^ MASK);

const account = (): KeyProtector => ({
  protect: (plain) => new Uint8Array([1, ...masked(plain)]),
  unprotect: (sealed) => masked(sealed.subarray(1)),
});

// oxlint-disable-next-line require-await -- placeholder loader for tests
const noLegacyKey = async (): Promise<string | null> => null;

const alter = (bytes: Uint8Array): Uint8Array =>
  bytes.map((byte, index) => (index === 0 ? byte + 1 : byte));

const refuse = (): never => {
  throw new Error("refused");
};

const useProtector = (protector: KeyProtector | null): void => {
  resetCryptoCache();
  setKeyProtectorLoader(vi.fn().mockResolvedValue(protector));
};

const readKey = (): Promise<string> => fs.readFile(keyPath(), "utf8");

const writeKey = async (content: string): Promise<void> => {
  await fs.mkdir(path.dirname(keyPath()), { recursive: true });
  await fs.writeFile(keyPath(), content);
};

const removeAppData = (): Promise<void> =>
  fs.rm(appConfigDir(TMP_HOME), { force: true, recursive: true });

describe("key file with a protector", () => {
  beforeEach(async () => {
    await removeAppData();
    setLegacyKeyLoader(noLegacyKey);
    useProtector(account());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setKeyProtectorLoader(null);
  });

  afterAll(async () => {
    await fs.rm(TMP_HOME, { force: true, recursive: true });
  });

  it("saves a new key protected, with a digest, and opens it again", async () => {
    const line = await encryptLine("secret");
    const content = await readKey();
    expect(content.startsWith(PREFIX)).toBeTruthy();
    const sealed = b64decode(content.slice(PREFIX.length));
    expect(account().unprotect(sealed)).toHaveLength(64);

    useProtector(account());
    await expect(decryptLine(line)).resolves.toBe("secret");
    await expect(readKey()).resolves.toBe(content);
  });

  it("rewrites a plain key as a protected one and still reads old data", async () => {
    useProtector(null);
    await writeKey(PLAIN_KEY);
    const line = await encryptLine("from an early build");
    await expect(readKey()).resolves.toBe(PLAIN_KEY);

    useProtector(account());
    await expect(decryptLine(line)).resolves.toBe("from an early build");
    const content = await readKey();
    expect(content.startsWith(PREFIX)).toBeTruthy();
    expect(content).not.toContain(PLAIN_KEY);

    useProtector(account());
    await expect(decryptLine(line)).resolves.toBe("from an early build");
  });

  it("keeps using a plain key that can't be protected", async () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    await writeKey(PLAIN_KEY);
    useProtector({ ...account(), protect: refuse });
    await expect(encryptLine("hi")).resolves.toBeTypeOf("string");
    await expect(readKey()).resolves.toBe(PLAIN_KEY);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).not.toContain(PLAIN_KEY);
  });

  it("keeps a plain key when the protected copy does not open", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    await writeKey(PLAIN_KEY);
    useProtector({ ...account(), unprotect: () => new Uint8Array(64) });
    await expect(encryptLine("hi")).resolves.toBeTypeOf("string");
    await expect(readKey()).resolves.toBe(PLAIN_KEY);
  });

  it("never saves a new key that can't be protected", async () => {
    useProtector({ ...account(), protect: refuse });
    await expect(encryptLine("hi")).rejects.toMatchObject({
      code: "KEY_PROTECT_FAILED",
    });
    await expect(readKey()).rejects.toThrow("ENOENT");
  });

  it.each<[string, KeyProtector["unprotect"]]>([
    ["is refused", refuse],
    ["comes back altered", (sealed) => alter(masked(sealed.subarray(1)))],
    ["comes back empty", () => new Uint8Array()],
  ])("keeps a key that %s and reports it", async (_label, unprotect) => {
    await encryptLine("secret");
    const content = await readKey();
    useProtector({ ...account(), unprotect });
    await expect(encryptLine("again")).rejects.toMatchObject({
      code: "KEY_UNPROTECT_FAILED",
      message:
        "Windows could not unlock the encryption key. Only the Windows account that created it, on this computer, can.",
      name: "CryptoError",
    });
    await expect(readKey()).resolves.toBe(content);
  });

  it.each([
    ["KEY_UNPROTECT_FAILED", `${PREFIX}@@@`],
    ["KEY_UNPROTECT_FAILED", PREFIX],
    ["KEY_FORMAT_UNSUPPORTED", "conch-key:v2:tpm:AAAA"],
    ["BASE64_DECODE_FAILED", "@@@"],
    ["INVALID_KEY_LEN", "AAAA"],
    ["INVALID_KEY_LEN", ""],
  ])("answers %s for %j and leaves the file alone", async (code, content) => {
    await writeKey(content);
    await expect(encryptLine("hi")).rejects.toMatchObject({ code });
    await expect(readKey()).resolves.toBe(content);
  });

  it("reports missing data protection without touching the key", async () => {
    await encryptLine("secret");
    const content = await readKey();
    resetCryptoCache();
    setKeyProtectorLoader(vi.fn().mockRejectedValue(new Error("no crypt32")));
    await expect(encryptLine("again")).rejects.toMatchObject({
      code: "KEY_PROTECTION_UNAVAILABLE",
    });
    await expect(readKey()).resolves.toBe(content);
  });

  it("does not set records or MCP settings aside while the key is unavailable", async () => {
    const boards = await encryptLine(JSON.stringify([{ id: "b1" }]));
    await fs.writeFile(boardsPath(), boards);
    await fs.writeFile(mcpSettingsPath(), boards);
    useProtector({ ...account(), unprotect: refuse });

    const locked = { code: "KEY_UNPROTECT_FAILED" };
    await expect(readRecords(boardsPath())).rejects.toMatchObject(locked);
    await expect(readMcpSettings(() => null)).rejects.toMatchObject(locked);

    await expect(fs.readFile(boardsPath(), "utf8")).resolves.toBe(boards);
    await expect(fs.readFile(mcpSettingsPath(), "utf8")).resolves.toBe(boards);
    useProtector(account());
    await expect(readRecords(boardsPath())).resolves.toStrictEqual([
      { id: "b1" },
    ]);
  });
});

describe("key file without a protector", () => {
  beforeEach(async () => {
    await removeAppData();
    setLegacyKeyLoader(noLegacyKey);
    useProtector(null);
  });

  afterEach(() => {
    setKeyProtectorLoader(null);
  });

  it("holds the bare base64 key", async () => {
    await encryptLine("hi");
    const content = await readKey();
    expect(content).toMatch(/^[A-Za-z0-9+/]{43}=$/u);
    expect(b64decode(content)).toHaveLength(32);
  });

  it("refuses a protected key copied from Windows and keeps it", async () => {
    await writeKey(`${PREFIX}AAAA`);
    await expect(encryptLine("hi")).rejects.toMatchObject({
      code: "BASE64_DECODE_FAILED",
    });
    await expect(readKey()).resolves.toBe(`${PREFIX}AAAA`);
  });
});
