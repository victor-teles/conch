// Real DPAPI, so it needs Windows and bun: `bun run test:windows` in packages/core.
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { KeyProtector } from "./key-file.ts";

import { b64decode, b64encode } from "./base64.ts";
import { decryptLine, encryptLine, resetCryptoCache } from "./crypto.ts";
import { createDpapiProtector } from "./dpapi.ts";
import { keyPath } from "./paths.ts";

const PREFIX = "conch-key:v1:dpapi:";
const CRYPTO_MODULE = pathToFileURL(
  path.join(import.meta.dir, "crypto.ts")
).href;

const readKey = (): Promise<string> => fs.readFile(keyPath(), "utf8");

const inAnotherProcess = (line: string): string => {
  const script = `
    const { decryptLine } = await import(process.env.CRYPTO_MODULE);
    process.stdout.write(await decryptLine(process.env.LINE));
  `;
  const { stderr, stdout } = Bun.spawnSync([process.execPath, "-e", script], {
    env: { ...process.env, CRYPTO_MODULE, LINE: line },
  });
  return stdout.toString() || stderr.toString();
};

describe.skipIf(process.platform !== "win32")("DPAPI", () => {
  const realLocalAppData = process.env.LOCALAPPDATA;
  let tempLocalAppData: string;
  let protector: KeyProtector;

  beforeAll(async () => {
    tempLocalAppData = await fs.mkdtemp(path.join(os.tmpdir(), "conch-dpapi-"));
    process.env.LOCALAPPDATA = tempLocalAppData;
    protector = await createDpapiProtector();
  });

  beforeEach(async () => {
    resetCryptoCache();
    await fs.rm(path.dirname(keyPath()), { force: true, recursive: true });
  });

  afterAll(async () => {
    process.env.LOCALAPPDATA = realLocalAppData;
    await fs.rm(tempLocalAppData, { force: true, recursive: true });
  });

  it("round-trips bytes and never returns the plain ones", () => {
    const plain = crypto.getRandomValues(new Uint8Array(64));
    const sealed = protector.protect(plain);
    expect(sealed.length).toBeGreaterThan(plain.length);
    expect(Buffer.from(sealed).includes(Buffer.from(plain))).toBe(false);
    expect(protector.unprotect(sealed)).toEqual(plain);
  });

  it("survives many calls, so memory is freed once and with the right pointer", () => {
    const plain = crypto.getRandomValues(new Uint8Array(64));
    for (let call = 0; call < 2000; call += 1) {
      expect(protector.unprotect(protector.protect(plain))).toEqual(plain);
    }
    Bun.gc(true);
  });

  it("refuses data that DPAPI did not write", () => {
    expect(() => protector.unprotect(new Uint8Array(200))).toThrow(
      "CryptUnprotectData failed"
    );
  });

  it("keeps the app's key where this account can open it from another process", async () => {
    const line = await encryptLine("across processes");
    expect(keyPath()).toBe(path.join(tempLocalAppData, "Conch", ".key"));
    expect(await readKey()).toStartWith(PREFIX);
    expect(inAnotherProcess(line)).toBe("across processes");
  });

  it("replaces a plain key and still reads what it encrypted", async () => {
    const plainKey = b64encode(crypto.getRandomValues(new Uint8Array(32)));
    await fs.mkdir(path.dirname(keyPath()), { recursive: true });
    await fs.writeFile(keyPath(), plainKey);
    const line = await encryptLine("from an early build");
    const content = await readKey();
    expect(content).toStartWith(PREFIX);
    expect(content).not.toContain(plainKey);
    resetCryptoCache();
    expect(await decryptLine(line)).toBe("from an early build");
  });

  it("reports a damaged key and leaves it in place", async () => {
    await encryptLine("secret");
    const content = await readKey();
    const sealed = b64decode(content.slice(PREFIX.length));
    const damaged = `${PREFIX}${b64encode(sealed.subarray(0, -8))}`;
    await fs.writeFile(keyPath(), damaged);
    resetCryptoCache();
    await expect(encryptLine("again")).rejects.toMatchObject({
      code: "KEY_UNPROTECT_FAILED",
    });
    expect(await readKey()).toBe(damaged);
  });
});
