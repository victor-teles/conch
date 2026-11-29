import { resolveTls } from "@conch/core/tls";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { buildPoolOptions } from "./driver.ts";
import { mapMysqlError } from "./pool.ts";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

const params = {
  database: "app",
  host: "aws.connect.psdb.cloud",
  password: "secret",
  port: 3306,
  type: "mysql",
  username: "app",
};

describe("mysql driver", () => {
  const tempDirs: string[] = [];

  afterAll(async () => {
    await Promise.all(
      tempDirs.map((dir) => fs.rm(dir, { force: true, recursive: true }))
    );
  });

  describe("buildPoolOptions", () => {
    it("keeps the pre-TLS options for a connection without tls", () => {
      expect(buildPoolOptions(params, { mode: "off" })).toStrictEqual({
        bigNumberStrings: true,
        connectTimeout: 10_000,
        database: "app",
        dateStrings: false,
        decimalNumbers: false,
        host: "aws.connect.psdb.cloud",
        multipleStatements: false,
        password: "secret",
        port: 3306,
        supportBigNumbers: true,
        user: "app",
        waitForConnections: true,
      });
    });

    it("encrypts without checking the certificate for require", () => {
      expect(buildPoolOptions(params, { mode: "require" }).ssl).toStrictEqual({
        rejectUnauthorized: false,
      });
    });

    it("checks the certificate against the system roots for verify", () => {
      expect(
        buildPoolOptions(params, { ca: null, mode: "verify" }).ssl
      ).toStrictEqual({
        rejectUnauthorized: true,
        verifyIdentity: true,
      });
    });

    it("checks the certificate against a CA file for verify", async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "conch-mysql-ca-"));
      tempDirs.push(dir);
      const caCertPath = path.join(dir, "ca.pem");
      await fs.writeFile(caCertPath, PEM);
      const tls = await resolveTls({ caCertPath, mode: "verify" });
      expect(buildPoolOptions(params, tls).ssl).toStrictEqual({
        ca: PEM,
        rejectUnauthorized: true,
        verifyIdentity: true,
      });
    });
  });

  describe("mapMysqlError TLS failures", () => {
    it("tells the user to turn TLS on when the server refuses plaintext", () => {
      const error = Object.assign(
        new Error(
          "Connections using insecure transport are prohibited while --require_secure_transport=ON."
        ),
        { code: "ER_SECURE_TRANSPORT_REQUIRED", errno: 3159 }
      );
      expect(mapMysqlError(error)).toMatchObject({
        code: "TLS_REQUIRED",
        message: "This server requires TLS. Set TLS to Require.",
      });
    });
  });
});

describe("buildPoolOptions through an SSH tunnel", () => {
  const tunnelled = {
    ...params,
    host: "127.0.0.1",
    port: 50_000,
    tlsServerName: "aws.connect.psdb.cloud",
  };

  it("keeps the real host for TLS and dials the local forward", () => {
    const options = buildPoolOptions(tunnelled, { ca: null, mode: "verify" });
    expect(options.host).toBe("aws.connect.psdb.cloud");
    expect(options.stream).toBeTypeOf("function");
  });

  it("dials the local forward directly without TLS", () => {
    const options = buildPoolOptions(tunnelled, { mode: "off" });
    expect(options.host).toBe("127.0.0.1");
    expect(options.port).toBe(50_000);
    expect(options.stream).toBeUndefined();
  });
});
