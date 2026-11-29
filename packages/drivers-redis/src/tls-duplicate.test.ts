import Redis from "ioredis";
import { describe, expect, it } from "vitest";

import { buildRedisOptions } from "./driver.ts";

describe("redis read clients", () => {
  it("inherit TLS from the client they duplicate", () => {
    const base = new Redis(
      buildRedisOptions(
        {
          database: "0",
          host: "redis.example.com",
          password: "",
          port: 6380,
          type: "redis",
          username: "",
        },
        "redis",
        { mode: "require" }
      )
    );
    const reader = base.duplicate({ db: 3, lazyConnect: true });
    expect(reader.options.tls).toStrictEqual({ rejectUnauthorized: false });
    expect(reader.options.db).toBe(3);
    reader.disconnect();
    base.disconnect();
  });
});
