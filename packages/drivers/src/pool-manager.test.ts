import type { ConnectionParams, Pool, SshTunnelOptions } from "@conch/core";

import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";

import type { PoolManagerDeps } from "./pool-manager.ts";
import type { Tunnel, TunnelTarget } from "./ssh-tunnel.ts";

import { ConnectionPoolManager, testConnection } from "./pool-manager.ts";

vi.mock(import("./registry.ts"), () => ({ getDriver: vi.fn() }));

const params = (
  overrides: Partial<ConnectionParams> = {}
): ConnectionParams => ({
  database: "app",
  host: "db.internal",
  password: "secret",
  port: 5432,
  tls: { mode: "verify" },
  type: "postgresql",
  username: "app",
  ...overrides,
});

const TUNNELLED = { ssh: { host: "bastion" } };

const settle = async () => {
  await delay(0);
};

const fakePool = (log: string[] = []): Pool =>
  ({
    close: vi.fn(async () => {
      log.push("pool");
      await settle();
    }),
  }) as unknown as Pool;

interface FakeTunnel extends Tunnel {
  exit(): void;
  closeCalls: number;
}

const fakeTunnel = (localPort: number, log: string[]): FakeTunnel => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const tunnel: FakeTunnel = {
    close: async () => {
      log.push("tunnel");
      tunnel.closeCalls += 1;
      resolve();
      await settle();
    },
    closeCalls: 0,
    closed: promise,
    exit: () => resolve(),
    localPort,
  };
  return tunnel;
};

const setup = (
  connect: (params: ConnectionParams) => Promise<Pool>,
  log: string[] = []
) => {
  const tunnels: FakeTunnel[] = [];
  const opened: { ssh: SshTunnelOptions; target: TunnelTarget }[] = [];
  const driver = {
    connect: vi.fn((_id: string, resolved: ConnectionParams) =>
      connect(resolved)
    ),
    testConnection: vi.fn(async (_params: ConnectionParams) => {
      await settle();
      return { latencyMs: 3, message: "ok", success: true };
    }),
  };
  const deps: PoolManagerDeps = {
    driverFor: () => driver,
    openTunnel: async (ssh, target) => {
      opened.push({ ssh, target });
      const tunnel = fakeTunnel(50_000 + tunnels.length, log);
      tunnels.push(tunnel);
      await settle();
      return tunnel;
    },
  };
  return {
    deps,
    driver,
    manager: new ConnectionPoolManager(deps),
    opened,
    tunnels,
  };
};

const connects =
  (...pools: Pool[]) =>
  async (): Promise<Pool> => {
    await settle();
    return pools.shift() ?? fakePool();
  };

const refuses = async (): Promise<Pool> => {
  await settle();
  throw new Error("refused");
};

describe("connection pool manager", () => {
  it("connects directly without a tunnel", async () => {
    const pool = fakePool();
    const { driver, manager, opened } = setup(connects(pool));
    await manager.connect("c1", params());
    expect(opened).toHaveLength(0);
    expect(driver.connect).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ host: "db.internal", port: 5432, ssh: null })
    );
    expect(manager.getPool("c1")).toBe(pool);
  });

  it("hands the driver 127.0.0.1, the local port and the real host as TLS name", async () => {
    const { driver, manager, opened } = setup(connects());
    await manager.connect(
      "c1",
      params({ ssh: { host: "bastion", user: "me" } })
    );
    expect(opened).toStrictEqual([
      {
        ssh: { host: "bastion", identityFile: null, port: null, user: "me" },
        target: { host: "db.internal", port: 5432 },
      },
    ]);
    expect(driver.connect).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        host: "127.0.0.1",
        port: 50_000,
        tlsServerName: "db.internal",
      })
    );
  });

  it("refuses an invalid tunnel before opening it", async () => {
    const { manager, opened } = setup(connects());
    await expect(
      manager.connect("c1", params({ ssh: { host: "-oProxyCommand=sh" } }))
    ).rejects.toThrow("The SSH tunnel settings are not valid.");
    expect(opened).toHaveLength(0);
  });

  it("closes the tunnel when the driver fails", async () => {
    const { manager, tunnels } = setup(refuses);
    await expect(manager.connect("c1", params(TUNNELLED))).rejects.toThrow(
      "refused"
    );
    expect(tunnels[0]?.closeCalls).toBe(1);
    expect(manager.has("c1")).toBeFalsy();
  });

  it("drops and closes the pool when its tunnel exits", async () => {
    const pool = fakePool();
    const { manager, tunnels } = setup(connects(pool));
    await manager.connect("c1", params(TUNNELLED));
    tunnels[0]?.exit();
    await settle();
    expect(manager.has("c1")).toBeFalsy();
    expect(pool.close).toHaveBeenCalledOnce();
  });

  it("keeps a newer pool when an old tunnel exits late", async () => {
    const newer = fakePool();
    const { manager, tunnels } = setup(connects(fakePool(), newer));
    await manager.connect("c1", params(TUNNELLED));
    await manager.connect("c1", params(TUNNELLED));
    await settle();
    expect(tunnels[0]?.closeCalls).toBe(1);
    expect(manager.getPool("c1")).toBe(newer);
  });

  it("disconnect closes the pool, then the tunnel", async () => {
    const log: string[] = [];
    const { manager } = setup(connects(fakePool(log)), log);
    await manager.connect("c1", params(TUNNELLED));
    await manager.disconnect("c1");
    expect(log).toStrictEqual(["pool", "tunnel"]);
    expect(manager.has("c1")).toBeFalsy();
  });

  it("closeAll closes every pool and tunnel", async () => {
    const tunnelled = fakePool();
    const direct = fakePool();
    const { manager, tunnels } = setup(connects(tunnelled, direct));
    await manager.connect("c1", params(TUNNELLED));
    await manager.connect("c2", params());
    await manager.closeAll();
    expect(tunnelled.close).toHaveBeenCalledOnce();
    expect(direct.close).toHaveBeenCalledOnce();
    expect(tunnels[0]?.closeCalls).toBe(1);
    expect(manager.has("c1")).toBeFalsy();
    expect(manager.has("c2")).toBeFalsy();
  });
});

describe("testConnection", () => {
  it("opens a tunnel, tests through it and closes it", async () => {
    const { deps, driver, tunnels } = setup(connects());
    await expect(
      testConnection(params(TUNNELLED), deps)
    ).resolves.toMatchObject({ success: true });
    expect(driver.testConnection).toHaveBeenCalledWith(
      expect.objectContaining({ host: "127.0.0.1", port: 50_000 })
    );
    expect(tunnels[0]?.closeCalls).toBe(1);
  });

  it("closes the tunnel when the test fails", async () => {
    const { deps, driver, tunnels } = setup(connects());
    driver.testConnection.mockRejectedValueOnce(new Error("bad password"));
    await expect(testConnection(params(TUNNELLED), deps)).rejects.toThrow(
      "bad password"
    );
    expect(tunnels[0]?.closeCalls).toBe(1);
  });
});
