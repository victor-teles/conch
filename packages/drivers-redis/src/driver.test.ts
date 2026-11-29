import type { ConnectionParams } from "@conch/core";
import type * as IORedis from "ioredis";

import { DbError } from "@conch/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RedisMock = vi.hoisted(() => vi.fn());

vi.mock<typeof IORedis>(
  import("ioredis"),
  () =>
    ({
      Redis: RedisMock,
      default: RedisMock,
    }) as unknown as typeof IORedis
);

const { RedisDriver, buildRedisOptions, parseDbIndex } =
  await import("./driver.ts");
const { RedisPool } = await import("./pool.ts");

const params = (overrides: Partial<ConnectionParams> = {}): ConnectionParams =>
  ({
    database: "0",
    host: "localhost",
    password: "",
    port: 6379,
    type: "redis",
    username: "",
    ...overrides,
  }) as ConnectionParams;

interface FakeClient {
  connect: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  ping: ReturnType<typeof vi.fn>;
  quit: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

const defaultPing = async () => {
  await Promise.resolve();
  return "PONG";
};

const buildFakeClient = (
  pingImpl: () => Promise<unknown> = defaultPing
): FakeClient => ({
  connect: vi.fn(async () => {
    await Promise.resolve();
  }),
  disconnect: vi.fn(),
  off: vi.fn(),
  on: vi.fn(),
  ping: vi.fn(pingImpl),
  quit: vi.fn(async () => {
    await Promise.resolve();
    return "OK";
  }),
});

const stubReturn = (value: unknown) =>
  function stubReturn() {
    return value;
  };

const stubThrow = (err: unknown) =>
  function stubThrow() {
    throw err;
  };

describe("parseDbIndex", () => {
  it("parses a numeric string", () => {
    expect(parseDbIndex("3")).toBe(3);
  });

  it("returns 0 for empty string", () => {
    expect(parseDbIndex("")).toBe(0);
  });

  it("returns 0 for whitespace", () => {
    expect(parseDbIndex("   ")).toBe(0);
  });

  it("returns 0 for non-numeric input", () => {
    expect(parseDbIndex("nope")).toBe(0);
  });

  it("returns 0 for negative values", () => {
    expect(parseDbIndex("-1")).toBe(0);
  });
});

describe("buildRedisOptions", () => {
  const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

  it("keeps the pre-TLS options for a connection without tls", () => {
    expect(
      buildRedisOptions(
        params({ database: "2", password: "secret", username: "default" }),
        "redis",
        { mode: "off" }
      )
    ).toStrictEqual({
      connectionName: "redis",
      db: 2,
      enableOfflineQueue: false,
      host: "localhost",
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      password: "secret",
      port: 6379,
      username: "default",
    });
  });

  it("encrypts without checking the certificate for require", () => {
    expect(
      buildRedisOptions(params(), "redis", { mode: "require" }).tls
    ).toStrictEqual({ rejectUnauthorized: false });
  });

  it("checks the certificate for verify, with or without a CA", () => {
    expect(
      buildRedisOptions(params(), "redis", { ca: null, mode: "verify" }).tls
    ).toStrictEqual({ rejectUnauthorized: true });
    expect(
      buildRedisOptions(params(), "redis", { ca: PEM, mode: "verify" }).tls
    ).toStrictEqual({ ca: PEM, rejectUnauthorized: true });
  });
});

describe("redisDriver", () => {
  beforeEach(() => {
    RedisMock.mockReset();
  });

  afterEach(() => {
    RedisMock.mockReset();
  });

  it("identifies as redis", () => {
    expect(new RedisDriver().dbType).toBe("redis");
  });
});

describe("redisDriver.testConnection", () => {
  beforeEach(() => {
    RedisMock.mockReset();
  });

  it("constructs a Redis client with host, port, db, and credentials", async () => {
    const fake = buildFakeClient();
    RedisMock.mockImplementation(stubReturn(fake));

    await new RedisDriver().testConnection(
      params({
        database: "5",
        host: "redis.example.com",
        password: "secret",
        port: 6380,
        username: "alice",
      })
    );

    expect(RedisMock).toHaveBeenCalledOnce();
    expect(RedisMock).toHaveBeenCalledWith(
      expect.objectContaining({
        db: 5,
        host: "redis.example.com",
        password: "secret",
        port: 6380,
        username: "alice",
      })
    );
    expect(RedisMock.mock.calls[0]?.[0]).not.toHaveProperty("tls");
  });

  it("passes the TLS mode to the client", async () => {
    const fake = buildFakeClient();
    RedisMock.mockImplementation(stubReturn(fake));

    await new RedisDriver().testConnection(
      params({ tls: { mode: "require" } })
    );

    expect(RedisMock).toHaveBeenCalledWith(
      expect.objectContaining({ tls: { rejectUnauthorized: false } })
    );
  });

  it("explains a certificate failure that ioredis reports as a closed connection", async () => {
    const fake = buildFakeClient();
    fake.connect.mockImplementation(async () => {
      await Promise.resolve();
      const [, onError] = fake.on.mock.calls[0] as [
        string,
        (error: unknown) => void,
      ];
      onError(
        Object.assign(new Error("unable to verify the first certificate"), {
          code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
        })
      );
      throw new Error("Connection is closed.");
    });
    RedisMock.mockImplementation(stubReturn(fake));

    await expect(
      new RedisDriver().testConnection(params({ tls: { mode: "verify" } }))
    ).rejects.toMatchObject({ code: "TLS_CERTIFICATE" });
    expect(fake.off).toHaveBeenCalledWith("error", expect.any(Function));
  });

  it("returns success with a non-negative latency on a healthy probe", async () => {
    const fake = buildFakeClient();
    RedisMock.mockImplementation(stubReturn(fake));

    const result = await new RedisDriver().testConnection(params());
    expect(result.success).toBeTruthy();
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.message.toLowerCase()).toContain("redis");
    expect(fake.connect).toHaveBeenCalledOnce();
    expect(fake.ping).toHaveBeenCalledOnce();
  });

  it("rejects with DbError and tears down the client when connect fails", async () => {
    const fake = buildFakeClient();
    fake.connect.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    RedisMock.mockImplementation(stubReturn(fake));

    let caught: unknown;
    try {
      await new RedisDriver().testConnection(params());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).message).toBe("ECONNREFUSED");
    expect(fake.ping).not.toHaveBeenCalled();
    expect(fake.quit).toHaveBeenCalledWith();
  });

