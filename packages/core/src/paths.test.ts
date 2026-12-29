import type * as NodeOs from "node:os";

import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock<typeof NodeOs>(import("node:os"), async () => {
  const actual = await vi.importActual<typeof NodeOs>("node:os");
  return {
    ...actual,
    default: { ...actual, homedir: () => "/fake/home" },
    homedir: () => "/fake/home",
  };
});

const {
  actionsAuditPath,
  actionsPath,
  appDir,
  configPath,
  connectionsPath,
  historyDir,
  historyPath,
  httpEndpointsPath,
  keyPath,
  mcpAuditPath,
  mcpRunDir,
  mcpServersPath,
  mcpSettingsPath,
  resolveAppDir,
  sampleDatabasePath,
  tabsPath,
  themesPath,
  writePermissionsPath,
} = await import("./paths.ts");

const ROOT = "/fake/home/.config/conch";
const HOST_ROOT =
  process.platform === "win32"
    ? String.raw`\fake\home\AppData\Local\Conch`
    : ROOT;
const inRoot = (...names: string[]): string => path.join(HOST_ROOT, ...names);

describe("paths", () => {
  it.each([
    ["appDir", () => appDir(), HOST_ROOT],
    ["configPath", () => configPath(), inRoot("conch.json")],
    ["connectionsPath", () => connectionsPath(), inRoot("connections.json")],
    ["keyPath", () => keyPath(), inRoot(".key")],
    ["historyDir", () => historyDir(), inRoot("history")],
    ["mcpSettingsPath", () => mcpSettingsPath(), inRoot("mcp.enc")],
    ["mcpAuditPath", () => mcpAuditPath(), inRoot("mcp-audit.enc")],
    ["mcpRunDir", () => mcpRunDir(), inRoot("run")],
    ["actionsPath", () => actionsPath(), inRoot("actions.enc")],
    [
      "writePermissionsPath",
      () => writePermissionsPath(),
      inRoot("write-permissions.enc"),
    ],
    ["actionsAuditPath", () => actionsAuditPath(), inRoot("actions-audit.enc")],
    ["mcpServersPath", () => mcpServersPath(), inRoot("mcp-servers.enc")],
    ["themesPath", () => themesPath(), inRoot("themes.enc")],
    [
      "httpEndpointsPath",
      () => httpEndpointsPath(),
      inRoot("http-endpoints.enc"),
    ],
    [
      "sampleDatabasePath",
      () => sampleDatabasePath(),
      inRoot("sample", "store.sqlite"),
    ],
  ])("%s returns the expected path", (_name, builder, expected) => {
    expect(builder()).toBe(expected);
  });

  it("builds per-connection tabs path", () => {
    expect(tabsPath("conn-1")).toBe(inRoot("tabs", "conn-1.json"));
  });

  it("builds per-connection history path", () => {
    expect(historyPath("conn-1")).toBe(inRoot("history", "conn-1.jsonl"));
  });
});

describe("resolveAppDir", () => {
  const home = "C:\\Users\\me";

  it.each<NodeJS.Platform>(["darwin", "linux"])(
    "stays in ~/.config/conch on %s",
    (platform) => {
      expect(
        resolveAppDir({
          env: { LOCALAPPDATA: "C:\\Local" },
          home: "/fake/home",
          platform,
        })
      ).toBe(ROOT);
    }
  );

  it("uses the local app data folder on Windows", () => {
    expect(
      resolveAppDir({
        env: {
          APPDATA: "C:\\Users\\me\\AppData\\Roaming",
          LOCALAPPDATA: "D:\\Data\\Local",
        },
        home,
        platform: "win32",
      })
    ).toBe("D:\\Data\\Local\\Conch");
  });

  it.each([undefined, "", "Local", "%LOCALAPPDATA%"])(
    "falls back to the home folder when LOCALAPPDATA is %j",
    (LOCALAPPDATA) => {
      expect(
        resolveAppDir({ env: { LOCALAPPDATA }, home, platform: "win32" })
      ).toBe("C:\\Users\\me\\AppData\\Local\\Conch");
    }
  );
});
