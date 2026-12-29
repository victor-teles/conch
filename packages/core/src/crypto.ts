import fs from "node:fs/promises";

import type { KeyProtector } from "./key-file.ts";

import { b64decode, b64encode } from "./base64.ts";
import { CryptoError } from "./crypto-error.ts";
import { KEY_LEN, readKeyFile, writeKeyFile } from "./key-file.ts";
import { connectionsPath } from "./paths.ts";

export { CryptoError } from "./crypto-error.ts";
export type { KeyProtector } from "./key-file.ts";

const LEGACY_KEYRING_SERVICE = "oh-my-query";
const LEGACY_KEYRING_USER = "history-encryption-key";
const NONCE_LEN = 12;

let cachedKey: CryptoKey | null = null;
let initInFlight: Promise<CryptoKey> | null = null;

function importKey(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== KEY_LEN) {
    return Promise.reject(
      new CryptoError("INVALID_KEY_LEN", "invalid key length")
    );
  }
  return crypto.subtle.importKey(
    "raw",
    raw as NodeJS.BufferSource,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

type LegacyKeyLoader = () => Promise<string | null>;

let legacyKeyLoader: LegacyKeyLoader | null = null;

export function setLegacyKeyLoader(loader: LegacyKeyLoader | null): void {
  legacyKeyLoader = loader;
}

// The keyring held keys only before the key file existed, and no build for
// Windows is that old.
async function defaultLegacyKeyLoader(): Promise<string | null> {
  if (process.platform === "win32") {
    return null;
  }
  const keytar = await import("keytar");
  return keytar.getPassword(LEGACY_KEYRING_SERVICE, LEGACY_KEYRING_USER);
}

type KeyProtectorLoader = () => Promise<KeyProtector | null>;

let keyProtectorLoader: KeyProtectorLoader | null = null;

export function setKeyProtectorLoader(loader: KeyProtectorLoader | null): void {
  keyProtectorLoader = loader;
}

// File modes don't restrict access on Windows, so the key is encrypted for the
// current account there. Elsewhere it is a plain file with mode 0600.
async function defaultKeyProtectorLoader(): Promise<KeyProtector | null> {
  if (process.platform !== "win32") {
    return null;
  }
  const { createDpapiProtector } = await import("./dpapi.ts");
  return createDpapiProtector();
}

async function loadKeyProtector(): Promise<KeyProtector | null> {
  const loader = keyProtectorLoader ?? defaultKeyProtectorLoader;
  try {
    return await loader();
  } catch {
    throw new CryptoError(
      "KEY_PROTECTION_UNAVAILABLE",
      "Windows data protection is not available, so the encryption key can't be used."
    );
  }
}

async function migrateFromKeytar(): Promise<Uint8Array | null> {
  const loader = legacyKeyLoader ?? defaultLegacyKeyLoader;
  try {
    const encoded = await loader();
    if (!encoded) {
      return null;
    }
    const raw = b64decode(encoded.trim());
    if (raw.length !== KEY_LEN) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

async function hasExistingEncryptedConnections(): Promise<boolean> {
  let content: string;
  try {
    content = await fs.readFile(connectionsPath(), "utf8");
  } catch {
    return false;
  }
  const trimmed = content.trim();
  if (!trimmed) {
    return false;
  }
  return !(trimmed.startsWith("[") || trimmed.startsWith("{"));
}

async function importAndWipe(raw: Uint8Array): Promise<CryptoKey> {
  try {
    return await importKey(raw);
  } finally {
    raw.fill(0);
  }
}

async function loadOrCreateKey(): Promise<CryptoKey> {
  const protector = await loadKeyProtector();
  const existing = await readKeyFile(protector);
  if (existing) {
    return importAndWipe(existing);
  }

  const migrated = await migrateFromKeytar();
  if (migrated) {
    await writeKeyFile(migrated, protector);
    return importAndWipe(migrated);
  }

  if (await hasExistingEncryptedConnections()) {
    throw new CryptoError(
      "KEY_MISSING",
      "encryption key is missing but encrypted data exists on disk"
    );
  }

  const fresh = new Uint8Array(KEY_LEN);
  crypto.getRandomValues(fresh);
  await writeKeyFile(fresh, protector);
  return importAndWipe(fresh);
}

function getKey(): Promise<CryptoKey> {
  if (cachedKey) {
    return Promise.resolve(cachedKey);
  }
  initInFlight ??= (async () => {
    try {
      const key = await loadOrCreateKey();
      cachedKey = key;
      return key;
    } finally {
      initInFlight = null;
    }
  })();
  return initInFlight;
}

export async function encryptLine(plaintext: string): Promise<string> {
  const key = await getKey();
  const nonce = new Uint8Array(NONCE_LEN);
  crypto.getRandomValues(nonce);
  const data = new TextEncoder().encode(plaintext);
  let cipher: ArrayBuffer;
  try {
    cipher = await crypto.subtle.encrypt(
      { iv: nonce as NodeJS.BufferSource, name: "AES-GCM" },
      key,
      data as NodeJS.BufferSource
    );
  } catch {
    throw new CryptoError("ENCRYPT_FAILED", "encryption failed");
  }
  const combined = new Uint8Array(NONCE_LEN + cipher.byteLength);
  combined.set(nonce, 0);
  combined.set(new Uint8Array(cipher), NONCE_LEN);
  return b64encode(combined);
}

export async function decryptLine(encoded: string): Promise<string> {
  const key = await getKey();
  let bytes: Uint8Array;
  try {
    bytes = b64decode(encoded.trim());
  } catch {
    throw new CryptoError("BASE64_DECODE_FAILED", "base64 decode failed");
  }
  if (bytes.length <= NONCE_LEN) {
    throw new CryptoError("CIPHERTEXT_TOO_SHORT", "ciphertext too short");
  }
  const nonce = bytes.subarray(0, NONCE_LEN);
  const cipher = bytes.subarray(NONCE_LEN);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      { iv: nonce as NodeJS.BufferSource, name: "AES-GCM" },
      key,
      cipher as NodeJS.BufferSource
    );
  } catch {
    throw new CryptoError("DECRYPT_FAILED", "decryption failed");
  }
  return new TextDecoder().decode(plain);
}

export function resetCryptoCache(): void {
  cachedKey = null;
  initInFlight = null;
}
