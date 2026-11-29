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
      max: 5,
    });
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
