import type {
  ConnectionParams,
  Driver,
  Pool,
  SshTunnelOptions,
  TestConnectionResult,
} from "@conch/core";

import { DbError } from "@conch/core";
import { resolveSshTunnel } from "@conch/core/connection-options";

import type { Tunnel, TunnelTarget } from "./ssh-tunnel.ts";

import { getDriver } from "./registry.ts";
import { openTunnel } from "./ssh-tunnel.ts";

export interface PoolManagerDeps {
  driverFor(type: string): Pick<Driver, "connect" | "testConnection">;
  openTunnel(ssh: SshTunnelOptions, target: TunnelTarget): Promise<Tunnel>;
}

const defaultDeps: PoolManagerDeps = {
  driverFor: getDriver,
  openTunnel: (ssh, target) => openTunnel(ssh, target),
};

interface Entry {
  pool: Pool;
  tunnel: Tunnel | null;
}

async function safeClose(pool: Pool): Promise<void> {
  try {
    await pool.close();
  } catch {
    // best-effort: pool may already be closing
  }
}

async function closeTunnel(tunnel: Tunnel | null): Promise<void> {
  try {
    await tunnel?.close();
  } catch {
    // best-effort: ssh may already be gone
  }
}

async function closeEntry({ pool, tunnel }: Entry): Promise<void> {
  await safeClose(pool);
  await closeTunnel(tunnel);
}

export const tunnelledParams = (
  params: ConnectionParams,
  tunnel: Tunnel
): ConnectionParams => ({
  ...params,
  host: "127.0.0.1",
  port: tunnel.localPort,
  tlsServerName: params.host,
});

const through = async <T>(
  params: ConnectionParams,
  deps: PoolManagerDeps,
  run: (params: ConnectionParams) => Promise<T>
): Promise<{ tunnel: Tunnel | null; value: T }> => {
  const ssh = await resolveSshTunnel(params);
  if (!ssh) {
    return { tunnel: null, value: await run({ ...params, ssh: null }) };
  }
  const tunnel = await deps.openTunnel(ssh, {
    host: params.host,
    port: params.port,
  });
  try {
    return { tunnel, value: await run(tunnelledParams(params, tunnel)) };
  } catch (error) {
    await closeTunnel(tunnel);
    throw error;
  }
};

export const testConnection = async (
  params: ConnectionParams,
  deps: PoolManagerDeps = defaultDeps
): Promise<TestConnectionResult> => {
  const { tunnel, value } = await through(params, deps, (resolved) =>
    deps.driverFor(resolved.type).testConnection(resolved)
  );
  await closeTunnel(tunnel);
  return value;
};

export class ConnectionPoolManager {
  readonly #entries = new Map<string, Entry>();
  readonly #deps: PoolManagerDeps;

  constructor(deps: PoolManagerDeps = defaultDeps) {
    this.#deps = deps;
  }

  async connect(connectionId: string, params: ConnectionParams): Promise<void> {
    await this.disconnect(connectionId);
    const { tunnel, value: pool } = await through(
      params,
      this.#deps,
      (resolved) =>
        this.#deps.driverFor(resolved.type).connect(connectionId, resolved)
    );
    this.#register(connectionId, { pool, tunnel });
  }

  #register(connectionId: string, entry: Entry): void {
    const previous = this.#entries.get(connectionId);
    this.#entries.set(connectionId, entry);
    if (previous) {
      closeEntry(previous);
    }
    if (entry.tunnel) {
      this.#dropWhenClosed(connectionId, entry, entry.tunnel);
    }
  }

  async #dropWhenClosed(
    connectionId: string,
    entry: Entry,
    tunnel: Tunnel
  ): Promise<void> {
    await tunnel.closed;
    if (this.#entries.get(connectionId) !== entry) {
      return;
    }
    this.#entries.delete(connectionId);
    safeClose(entry.pool);
  }

  async disconnect(connectionId: string): Promise<void> {
    const entry = this.#entries.get(connectionId);
    if (!entry) {
      return;
    }
    this.#entries.delete(connectionId);
    await closeEntry(entry);
  }

  getPool(connectionId: string): Pool {
    const entry = this.#entries.get(connectionId);
    if (!entry) {
      throw new DbError(
        "NOT_CONNECTED",
        `No active connection for id ${connectionId}`
      );
    }
    return entry.pool;
  }

  has(connectionId: string): boolean {
    return this.#entries.has(connectionId);
  }

  // ssh is stopped first and synchronously, so a quit that does not wait
  // still leaves no tunnel behind.
  async closeAll(): Promise<void> {
    const entries = [...this.#entries.values()];
    this.#entries.clear();
    const tunnels = entries.map(({ tunnel }) => closeTunnel(tunnel));
    await Promise.all([
      ...entries.map(({ pool }) => safeClose(pool)),
      ...tunnels,
    ]);
  }
}
