import { describe, expect, it } from "vitest";

import { setPlatform } from "./platform";
import { platformCopy } from "./platform-copy";

describe("platformCopy", () => {
  it("names what the current system calls things", () => {
    expect(platformCopy().fileManager).toBe("Finder");
    expect(platformCopy().tray).toBe("menu bar");
    setPlatform("windows");
    expect(platformCopy().fileManager).toBe("File Explorer");
    expect(platformCopy().tray).toBe("system tray");
    expect(platformCopy().startupSettings).toBe(
      "Windows Settings → Apps → Startup"
    );
  });

  it("never mentions a Mac elsewhere", () => {
    for (const platform of ["windows", "linux"] as const) {
      setPlatform(platform);
      expect(Object.values(platformCopy()).join(" ")).not.toMatch(
        /Mac|Finder|menu bar|System Settings/
      );
    }
  });
});
