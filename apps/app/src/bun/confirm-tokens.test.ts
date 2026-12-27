import { ACTION_TOKEN_TTL_MS } from "@conch/rpc";
import { describe, expect, it } from "vitest";

import { createConfirmTokens } from "./confirm-tokens.ts";

const setup = () => {
  let time = 0;
  let issued = 0;
  const tokens = createConfirmTokens<string>({
    newToken: () => {
      issued += 1;
      return `t${issued}`;
    },
    now: () => new Date(time),
  });
  return {
    advance: (ms: number) => {
      time += ms;
    },
    tokens,
  };
};

describe("confirm tokens", () => {
  it("hands a value out once", () => {
    const { tokens } = setup();
    const { token } = tokens.issue("save");
    expect(tokens.owns(token)).toBeTruthy();
    expect(tokens.take(token)).toBe("save");
    expect(tokens.owns(token)).toBeFalsy();
    expect(() => tokens.take(token)).toThrow("This confirmation expired.");
  });

  it("expires, and forgets the expired ones on the next issue", () => {
    const { advance, tokens } = setup();
    const { expiresAt, token } = tokens.issue("save");
    expect(expiresAt).toBe(new Date(ACTION_TOKEN_TTL_MS).toISOString());
    advance(ACTION_TOKEN_TTL_MS);
    expect(() => tokens.take(token)).toThrow("This confirmation expired.");
    const old = tokens.issue("old");
    advance(ACTION_TOKEN_TTL_MS);
    tokens.issue("new");
    expect(tokens.owns(old.token)).toBeFalsy();
  });

  it("forgets a discarded token", () => {
    const { tokens } = setup();
    const { token } = tokens.issue("save");
    tokens.discard(token);
    expect(tokens.owns(token)).toBeFalsy();
    expect(tokens.owns(7)).toBeFalsy();
  });
});
