import { describe, expect, it, vi } from "vitest";

import { resolveCommand, searchPath } from "./command-path.ts";

const NODE = String.raw`C:\Program Files\nodejs`;
const NPM = String.raw`C:\Users\ana\AppData\Roaming\npm`;

describe("commands on Windows", () => {
  it("splits the PATH on semicolons and adds no Mac folders", () => {
    expect(searchPath(`${NODE};${NPM};;${NODE}`, "win32")).toBe(
      `${NODE};${NPM}`
    );
    expect(searchPath(undefined, "win32")).toBe("");
  });

  it("looks a bare command up on the user's PATH", () => {
    const which = vi.fn(() => `${NODE}\\npx.cmd`);
    expect(resolveCommand(" npx ", NODE, which, "win32")).toBe(
      `${NODE}\\npx.cmd`
    );
    expect(which).toHaveBeenCalledExactlyOnceWith("npx", { PATH: NODE });
  });

  it("keeps drive and network paths and refuses relative ones", () => {
    const which = vi.fn(() => null);
    const drive = String.raw`C:\tools\mcp.exe`;
    const share = String.raw`\\server\tools\mcp.exe`;
    expect(resolveCommand(drive, undefined, which, "win32")).toBe(drive);
    expect(resolveCommand(share, undefined, which, "win32")).toBe(share);
    expect(resolveCommand(String.raw`.\mcp`, NODE, which, "win32")).toBeNull();
    expect(resolveCommand("./mcp", NODE, which, "win32")).toBeNull();
    expect(which).not.toHaveBeenCalled();
  });
});
