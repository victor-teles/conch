import { describe, expect, it } from "vitest";

import { parseConnectionUrl } from "./parse-connection-url";

describe("parseConnectionUrl", () => {
  it("reads a PostgreSQL URL with an encoded password and sslmode", () => {
    expect(
      parseConnectionUrl(
        "postgres://u:p%40ss@db.example.com:6543/app?sslmode=require"
      )
    ).toStrictEqual({
      authSource: "",
      database: "app",
      host: "db.example.com",
      password: "p@ss",
      port: "6543",
      srv: false,
      tlsMode: "require",
      type: "postgresql",
      username: "u",
    });
  });

  it("accepts the postgresql scheme and fills the default port", () => {
    expect(
      parseConnectionUrl("postgresql://neon:pw@ep-cool.neon.tech/neondb")
    ).toMatchObject({
      database: "neondb",
      port: "5432",
      tlsMode: null,
      type: "postgresql",
    });
  });

  it("decodes an encoded colon and at sign in the password", () => {
    expect(
      parseConnectionUrl("mysql://root:a%3Ab%40c@127.0.0.1:3307/shop")
    ).toMatchObject({
      host: "127.0.0.1",
      password: "a:b@c",
      port: "3307",
      type: "mysql",
      username: "root",
    });
  });

  it("maps mariadb to MySQL", () => {
    expect(parseConnectionUrl("mariadb://u@maria.internal/app")).toMatchObject({
      database: "app",
      port: "3306",
      type: "mysql",
      username: "u",
    });
  });

  it.each([
    ["disable", "off"],
    ["allow", "require"],
    ["prefer", "require"],
    ["require", "require"],
    ["verify-ca", "verify"],
    ["verify-full", "verify"],
  ])("maps sslmode=%s to %s", (sslMode, tlsMode) => {
    expect(
      parseConnectionUrl(`postgres://u:p@db.example.com/app?sslmode=${sslMode}`)
        ?.tlsMode
    ).toBe(tlsMode);
  });

  it("reads ssl=true and tls=true as require", () => {
    expect(
      parseConnectionUrl("mysql://u:p@db.example.com/app?ssl=true")?.tlsMode
    ).toBe("require");
    expect(
      parseConnectionUrl("mongodb://u:p@db.example.com:27017/app?tls=true")
        ?.tlsMode
    ).toBe("require");
    expect(
      parseConnectionUrl("mongodb://u:p@db.example.com/app?tls=false")?.tlsMode
    ).toBe("off");
  });

  it("reads a MongoDB URL with authSource", () => {
    expect(
      parseConnectionUrl(
        "mongodb://admin:secret@mongo.internal:27018/orders?authSource=admin"
      )
    ).toMatchObject({
      authSource: "admin",
      database: "orders",
      port: "27018",
      srv: false,
      type: "mongodb",
    });
  });

  it("reads mongodb+srv as SRV with TLS", () => {
    expect(
      parseConnectionUrl(
        "mongodb+srv://app:p%40ss@cluster0.abcde.mongodb.net/shop?retryWrites=true&w=majority&authSource=admin"
      )
    ).toStrictEqual({
      authSource: "admin",
      database: "shop",
      host: "cluster0.abcde.mongodb.net",
      password: "p@ss",
      port: "27017",
      srv: true,
      tlsMode: "require",
      type: "mongodb",
      username: "app",
    });
  });

  it("keeps the first host of a replica set list", () => {
    expect(
      parseConnectionUrl(
        "mongodb://u:p@a.example.com:27017,b.example.com:27017/app?replicaSet=rs0"
      )
    ).toMatchObject({ host: "a.example.com", port: "27017" });
  });

  it("reads redis and rediss, with the path as the database index", () => {
    expect(parseConnectionUrl("redis://localhost:6380/2")).toMatchObject({
      database: "2",
      host: "localhost",
      port: "6380",
      tlsMode: null,
      type: "redis",
    });
    expect(
      parseConnectionUrl("rediss://default:tok@eu1.upstash.io:6379")
    ).toMatchObject({
      database: "0",
      password: "tok",
      tlsMode: "require",
      type: "redis",
      username: "default",
    });
  });

  it("reads a bracketed IPv6 host", () => {
    expect(parseConnectionUrl("postgres://u@[::1]:5433/app")).toMatchObject({
      host: "::1",
      port: "5433",
    });
  });

  it("ignores unknown query parameters and fragments", () => {
    expect(
      parseConnectionUrl(
        "postgres://u:p@db.example.com/app?application_name=x&connect_timeout=5#top"
      )
    ).toMatchObject({ database: "app", tlsMode: null });
  });

  it.each([
    "",
    "db.example.com",
    "localhost:5432",
    "not a url",
    "https://example.com/app",
    "postgres://",
    "postgres://u:p@/app",
    "postgres://u:p@host:port/app",
    "clickhouse://default@ch.example.com:8443/default",
  ])("returns null for %j", (text) => {
    expect(parseConnectionUrl(text)).toBeNull();
  });

  it("keeps a malformed escape as typed", () => {
    expect(
      parseConnectionUrl("postgres://u:100%@db.example.com/app")?.password
    ).toBe("100%");
  });
});
