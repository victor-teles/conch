import type * as PgModule from "pg";

import { resolveTls } from "@conch/core/tls";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const PoolMock = vi.hoisted(() => vi.fn());

vi.mock(import("pg"), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, Pool: PoolMock } as unknown as typeof PgModule;
});

const { PostgresDriver, buildPgConfig } = await import("./driver.ts");

const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

const params = {
  database: "app db",
  host: "db.example.com",
  password: "p@ss:word",
  port: 6543,
  type: "postgresql",
  username: "app",
};

type Listener = (value: unknown) => void;

const recorder = () => {
  const listeners = new Map<string, Listener>();
  return {
    emit: (event: string, value: unknown) => listeners.get(event)?.(value),
    on: vi.fn((event: string, listener: Listener) => {
      listeners.set(event, listener);
    }),
  };
};

describe("postgres driver", () => {
  const tempDirs: string[] = [];

  afterAll(async () => {
    await Promise.all(
      tempDirs.map((dir) => fs.rm(dir, { force: true, recursive: true }))
    );
  });

  const writeCa = async (): Promise<string> => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "conch-pg-ca-"));
    tempDirs.push(dir);
    const filePath = path.join(dir, "ca.pem");
    await fs.writeFile(filePath, PEM);
    return filePath;
  };

  describe("buildPgConfig", () => {
    it("passes discrete options and no ssl for a connection without tls", () => {
      expect(buildPgConfig(params, { mode: "off" })).toStrictEqual({
        database: "app db",
        host: "db.example.com",
        password: "p@ss:word",
        port: 6543,
        user: "app",
      });
    });

    it("encrypts without checking the certificate for require", () => {
      expect(buildPgConfig(params, { mode: "require" }).ssl).toStrictEqual({
        rejectUnauthorized: false,
      });
    });

    it("checks the certificate against the system roots for verify", () => {
      expect(
        buildPgConfig(params, { ca: null, mode: "verify" }).ssl
      ).toStrictEqual({
        rejectUnauthorized: true,
      });
    });

    it("checks the certificate against a CA file for verify", async () => {
      const tls = await resolveTls({
        caCertPath: await writeCa(),
        mode: "verify",
      });
      expect(buildPgConfig(params, tls).ssl).toStrictEqual({
        ca: PEM,
        rejectUnauthorized: true,
      });
    });
  });

  describe("dropped connections", () => {
    it("are reported instead of ending the process", async () => {
      const warn = vi.spyOn(console, "warn").mockReturnValue();
      const pool = {
        ...recorder(),
        end: vi.fn(),
        query: vi.fn(async () => {
          await Promise.resolve();
          return { rows: [] };
        }),
      };
      PoolMock.mockImplementation(function fakePool() {
        return pool;
      });
      await new PostgresDriver().connect("id", params);
      const client = recorder();
      pool.emit("connect", client);

      client.emit("error", new Error("busy"));
      pool.emit("error", new Error("idle"));
      expect(warn.mock.calls).toStrictEqual([
        ["[postgresql] connection dropped: busy"],
        ["[postgresql] connection dropped: idle"],
      ]);
      warn.mockRestore();
    });
  });

  describe("postgresDriver TLS wiring", () => {
    beforeEach(() => {
      PoolMock.mockReset();
      PoolMock.mockImplementation(function fakePool() {
        return {
          end: vi.fn(async () => {
            await Promise.resolve();
          }),
          on: vi.fn(),
          query: vi.fn(async () => {
            await Promise.resolve();
            return { rows: [] };
          }),
        };
      });
    });

    it("opens the pool with the stored TLS mode", async () => {
      await new PostgresDriver().testConnection({
        ...params,
        tls: { mode: "require" },
      });
      expect(PoolMock).toHaveBeenCalledWith(
        expect.objectContaining({
          host: "db.example.com",
          ssl: { rejectUnauthorized: false },
        })
      );
      expect(PoolMock.mock.calls[0]?.[0]).not.toHaveProperty(
        "connectionString"
      );
    });

    it("fails before connecting when the CA file is unreadable", async () => {
      await expect(
        new PostgresDriver().connect("id", {
          ...params,
          tls: { caCertPath: "relative.pem", mode: "verify" },
        })
      ).rejects.toMatchObject({ code: "TLS_CA_INVALID" });
      expect(PoolMock).not.toHaveBeenCalled();
    });

    it("explains a certificate failure", async () => {
      PoolMock.mockImplementation(function failingPool() {
        return {
          end: vi.fn(async () => {
            await Promise.resolve();
          }),
          on: vi.fn(),
          query: vi.fn(async () => {
            await Promise.resolve();
            throw Object.assign(new Error("self-signed certificate"), {
              code: "DEPTH_ZERO_SELF_SIGNED_CERT",
            });
          }),
        };
      });
      await expect(
        new PostgresDriver().testConnection({
          ...params,
          tls: { mode: "verify" },
        })
      ).rejects.toMatchObject({
        code: "TLS_CERTIFICATE",
        message:
          "The server's certificate could not be verified. Use Require, or add the server's CA certificate.",
      });
    });
  });
});

describe("buildPgConfig through an SSH tunnel", () => {
  const tunnelled = {
    ...params,
    host: "127.0.0.1",
    port: 50_000,
    tlsServerName: "db.example.com",
  };

  it("checks the certificate against the real host name", () => {
    expect(
      buildPgConfig(tunnelled, { ca: null, mode: "verify" })
    ).toMatchObject({
      host: "127.0.0.1",
      port: 50_000,
      ssl: { rejectUnauthorized: true, servername: "db.example.com" },
    });
  });

  it("adds no ssl without TLS", () => {
    expect(buildPgConfig(tunnelled, { mode: "off" }).ssl).toBeUndefined();
  });
});
