import { describe, expect, it } from "vitest";

import type { SshHost } from "./ssh-path.ts";

import { resolveSshPath, SSH_PATH } from "./ssh-path.ts";

const windows = (
  env: SshHost["env"],
  installed: boolean
): { asked: string[]; host: SshHost } => {
  const asked: string[] = [];
  return {
    asked,
    host: {
      env,
      exists: (filePath) => {
        asked.push(filePath);
        return installed;
      },
      platform: "win32",
    },
  };
};

describe("resolveSshPath", () => {
  it.each<NodeJS.Platform>(["darwin", "linux"])(
    "uses the system ssh on %s without looking for it",
    (platform) => {
      const { asked, host } = windows({ SystemRoot: "C:\\Windows" }, false);
      expect(resolveSshPath({ ...host, platform })).toBe(SSH_PATH);
      expect(asked).toHaveLength(0);
    }
  );

  it("uses the OpenSSH client in the Windows folder", () => {
    const { asked, host } = windows({ SystemRoot: "D:\\WinNT" }, true);
    expect(resolveSshPath(host)).toBe("D:\\WinNT\\System32\\OpenSSH\\ssh.exe");
    expect(asked).toStrictEqual(["D:\\WinNT\\System32\\OpenSSH\\ssh.exe"]);
  });

  it.each([undefined, "", ".", "Windows", "\\Windows"])(
    "ignores the SystemRoot %j, which could point at the current folder",
    (SystemRoot) => {
      const { host } = windows({ SystemRoot }, true);
      expect(resolveSshPath(host)).toBe(
        "C:\\Windows\\System32\\OpenSSH\\ssh.exe"
      );
    }
  );

  it("says how to install a missing client", () => {
    const { host } = windows({ SystemRoot: "C:\\Windows" }, false);
    expect(() => resolveSshPath(host)).toThrow(
      "SSH tunnels need the OpenSSH client that comes with Windows. Open Settings, search for Optional features, add OpenSSH Client, then try again."
    );
  });
});
