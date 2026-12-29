export class CryptoError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "CryptoError";
    this.code = code;
  }
}

const KEY_UNAVAILABLE_CODES: ReadonlySet<string> = new Set([
  "KEY_FORMAT_UNSUPPORTED",
  "KEY_LOCKED",
  "KEY_PROTECTION_UNAVAILABLE",
  "KEY_UNPROTECT_FAILED",
]);

// The key exists but can't be opened now, so data that fails to decrypt is not
// corrupt and must stay where it is.
export const isKeyUnavailable = (error: unknown): boolean =>
  error instanceof CryptoError && KEY_UNAVAILABLE_CODES.has(error.code);
