import { DbError } from "@conch/core";
import { ACTION_TOKEN_TTL_MS } from "@conch/rpc";

export interface ConfirmTokensDeps {
  newToken(): string;
  now(): Date;
}

export const confirmationExpired = (): DbError =>
  new DbError(
    "TOKEN_EXPIRED",
    "This confirmation expired. Review your changes again."
  );

// What a confirm sheet may run: once, and only for a short while.
export const createConfirmTokens = <T>(deps: ConfirmTokensDeps) => {
  const issued = new Map<string, { expiresAt: number; value: T }>();

  const prune = (): void => {
    const now = deps.now().getTime();
    for (const [token, { expiresAt }] of issued) {
      if (expiresAt <= now) {
        issued.delete(token);
      }
    }
  };

  return {
    discard(token: unknown): void {
      issued.delete(String(token));
    },
    issue(value: T): { token: string; expiresAt: string } {
      prune();
      const token = deps.newToken();
      const expiresAt = deps.now().getTime() + ACTION_TOKEN_TTL_MS;
      issued.set(token, { expiresAt, value });
      return { expiresAt: new Date(expiresAt).toISOString(), token };
    },
    owns: (token: unknown): token is string =>
      typeof token === "string" && issued.has(token),
    take(token: string): T {
      const entry = issued.get(token);
      issued.delete(token);
      if (!entry || deps.now().getTime() >= entry.expiresAt) {
        throw confirmationExpired();
      }
      return entry.value;
    },
  };
};
