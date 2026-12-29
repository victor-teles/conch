import type { Environment } from "@conch/core";

import { DbError, windowsSystemFile } from "@conch/core";
import { existsSync } from "node:fs";

export const SSH_PATH = "/usr/bin/ssh";

export interface SshHost {
  env: Environment;
  exists(filePath: string): boolean;
  platform: NodeJS.Platform;
}

const thisComputer = (): SshHost => ({
  env: process.env,
  exists: existsSync,
  platform: process.platform,
});

export const resolveSshPath = (host: SshHost = thisComputer()): string => {
  if (host.platform !== "win32") {
    return SSH_PATH;
  }
  const sshPath = windowsSystemFile(String.raw`OpenSSH\ssh.exe`, host.env);
  if (!host.exists(sshPath)) {
    throw new DbError(
      "SSH_NOT_INSTALLED",
      "SSH tunnels need the OpenSSH client that comes with Windows. Open Settings, search for Optional features, add OpenSSH Client, then try again."
    );
  }
  return sshPath;
};
