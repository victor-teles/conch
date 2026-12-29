import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { ConnectionParams } from "./types.ts";

import {
  assertIdentityFile,
  parseConnectionOptions,
  parseSshOptions,
  parseSshTunnel,
} from "./connection-options.ts";

const params = (
  overrides: Partial<ConnectionParams> = {}
): ConnectionParams => ({
  database: "app",
  host: "db.internal",
  password: "",
  port: 5432,
  type: "postgresql",
  username: "app",
  ...overrides,
});

const IDENTITY_FILE = path.resolve("/Users/me/.ssh/id_ed25519");
const INVALID = "The SSH tunnel settings are not valid.";

describe("ssh options", () => {
  const temp = { dir: "" };

  beforeAll(async () => {
    temp.dir = await fs.mkdtemp(path.join(os.tmpdir(), "conch-ssh-"));
    await fs.writeFile(path.join(temp.dir, "id_test"), "not a real key");
  });

  afterAll(async () => {
    await fs.rm(temp.dir, { force: true, recursive: true });
  });

  describe("parseSshOptions", () => {
    it("keeps valid settings and fills missing ones with null", () => {
      expect(parseSshOptions({ host: "bastion" })).toStrictEqual({
        host: "bastion",
        identityFile: null,
        port: null,
        user: null,
      });
      expect(
        parseSshOptions({
          host: "bastion.example.com",
          identityFile: IDENTITY_FILE,
          port: 2222,
          user: "ec2-user",
        })
      ).toStrictEqual({
        host: "bastion.example.com",
        identityFile: IDENTITY_FILE,
        port: 2222,
        user: "ec2-user",
      });
    });

    it.each([
      ["a host that starts with -", { host: "-oProxyCommand=sh" }],
      ["a host with a space", { host: "bastion evil" }],
      ["a host with ;", { host: "bastion;rm" }],
      ["a host with @", { host: "me@bastion" }],
      ["an empty host", { host: "" }],
      ["a user that starts with -", { host: "bastion", user: "-oX" }],
      ["a user with a space", { host: "bastion", user: "a b" }],
      ["a user with ;", { host: "bastion", user: "a;b" }],
      ["a relative identity file", { host: "bastion", identityFile: "id_rsa" }],
      ["an identity file option", { host: "bastion", identityFile: "-i" }],
      ["an identity file with a newline", { host: "b", identityFile: "/a\nb" }],
      ["a port of 0", { host: "bastion", port: 0 }],
      ["a port above 65535", { host: "bastion", port: 70_000 }],
      ["a fractional port", { host: "bastion", port: 22.5 }],
      ["an unknown field", { host: "bastion", proxyCommand: "sh" }],
    ])("rejects %s", (_label, value) => {
      expect(() => parseSshOptions(value)).toThrow(INVALID);
    });
  });

  describe("parseSshOptions on Windows", () => {
    beforeEach(() => {
      vi.spyOn(process, "platform", "get").mockReturnValue("win32");
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("keeps an identity file with a drive letter", () => {
      const identityFile = "C:\\Users\\me\\.ssh\\id_ed25519";
      expect(
        parseSshOptions({ host: "bastion", identityFile }).identityFile
      ).toBe(identityFile);
    });

    it.each(["id_rsa", "-i", "\\keys\\id", "C:\\a\nb", "C:\\a\u0000b"])(
      "rejects the identity file %j",
      (identityFile) => {
        expect(() => parseSshOptions({ host: "b", identityFile })).toThrow(
          INVALID
        );
      }
    );
  });

  describe("parseSshTunnel", () => {
    it("returns null without a tunnel", () => {
      expect(parseSshTunnel(params())).toBeNull();
      expect(parseSshTunnel(params({ ssh: null }))).toBeNull();
    });

    it("refuses file databases and MongoDB SRV", () => {
      expect(() =>
        parseSshTunnel(params({ ssh: { host: "bastion" }, type: "sqlite" }))
      ).toThrow("SSH tunnels work with server databases only.");
      expect(() =>
        parseSshTunnel(
          params({ srv: true, ssh: { host: "bastion" }, type: "mongodb" })
        )
      ).toThrow("SSH tunnels don't work with MongoDB SRV connections.");
    });
  });

  describe("assertIdentityFile", () => {
    it("accepts an existing file", async () => {
      await expect(
        assertIdentityFile(path.join(temp.dir, "id_test"))
      ).resolves.toBeUndefined();
    });

    it("names a missing file and a directory", async () => {
      const missing = path.join(temp.dir, "missing");
      await expect(assertIdentityFile(missing)).rejects.toMatchObject({
        code: "SSH_IDENTITY_INVALID",
        message: `The identity file ${missing} could not be found.`,
      });
      await expect(assertIdentityFile(temp.dir)).rejects.toMatchObject({
        message: `The identity file ${temp.dir} is not a file.`,
      });
    });
  });

  describe("parseConnectionOptions", () => {
    it("parses TLS and SSH and drops a renderer-sent server name", async () => {
      const parsed = await parseConnectionOptions(
        params({
          ssh: { host: "bastion", user: "me" },
          tls: { mode: "require" },
          tlsServerName: "evil.example.com",
        })
      );
      expect(parsed.ssh).toStrictEqual({
        host: "bastion",
        identityFile: null,
        port: null,
        user: "me",
      });
      expect(parsed.tls).toStrictEqual({ mode: "require" });
      expect(parsed.tlsServerName).toBeNull();
    });

    it("checks the identity file exists", async () => {
      await expect(
        parseConnectionOptions(
          params({
            ssh: {
              host: "bastion",
              identityFile: path.resolve("/no/such/conch/key"),
            },
          })
        )
      ).rejects.toMatchObject({ code: "SSH_IDENTITY_INVALID" });
    });
  });
});
