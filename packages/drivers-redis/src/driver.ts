import type {
  ConnectionParams,
  Driver,
  Pool,
  TestConnectionResult,
} from "@conch/core";
import type { ResolvedTls } from "@conch/core/tls";
import type { RedisOptions } from "ioredis";

import { nodeTlsOptions, resolveTls, tlsFailure } from "@conch/core/tls";
import Redis from "ioredis";

import { mapRedisError, parseDbIndex, RedisPool } from "./pool";

export { parseDbIndex } from "./pool.ts";

export function buildRedisOptions(
  params: ConnectionParams,
  connectionName: string,
  tls: ResolvedTls
): RedisOptions {
  const options: RedisOptions = {
    connectionName,
    db: parseDbIndex(params.database),
    enableOfflineQueue: false,
    host: params.host,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    password: params.password || undefined,
    port: params.port,
    username: params.username || undefined,
  };
  const tlsOptions = nodeTlsOptions(tls, params.tlsServerName);
  if (tlsOptions) {
    options.tls = tlsOptions;
  }
  return options;
}

async function safeQuit(client: Redis): Promise<void> {
  try {
    await client.quit();
  } catch {
    try {
      client.disconnect();
    } catch {
      // already disconnected
    }
  }
}

async function openClient(
  params: ConnectionParams,
  connectionName: string
): Promise<Redis> {
  const tls = await resolveTls(params.tls);
  try {
    return new Redis(buildRedisOptions(params, connectionName, tls));
  } catch (error) {
    throw mapRedisError(error);
  }
}

// ioredis rejects a failed handshake as "Connection is closed."; only the error event has the cause.
async function connectAndPing(client: Redis): Promise<void> {
  let lastError: unknown = null;
  const remember = (error: unknown) => {
    lastError = error;
  };
  client.on("error", remember);
  try {
    await client.connect();
    await client.ping();
  } catch (error) {
    throw mapRedisError(tlsFailure(lastError) ?? error);
  } finally {
    client.off("error", remember);
  }
}

export class RedisDriver implements Driver {
  readonly dbType = "redis";

  async testConnection(
    params: ConnectionParams
  ): Promise<TestConnectionResult> {
    const start = performance.now();
    const client = await openClient(params, this.dbType);
    try {
      await connectAndPing(client);
      return {
        latencyMs: Math.round(performance.now() - start),
        message: `${this.dbType} connection successful`,
        success: true,
      };
    } catch (error) {
      throw mapRedisError(error);
    } finally {
      await safeQuit(client);
    }
  }

  async connect(_id: string, params: ConnectionParams): Promise<Pool> {
    const client = await openClient(params, this.dbType);
    try {
      await connectAndPing(client);
    } catch (error) {
      await safeQuit(client);
      throw mapRedisError(error);
    }
    return new RedisPool(client, parseDbIndex(params.database));
  }
}