  it("quits the client after a successful probe", async () => {
    const fake = buildFakeClient();
    RedisMock.mockImplementation(stubReturn(fake));

    await new RedisDriver().testConnection(params());
    expect(fake.quit).toHaveBeenCalledWith();
  });

  it("wraps probe errors in DbError and still tears down the client", async () => {
    const fake = buildFakeClient(async () => {
      await Promise.resolve();
      throw new Error("auth failed");
    });
    RedisMock.mockImplementation(stubReturn(fake));

    let caught: unknown;
    try {
      await new RedisDriver().testConnection(params());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).message).toBe("auth failed");
    expect(fake.quit).toHaveBeenCalledWith();
  });

  it("falls back to disconnect when quit throws", async () => {
    const fake = buildFakeClient();
    fake.quit.mockRejectedValueOnce(new Error("connection lost"));
    RedisMock.mockImplementation(stubReturn(fake));

    await new RedisDriver().testConnection(params());
    expect(fake.disconnect).toHaveBeenCalledWith();
  });

  it("wraps construction failures in DbError", async () => {
    RedisMock.mockImplementation(stubThrow(new Error("invalid options")));
    let caught: unknown;
    try {
      await new RedisDriver().testConnection(params());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).message).toBe("invalid options");
  });
});

describe("redisDriver.connect", () => {
  beforeEach(() => {
    RedisMock.mockReset();
  });

  it("returns a RedisPool after a healthy probe", async () => {
    const fake = buildFakeClient();
    RedisMock.mockImplementation(stubReturn(fake));

    const pool = await new RedisDriver().connect("conn-1", params());
    expect(pool).toBeInstanceOf(RedisPool);
    expect(fake.connect).toHaveBeenCalledOnce();
    expect(fake.ping).toHaveBeenCalledOnce();
    expect(fake.quit).not.toHaveBeenCalled();
  });

  it("rejects with DbError and tears down the client when connect fails", async () => {
    const fake = buildFakeClient();
    fake.connect.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    RedisMock.mockImplementation(stubReturn(fake));

    let caught: unknown;
    try {
      await new RedisDriver().connect("conn-1", params());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).message).toBe("ECONNREFUSED");
    expect(fake.ping).not.toHaveBeenCalled();
    expect(fake.quit).toHaveBeenCalledWith();
  });

  it("rejects with DbError and tears down the client when the probe fails", async () => {
    const fake = buildFakeClient(async () => {
      await Promise.resolve();
      throw new Error("WRONGPASS");
    });
    RedisMock.mockImplementation(stubReturn(fake));

    let caught: unknown;
    try {
      await new RedisDriver().connect("conn-1", params());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).message).toBe("WRONGPASS");
    expect(fake.quit).toHaveBeenCalledWith();
  });

  it("wraps construction failures in DbError without calling ping", async () => {
    RedisMock.mockImplementation(stubThrow(new Error("dns failure")));
    let caught: unknown;
    try {
      await new RedisDriver().connect("conn-1", params());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DbError);
    expect((caught as DbError).message).toBe("dns failure");
  });
});

describe("buildRedisOptions through an SSH tunnel", () => {
  it("names the real host for TLS", () => {
    const options = buildRedisOptions(
      params({
        host: "127.0.0.1",
        port: 50_000,
        tlsServerName: "cache.internal",
      }),
      "redis",
      { ca: null, mode: "verify" }
    );
    expect(options.host).toBe("127.0.0.1");
    expect(options.tls).toStrictEqual({
      rejectUnauthorized: true,
      servername: "cache.internal",
    });
  });
});
