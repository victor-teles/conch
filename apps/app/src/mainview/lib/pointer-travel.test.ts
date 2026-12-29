import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getPlatform, setPlatform } from "./platform";
import { forgetRestingPointer, isPointerTravel } from "./pointer-travel";

const hostPlatform = getPlatform();

describe("isPointerTravel", () => {
  beforeEach(() => {
    setPlatform("mac");
  });

  afterEach(() => {
    setPlatform(hostPlatform);
  });

  it("counts the first move and every move to a new point", () => {
    expect(isPointerTravel({ screenX: 10, screenY: 20 })).toBeTruthy();
    expect(isPointerTravel({ screenX: 11, screenY: 20 })).toBeTruthy();
    expect(isPointerTravel({ screenX: 11, screenY: 24 })).toBeTruthy();
  });

  it("ignores a move replayed at the same point, as after a scroll", () => {
    expect(isPointerTravel({ screenX: 300, screenY: 400 })).toBeTruthy();
    expect(isPointerTravel({ screenX: 300, screenY: 400 })).toBeFalsy();
    expect(isPointerTravel({ screenX: 300, screenY: 400 })).toBeFalsy();
  });

  it("ignores the move Windows sends to a window that opens under it", () => {
    setPlatform("windows");
    forgetRestingPointer();
    expect(isPointerTravel({ screenX: 50, screenY: 60 })).toBeFalsy();
    expect(isPointerTravel({ screenX: 50, screenY: 60 })).toBeFalsy();
    expect(isPointerTravel({ screenX: 52, screenY: 60 })).toBeTruthy();
    forgetRestingPointer();
    expect(isPointerTravel({ screenX: 90, screenY: 95 })).toBeFalsy();
  });

  it("remembers the last point across a hide on macOS", () => {
    expect(isPointerTravel({ screenX: 70, screenY: 80 })).toBeTruthy();
    forgetRestingPointer();
    expect(isPointerTravel({ screenX: 70, screenY: 80 })).toBeFalsy();
    expect(isPointerTravel({ screenX: 71, screenY: 80 })).toBeTruthy();
  });
});
