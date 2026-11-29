import { resolveTls } from "@conch/core/tls";
import fs from "node:fs/promises";
import { Agent } from "node:https";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { buildClickhouseConfig } from "./driver.ts";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

const params = {
  database: "default",
  host: "abc.clickhouse.cloud",
  password: "secret",
  port: 8443,
  type: "clickhouse",
  username: "default",
};

describe("clickhouse driver", () => {
  const tempDirs: string[] = [];

  afterAll(async () => {
    await Promise.all(
      tempDirs.map((dir) => fs.rm(dir, { force: true, recursive: true }))
    );
  });

  describe("buildClickhouseConfig", () => {
    it("keeps the pre-TLS options for a connection without tls", () => {
      expect(
        buildClickhouseConfig({ ...params, port: 8123 }, { mode: "off" })
      ).toStrictEqual({
        password: "secret",
        request_timeout: 10_000,
        url: "http://abc.clickhouse.cloud:8123",
        username: "default",
      });
    });

    it("brackets an IPv6 host", () => {
      expect(
        buildClickhouseConfig({ ...params, host: "::1" }, { mode: "off" }).url
      ).toBe("http://[::1]:8443");
    });

    it("uses https and an agent that skips verification for require", () => {
      const config = buildClickhouseConfig(params, { mode: "require" });
      expect(config.url).toBe("https://abc.clickhouse.cloud:8443");
      expect(config.http_agent).toBeInstanceOf(Agent);
      expect(config.http_agent).toMatchObject({
        options: { rejectUnauthorized: false },
      });
      expect(config.tls).toBeUndefined();
    });

    it("gives each client its own agent, because closing a client destroys it", () => {
      const first = buildClickhouseConfig(params, { mode: "require" });
      const second = buildClickhouseConfig(params, { mode: "require" });
      expect(first.http_agent).not.toBe(second.http_agent);
    });

    it("uses https with the system roots for verify", () => {
      const config = buildClickhouseConfig(params, {
        ca: null,
        mode: "verify",
      });
      expect(config.url).toBe("https://abc.clickhouse.cloud:8443");
      expect(config.http_agent).toBeUndefined();
      expect(config.tls).toBeUndefined();
    });

    it("passes the CA file for verify", async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "conch-ch-ca-"));
      tempDirs.push(dir);
      const caCertPath = path.join(dir, "ca.pem");
      await fs.writeFile(caCertPath, PEM);
      const tls = await resolveTls({ caCertPath, mode: "verify" });
      const config = buildClickhouseConfig(params, tls);
      expect(config.tls).toStrictEqual({ ca_cert: Buffer.from(PEM) });
    });
  });
});

describe("buildClickhouseConfig through an SSH tunnel", () => {
  const tunnelled = {
    ...params,
    host: "127.0.0.1",
    port: 50_000,
    tlsServerName: "abc.clickhouse.cloud",
  };

  it("checks the certificate against the real host name", () => {
    const config = buildClickhouseConfig(tunnelled, {
      ca: null,
      mode: "verify",
    });
    expect(config.url).toBe("https://127.0.0.1:50000");
    expect(config.http_agent).toBeInstanceOf(Agent);
    expect(config.http_agent).toMatchObject({
      options: { rejectUnauthorized: true, servername: "abc.clickhouse.cloud" },
    });
  });

  it("sends the real host name for require", () => {
    const config = buildClickhouseConfig(tunnelled, { mode: "require" });
    expect(config.http_agent).toMatchObject({
      options: {
        rejectUnauthorized: false,
        servername: "abc.clickhouse.cloud",
      },
    });
  });
});
