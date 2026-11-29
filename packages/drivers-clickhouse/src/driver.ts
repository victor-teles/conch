import type { ClickHouseClientConfigOptions } from "@clickhouse/client";
import type {
  ConnectionParams,
  Driver,
  Pool,
  TestConnectionResult,
} from "@conch/core";
import type { ResolvedTls } from "@conch/core/tls";

import { createClient } from "@clickhouse/client";
import { resolveTls } from "@conch/core/tls";
import { Agent } from "node:https";

import { ClickhousePool, mapClickhouseError } from "./pool.ts";

const CONNECT_TIMEOUT_MS = 10_000;

function bracketIfIPv6(host: string): string {
  if (host.startsWith("[") || !host.includes(":")) {
    return host;
  }
  return `[${host}]`;
}

function tlsConfig(
  tls: ResolvedTls,
  serverName: string | null | undefined
): ClickHouseClientConfigOptions {
  if (tls.mode === "off") {
    return {};
  }
  const sni = serverName ? { servername: serverName } : {};
  if (tls.mode === "require") {
    return {
      http_agent: new Agent({
        keepAlive: true,
        rejectUnauthorized: false,
        ...sni,
      }),
    };
  }
  if (serverName) {
    return {
      http_agent: new Agent({
        keepAlive: true,
        rejectUnauthorized: true,
        ...sni,
        ...(tls.ca === null ? {} : { ca: tls.ca }),
      }),
    };
  }
  return tls.ca === null ? {} : { tls: { ca_cert: Buffer.from(tls.ca) } };
}

export function buildClickhouseConfig(
  params: ConnectionParams,
  tls: ResolvedTls
): ClickHouseClientConfigOptions {
  const scheme = tls.mode === "off" ? "http" : "https";
  return {
    password: params.password,
    request_timeout: CONNECT_TIMEOUT_MS,
    url: `${scheme}://${bracketIfIPv6(params.host)}:${params.port}`,
    username: params.username,
    ...tlsConfig(tls, params.tlsServerName),
  };
}

export class ClickhouseDriver implements Driver {
  readonly dbType = "clickhouse";

  async testConnection(
    params: ConnectionParams
  ): Promise<TestConnectionResult> {
    const start = performance.now();
    const tls = await resolveTls(params.tls);
    const client = createClient({
      ...buildClickhouseConfig(params, tls),
      database: params.database,
    });
    try {
      const result = await client.ping({ select: true });
      if (!result.success) {
        throw mapClickhouseError(result.error);
      }
      return {
        latencyMs: Math.round(performance.now() - start),
        message: `${this.dbType} connection successful`,
        success: true,
      };
    } catch (error) {
      throw mapClickhouseError(error);
    } finally {
      try {
        await client.close();
      } catch {
        // best-effort
      }
    }
  }

  async connect(_id: string, params: ConnectionParams): Promise<Pool> {
    const tls = await resolveTls(params.tls);
    const configFor = (database: string): ClickHouseClientConfigOptions => ({
      ...buildClickhouseConfig(params, tls),
      application: this.dbType,
      database,
    });
    const client = createClient(configFor(params.database));
    try {
      const result = await client.ping({ select: true });
      if (!result.success) {
        throw mapClickhouseError(result.error);
      }
    } catch (error) {
      try {
        await client.close();
      } catch {
        // best-effort
      }
      throw mapClickhouseError(error);
    }
    return new ClickhousePool({
      clientFor: (database) => createClient(configFor(database)),
      defaultClient: client,
      defaultDatabase: params.database,
    });
  }
}
