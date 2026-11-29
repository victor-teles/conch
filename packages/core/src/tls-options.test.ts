import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { ConnectionParams } from "./types.ts";

import {
  MAX_CA_CERT_BYTES,
  nodeTlsOptions,
  parseConnectionTls,
  readCaCert,
  resolveTls,
} from "./tls-options.ts";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

const params = (
  overrides: Partial<ConnectionParams> = {}
): ConnectionParams => ({
  database: "app",
  host: "db.example.com",
  password: "",
  port: 5432,
  type: "postgresql",
  username: "app",
  ...overrides,
});

describe("tls options", () => {
  const temp = { dir: "" };

  beforeAll(async () => {
    temp.dir = await fs.mkdtemp(path.join(os.tmpdir(), "conch-tls-"));
  });

  afterAll(async () => {
    await fs.rm(temp.dir, { force: true, recursive: true });
  });

  const writeFile = async (name: string, content: string | Buffer) => {
    const filePath = path.join(temp.dir, name);
    await fs.writeFile(filePath, content);
    return filePath;
  };

  describe("readCaCert", () => {
    it("reads a PEM file", async () => {
      const filePath = await writeFile("ca.pem", PEM);
      await expect(readCaCert(filePath)).resolves.toBe(PEM);
    });

    it("rejects a relative path", async () => {
      await expect(readCaCert("certs/ca.pem")).rejects.toMatchObject({
        code: "TLS_CA_INVALID",
        message: "The CA certificate certs/ca.pem needs an absolute path.",
      });
    });

    it("names a missing file", async () => {
      const missing = path.join(temp.dir, "missing.pem");
      await expect(readCaCert(missing)).rejects.toMatchObject({
        message: `The CA certificate ${missing} could not be found.`,
      });
    });

    it("rejects a directory", async () => {
      await expect(readCaCert(temp.dir)).rejects.toMatchObject({
        message: `The CA certificate ${temp.dir} is not a file.`,
      });
    });

    it("rejects a file over 1 MB without echoing its contents", async () => {
      const filePath = await writeFile(
        "big.pem",
        Buffer.alloc(MAX_CA_CERT_BYTES + 1, "A")
      );
      const error = await readCaCert(filePath).catch((error: unknown) => error);
      expect(error).toMatchObject({
        message: `The CA certificate ${filePath} is larger than 1 MB.`,
      });
    });

    it("rejects a file that holds no certificate", async () => {
      const filePath = await writeFile("key.txt", "secret-key-material");
      const error = await readCaCert(filePath).catch((error: unknown) => error);
      expect(error).toMatchObject({
        message: `The CA certificate ${filePath} is not a PEM certificate.`,
      });
      expect(String((error as Error).message)).not.toContain("secret");
    });
  });

  describe("resolveTls", () => {
    it("treats a missing setting as off", async () => {
      await expect(resolveTls()).resolves.toStrictEqual({ mode: "off" });
      await expect(resolveTls(null)).resolves.toStrictEqual({ mode: "off" });
    });

    it("does not read a CA for require", async () => {
      await expect(
        resolveTls({ caCertPath: "relative.pem", mode: "require" })
      ).resolves.toStrictEqual({ mode: "require" });
    });

    it("reads the CA for verify", async () => {
      const filePath = await writeFile("verify.pem", PEM);
      await expect(
        resolveTls({ caCertPath: filePath, mode: "verify" })
      ).resolves.toStrictEqual({ ca: PEM, mode: "verify" });
    });

    it("uses the system roots for verify without a CA", async () => {
      await expect(
        resolveTls({ caCertPath: "  ", mode: "verify" })
      ).resolves.toStrictEqual({ ca: null, mode: "verify" });
    });
  });

  describe("nodeTlsOptions", () => {
    it("maps each mode", () => {
      expect(nodeTlsOptions({ mode: "off" })).toBeNull();
      expect(nodeTlsOptions({ mode: "require" })).toStrictEqual({
        rejectUnauthorized: false,
      });
      expect(nodeTlsOptions({ ca: null, mode: "verify" })).toStrictEqual({
        rejectUnauthorized: true,
      });
      expect(nodeTlsOptions({ ca: PEM, mode: "verify" })).toStrictEqual({
        ca: PEM,
        rejectUnauthorized: true,
      });
    });
  });

  describe("nodeTlsOptions with a server name", () => {
    it("names the real host when TLS is on", () => {
      expect(
        nodeTlsOptions({ ca: null, mode: "verify" }, "db.example.com")
      ).toStrictEqual({
        rejectUnauthorized: true,
        servername: "db.example.com",
      });
      expect(
        nodeTlsOptions({ mode: "require" }, "db.example.com")
      ).toStrictEqual({
        rejectUnauthorized: false,
        servername: "db.example.com",
      });
    });

    it("stays off without TLS", () => {
      expect(nodeTlsOptions({ mode: "off" }, "db.example.com")).toBeNull();
    });
  });

  describe("parseConnectionTls", () => {
    it("keeps valid settings", () => {
      const parsed = parseConnectionTls(
        params({ srv: true, tls: { caCertPath: "/ca.pem", mode: "verify" } })
      );
      expect(parsed.tls).toStrictEqual({
        caCertPath: "/ca.pem",
        mode: "verify",
      });
      expect(parsed.srv).toBeTruthy();
    });

    it("normalises missing settings to null", () => {
      const parsed = parseConnectionTls(params());
      expect(parsed.tls).toBeNull();
      expect(parsed.srv).toBeNull();
    });

    it("rejects an unknown mode or extra fields", () => {
      const unknownMode = {
        ...params(),
        tls: { mode: "prefer" },
      } as unknown as ConnectionParams;
      expect(() => parseConnectionTls(unknownMode)).toThrow(
        "The TLS settings are not valid."
      );
      const extra = {
        ...params(),
        tls: { mode: "require", rejectUnauthorized: false },
      } as unknown as ConnectionParams;
      expect(() => parseConnectionTls(extra)).toThrow(
        "The TLS settings are not valid."
      );
    });
  });
});
