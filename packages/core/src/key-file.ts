import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { b64decode, b64encode } from "./base64.ts";
import { CryptoError } from "./crypto-error.ts";
import { retryWhileLocked } from "./fs-utils.ts";
import { keyPath } from "./paths.ts";

export const KEY_LEN = 32;
const KEY_FILE_MODE = 0o600;
const KEY_DIR_MODE = 0o700;

// ":" and "-" never occur in base64, so a protected file can't pass for a plain
// one, nor the reverse.
const PROTECTED_PREFIX = "conch-key:";
const DPAPI_V1_PREFIX = `${PROTECTED_PREFIX}v1:dpapi:`;

export interface KeyProtector {
  protect(plain: Uint8Array): Uint8Array;
  unprotect(sealed: Uint8Array): Uint8Array;
}

const digestOf = (raw: Uint8Array): Uint8Array =>
  createHash("sha256").update(raw).digest();

const unprotectFailed = (): CryptoError =>
  new CryptoError(
    "KEY_UNPROTECT_FAILED",
    "Windows could not unlock the encryption key. Only the Windows account that created it, on this computer, can."
  );

// CryptUnprotectData can succeed with corrupted output, so the digest travels
// with the key.
const openPayload = (sealed: Uint8Array, protector: KeyProtector) => {
  let payload: Uint8Array;
  try {
    payload = protector.unprotect(sealed);
  } catch {
    throw unprotectFailed();
  }
  try {
    const raw = Uint8Array.from(payload.subarray(0, KEY_LEN));
    if (Buffer.compare(payload.subarray(KEY_LEN), digestOf(raw)) !== 0) {
      raw.fill(0);
      throw unprotectFailed();
    }
    return raw;
  } finally {
    payload.fill(0);
  }
};

const sealPayload = (raw: Uint8Array, protector: KeyProtector): Uint8Array => {
  const digest = digestOf(raw);
  const payload = new Uint8Array(raw.length + digest.length);
  payload.set(raw);
  payload.set(digest, raw.length);
  try {
    return protector.protect(payload);
  } catch {
    throw new CryptoError(
      "KEY_PROTECT_FAILED",
      "Windows could not protect the encryption key, so it was not saved."
    );
  } finally {
    payload.fill(0);
  }
};

const decodeBase64 = (encoded: string): Uint8Array => {
  try {
    return b64decode(encoded);
  } catch {
    throw new CryptoError(
      "BASE64_DECODE_FAILED",
      "key file base64 decode failed"
    );
  }
};

const openProtected = (
  content: string,
  protector: KeyProtector
): Uint8Array => {
  if (!content.startsWith(DPAPI_V1_PREFIX)) {
    throw new CryptoError(
      "KEY_FORMAT_UNSUPPORTED",
      "The encryption key was saved by a newer version of Conch."
    );
  }
  let sealed: Uint8Array;
  try {
    sealed = b64decode(content.slice(DPAPI_V1_PREFIX.length));
  } catch {
    throw unprotectFailed();
  }
  return openPayload(sealed, protector);
};

// The sealed key is opened again before it can replace a key that still works.
const encodeKey = (raw: Uint8Array, protector: KeyProtector | null): string => {
  if (!protector) {
    return b64encode(raw);
  }
  const sealed = sealPayload(raw, protector);
  openPayload(sealed, protector).fill(0);
  return `${DPAPI_V1_PREFIX}${b64encode(sealed)}`;
};

export const writeKeyFile = async (
  raw: Uint8Array,
  protector: KeyProtector | null
): Promise<void> => {
  const content = encodeKey(raw, protector);
  const file = keyPath();
  await fs.mkdir(path.dirname(file), { mode: KEY_DIR_MODE, recursive: true });
  const tmp = `${file}.tmp`;
  const handle = await fs.open(tmp, "w", KEY_FILE_MODE);
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await retryWhileLocked(() => fs.rename(tmp, file));
};

const readContent = async (
  protector: KeyProtector | null
): Promise<string | null> => {
  try {
    const content = await retryWhileLocked(() =>
      fs.readFile(keyPath(), "utf8")
    );
    return content.trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw new CryptoError(
      protector ? "KEY_LOCKED" : "KEY_READ_FAILED",
      `failed to read key file: ${(error as Error).message}`
    );
  }
};

// Failing to protect a plain key leaves it readable, so the next launch tries
// again instead of locking the user out.
const protectPlainKey = async (
  raw: Uint8Array,
  protector: KeyProtector
): Promise<void> => {
  try {
    await writeKeyFile(raw, protector);
  } catch (error) {
    console.warn(
      `[crypto] the key file is not protected yet: ${String(error)}`
    );
  }
};

export const readKeyFile = async (
  protector: KeyProtector | null
): Promise<Uint8Array | null> => {
  const content = await readContent(protector);
  if (content === null) {
    return null;
  }
  if (!protector) {
    return decodeBase64(content);
  }
  if (content.startsWith(PROTECTED_PREFIX)) {
    return openProtected(content, protector);
  }
  const raw = decodeBase64(content);
  if (raw.length === KEY_LEN) {
    await protectPlainKey(raw, protector);
  }
  return raw;
};
