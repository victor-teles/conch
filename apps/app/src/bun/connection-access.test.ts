import type { DatabaseConnection } from "@conch/core";

import { describe, expect, it } from "vitest";

import { connectionParams } from "./connection-access.ts";

const saved: DatabaseConnection = {
  createdAt: "2026-01-01T00:00:00.000Z",
  database: "app",
  host: "db.example.com",
  id: "c1",
  lastConnectedAt: null,
  name: "App",
  password: "pw",
  pinned: false,
  port: 5432,
  type: "postgresql",
  username: "app",
};

describe("connectionParams", () => {
  it("maps a connection saved before TLS existed to no TLS", () => {
    expect(connectionParams(saved)).toStrictEqual({
      authSource: null,
      database: "app",
      host: "db.example.com",
      password: "pw",
      port: 5432,
      srv: null,
      ssh: null,
      tls: null,
      trustServerCertificate: null,
      type: "postgresql",
      username: "app",
    });
  });

  it("passes the TLS mode, CA and SRV through", () => {
    const params = connectionParams({
      ...saved,
      srv: true,
      tls: { caCertPath: "/certs/ca.pem", mode: "verify" },
      type: "mongodb",
    });
    expect(params.tls).toStrictEqual({
      caCertPath: "/certs/ca.pem",
      mode: "verify",
    });
    expect(params.srv).toBeTruthy();
  });

  it("passes the SSH tunnel through", () => {
    const ssh = { host: "bastion", identityFile: null, port: 2222, user: "me" };
    expect(connectionParams({ ...saved, ssh }).ssh).toStrictEqual(ssh);
  });
});
