import { describe, expect, it } from "vitest";

import type { FormState } from "./connection-form-state";

import { INITIAL_STATE } from "./connection-form-state";
import { parseConnectionUrl } from "./parse-connection-url";
import {
  defaultTlsMode,
  tlsOptionsOf,
  withConnectionUrl,
  withHost,
  withSrv,
  withTlsMode,
} from "./tls-state";

const form = (overrides: Partial<FormState> = {}): FormState => ({
  ...INITIAL_STATE,
  ...overrides,
});

const parsed = (text: string) => {
  const result = parseConnectionUrl(text);
  if (!result) {
    throw new Error(`fixture did not parse: ${text}`);
  }
  return result;
};

describe("defaultTlsMode", () => {
  it("is off for local hosts and require otherwise", () => {
    for (const host of [
      "localhost",
      "127.0.0.1",
      "::1",
      "[::1]",
      " LOCALHOST ",
    ]) {
      expect(defaultTlsMode(host)).toBe("off");
    }
    expect(defaultTlsMode("db.example.com")).toBe("require");
    expect(defaultTlsMode("10.0.0.5")).toBe("require");
  });
});

describe("withHost", () => {
  it("follows the host until the user picks a mode", () => {
    const remote = withHost(form(), "db.example.com");
    expect(remote.tlsMode).toBe("require");
    expect(withHost(remote, "localhost").tlsMode).toBe("off");
  });

  it("keeps a mode the user picked", () => {
    const picked = form({ tlsMode: "off", tlsModeTouched: true });
    expect(withHost(picked, "db.example.com").tlsMode).toBe("off");
  });
});

describe("withTlsMode", () => {
  it("moves ClickHouse between its plain and TLS default ports", () => {
    const clickhouse = form({ port: "8123", type: "clickhouse" });
    const encrypted = withTlsMode(clickhouse, "require");
    expect(encrypted.port).toBe("8443");
    expect(withTlsMode(encrypted, "verify").port).toBe("8443");
    expect(withTlsMode(encrypted, "off").port).toBe("8123");
  });

  it("leaves a custom ClickHouse port and other engines alone", () => {
    expect(
      withTlsMode(form({ port: "9440", type: "clickhouse" }), "require").port
    ).toBe("9440");
    expect(withTlsMode(form({ port: "8123" }), "require").port).toBe("8123");
  });
});

describe("withSrv", () => {
  it("turns TLS on when SRV is on, because Atlas requires it", () => {
    const srv = withSrv(form({ type: "mongodb" }), true);
    expect(srv.srv).toBeTruthy();
    expect(srv.tlsMode).toBe("require");
  });

  it("keeps verify and leaves TLS as is when SRV turns off", () => {
    expect(
      withSrv(form({ tlsMode: "verify", type: "mongodb" }), true).tlsMode
    ).toBe("verify");
    expect(
      withSrv(form({ srv: true, tlsMode: "require", type: "mongodb" }), false)
        .tlsMode
    ).toBe("require");
  });
});

describe("withConnectionUrl", () => {
  it("fills every server field and names the connection after the database", () => {
    const next = withConnectionUrl(
      form(),
      parsed("postgres://u:p%40ss@db.example.com:6543/app?sslmode=require")
    );
    expect(next).toMatchObject({
      database: "app",
      host: "db.example.com",
      name: "app",
      password: "p@ss",
      port: "6543",
      tlsMode: "require",
      tlsModeTouched: true,
      type: "postgresql",
      username: "u",
    });
  });

  it("keeps a name the user typed", () => {
    expect(
      withConnectionUrl(
        form({ name: "Billing" }),
        parsed("mysql://u@db.example.com/shop")
      ).name
    ).toBe("Billing");
  });

  it("uses the host default when the URL says nothing about TLS", () => {
    const local = withConnectionUrl(
      form(),
      parsed("postgres://u@localhost/app")
    );
    expect(local.tlsMode).toBe("off");
    expect(local.tlsModeTouched).toBeFalsy();
    expect(
      withConnectionUrl(form(), parsed("postgres://u@db.example.com/app"))
        .tlsMode
    ).toBe("require");
  });

  it("names a Redis connection after its host", () => {
    expect(
      withConnectionUrl(
        form(),
        parsed("rediss://default:t@eu1.upstash.io:6379")
      ).name
    ).toBe("eu1.upstash.io");
  });

  it("fills SRV and auth source for Atlas", () => {
    expect(
      withConnectionUrl(
        form(),
        parsed(
          "mongodb+srv://app:pw@cluster0.abcde.mongodb.net/shop?authSource=admin"
        )
      )
    ).toMatchObject({
      authSource: "admin",
      srv: true,
      tlsMode: "require",
      type: "mongodb",
    });
  });
});

describe("tlsOptionsOf", () => {
  it("returns the mode for engines with a TLS control", () => {
    expect(tlsOptionsOf(form({ tlsMode: "require" }))).toStrictEqual({
      mode: "require",
    });
    expect(tlsOptionsOf(form({ type: "redis" }))).toStrictEqual({
      mode: "off",
    });
  });

  it("keeps the CA path only for verify", () => {
    expect(
      tlsOptionsOf(form({ caCertPath: " /ca.pem ", tlsMode: "verify" }))
    ).toStrictEqual({ caCertPath: "/ca.pem", mode: "verify" });
    expect(
      tlsOptionsOf(form({ caCertPath: "/ca.pem", tlsMode: "require" }))
    ).toStrictEqual({ mode: "require" });
  });

  it("has no TLS options for MSSQL, SQLite and DuckDB", () => {
    for (const type of ["mssql", "sqlite", "duckdb"] as const) {
      expect(tlsOptionsOf(form({ type }))).toBeUndefined();
    }
  });
});
