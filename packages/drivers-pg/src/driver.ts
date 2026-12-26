import type {
  ConnectionParams,
  Driver,
  Pool,
  TestConnectionResult,
} from "@conch/core";
import type { ResolvedTls } from "@conch/core/tls";
import type { PoolConfig } from "pg";

import { nodeTlsOptions, resolveTls } from "@conch/core/tls";
import { Pool as PgPool } from "pg";

import { mapPgError, PostgresPool } from "./pool.ts";
import { exactTypes } from "./type-parsers.ts";

export function buildPgConfig(
  params: ConnectionParams,
  tls: ResolvedTls
): PoolConfig {
  const config: PoolConfig = {
    database: params.database,
    host: params.host,
    password: params.password,
    port: params.port,
    user: params.username,
  };
  const ssl = nodeTlsOptions(tls, params.tlsServerName);
  if (ssl) {
    config.ssl = ssl;
  }
  return config;
}

// An "error" event nobody listens to ends the process. pg emits one when the
// server drops a connection, idle or busy; the pool has already discarded it,
// so the next query opens another, and a query in flight rejects by itself.
const surviveDroppedConnections = (pool: PgPool, label: string): void => {
  const report = (error: Error): void => {
    console.warn(`[${label}] connection dropped: ${error.message}`);
  };
  pool.on("error", report);
  pool.on("connect", (client) => {
    client.on("error", report);
  });
};

export class PostgresDriver implements Driver {
  readonly dbType = "postgresql";

  async testConnection(
    params: ConnectionParams
  ): Promise<TestConnectionResult> {
    const start = performance.now();
    const tls = await resolveTls(params.tls);
    const pool = new PgPool({
      ...buildPgConfig(params, tls),
      connectionTimeoutMillis: 10_000,
      max: 1,
    });
    surviveDroppedConnections(pool, this.dbType);
    try {
      await pool.query("SELECT 1");
      return {
        latencyMs: Math.round(performance.now() - start),
        message: `${this.dbType} connection successful`,
        success: true,
      };
    } catch (error) {
      throw mapPgError(error);
    } finally {
      try {
        await pool.end();
      } catch {
        // pool may already be ending
      }
    }
  }

  async connect(_id: string, params: ConnectionParams): Promise<Pool> {
    const tls = await resolveTls(params.tls);
    const pool = new PgPool({
      ...buildPgConfig(params, tls),
      application_name: this.dbType,
      connectionTimeoutMillis: 10_000,
      keepAlive: true,
      max: 5,
      types: exactTypes,
    });
    surviveDroppedConnections(pool, this.dbType);
    try {
      await pool.query("SELECT 1");
    } catch (error) {
      try {
        await pool.end();
      } catch {
        // pool may already be ending
      }
      throw mapPgError(error);
    }
    return new PostgresPool(pool);
  }
}
