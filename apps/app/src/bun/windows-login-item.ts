import path from "node:path";

import type { LoginItemBinding } from "./login-item.ts";

const { basename, dirname, isAbsolute, join, relative } = path.win32;

export const RUN_KEY = String.raw`Software\Microsoft\Windows\CurrentVersion\Run`;
export const APPROVED_KEY = String.raw`Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`;

const NOT_FOUND = 2;
// The numbers `loginItemStatusOf` maps: off, on, turned off by the user.
const DISABLED = 0;
const ENABLED = 1;
const REQUIRES_APPROVAL = 2;

// Everything is under HKEY_CURRENT_USER; writes answer a Win32 error, 0 is ok.
export interface RegistryPort {
  readText(key: string, name: string): string | null;
  readBytes(key: string, name: string): Uint8Array | null;
  writeText(key: string, name: string, value: string): number;
  remove(key: string, name: string): number;
}

export interface InstalledApp {
  launcher: string;
  valueName: string;
}

// Electrobun installs to %LOCALAPPDATA%\<identifier>\<channel>\app\bin. A build
// folder is not an install: registering it would break once it is deleted.
export const installedApp = (
  bunPath: string,
  localAppData: string | undefined,
  exists: (file: string) => boolean
): InstalledApp | null => {
  const binDir = dirname(bunPath);
  const appDir = dirname(binDir);
  const root = dirname(appDir);
  const fromAppData = localAppData ? relative(localAppData, root) : "..";
  const isInstalled =
    basename(binDir) === "bin" &&
    basename(appDir) === "app" &&
    !(fromAppData.startsWith("..") || isAbsolute(fromAppData));
  const launcher = join(binDir, "launcher.exe");
  if (!(isInstalled && exists(launcher))) {
    return null;
  }
  const channel = basename(root);
  return {
    launcher,
    valueName: channel === "stable" ? "Conch" : `Conch (${channel})`,
  };
};

const failureOf = (code: number): string | null =>
  code === 0 ? null : `Windows refused the change (error ${code}).`;

// Task Manager and Settings record a choice as 12 bytes: the first is odd when
// the user turned the entry off.
const isTurnedOff = (approved: Uint8Array | null): boolean =>
  approved !== null && (approved[0] ?? 0) % 2 === 1;

export const createWindowsLoginItem = (
  { launcher, valueName }: InstalledApp,
  registry: RegistryPort,
  openSettings: () => void
): LoginItemBinding => {
  const command = `"${launcher}"`;
  return {
    openSettings,
    register: () => failureOf(registry.writeText(RUN_KEY, valueName, command)),
    status: () => {
      if (registry.readText(RUN_KEY, valueName) !== command) {
        return DISABLED;
      }
      return isTurnedOff(registry.readBytes(APPROVED_KEY, valueName))
        ? REQUIRES_APPROVAL
        : ENABLED;
    },
    unregister: () => {
      const code = registry.remove(RUN_KEY, valueName);
      return code === NOT_FOUND ? null : failureOf(code);
    },
  };
};
