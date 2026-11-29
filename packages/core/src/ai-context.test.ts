import { describe, expect, it } from "vitest";

import { effectiveValueHints } from "./ai-context.ts";

describe("effectiveValueHints", () => {
  it("is off by default for prod connections", () => {
    expect(effectiveValueHints({ environment: "prod" })).toBeFalsy();
  });

  it("is on by default for every other environment", () => {
    expect(effectiveValueHints({ environment: "dev" })).toBeTruthy();
    expect(effectiveValueHints({ environment: "staging" })).toBeTruthy();
    expect(effectiveValueHints({ environment: "" })).toBeTruthy();
    expect(effectiveValueHints({})).toBeTruthy();
  });

  it("follows the saved choice", () => {
    expect(
      effectiveValueHints({ environment: "prod", valueHints: true })
    ).toBeTruthy();
    expect(
      effectiveValueHints({ environment: "dev", valueHints: false })
    ).toBeFalsy();
  });
});
