import { describe, expect, it } from "vitest";

import {
  detectPlatform,
  getPlatform,
  isMac,
  readPlatform,
  setPlatform,
} from "./platform";

const WEBVIEW2 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
const WKWEBVIEW =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const WEBKITGTK =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("detectPlatform", () => {
  it.each([
    [WEBVIEW2, "windows"],
    [WKWEBVIEW, "mac"],
    [WEBKITGTK, "linux"],
    ["", "linux"],
  ])("reads %s as %s", (userAgent, platform) => {
    expect(detectPlatform(userAgent)).toBe(platform);
  });
});

describe("readPlatform", () => {
  const browser = {
    isDesktopApp: false,
    isDev: true,
    search: "",
    userAgent: WEBVIEW2,
  };

  it("trusts the webview in the desktop app", () => {
    expect(
      readPlatform({
        ...browser,
        isDesktopApp: true,
        search: "?platform=mac",
      })
    ).toBe("windows");
  });

  it("stands in for the Mac app in a browser unless asked otherwise", () => {
    expect(readPlatform(browser)).toBe("mac");
    expect(readPlatform({ ...browser, search: "?platform=windows" })).toBe(
      "windows"
    );
    expect(readPlatform({ ...browser, search: "?platform=amiga" })).toBe("mac");
    expect(
      readPlatform({ ...browser, isDev: false, search: "?platform=windows" })
    ).toBe("mac");
  });
});

describe("setPlatform", () => {
  it("starts on macOS in tests and can be switched", () => {
    expect(isMac()).toBeTruthy();
    setPlatform("linux");
    expect(getPlatform()).toBe("linux");
    expect(isMac()).toBeFalsy();
  });
});
