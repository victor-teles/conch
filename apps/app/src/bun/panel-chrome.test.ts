import { describe, expect, it } from "vitest";

import { panelTitleBarStyle, welcomeWindowSize } from "./panel-chrome.ts";

describe("panel windows", () => {
  it("keep the inset traffic lights on macOS", () => {
    expect(panelTitleBarStyle("darwin")).toBe("hiddenInset");
    expect(welcomeWindowSize("darwin")).toStrictEqual({
      height: 560,
      width: 640,
    });
  });

  it("get a real title bar on Windows, outside the content", () => {
    expect(panelTitleBarStyle("win32")).toBe("default");
    expect(welcomeWindowSize("win32")).toStrictEqual({
      height: 599,
      width: 656,
    });
  });
});
