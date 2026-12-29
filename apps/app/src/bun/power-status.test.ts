import { describe, expect, it } from "vitest";

import { windowsPowerSource } from "./power-status.ts";

describe("windowsPowerSource", () => {
  it.each([
    [0, "battery"],
    [1, "ac"],
    [255, "ac"],
  ])("reads ACLineStatus %i as %s", (line, source) => {
    expect(windowsPowerSource(Uint8Array.of(line, 8, 60, 0))).toBe(source);
  });
});
