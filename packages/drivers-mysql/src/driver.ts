import type {
  ConnectionParams,
  Driver,
  Pool,
  TestConnectionResult,
} from "@conch/core";
import type { ResolvedTls } from "@conch/core/tls";
import type { PoolOptions } from "mysql2/promise";

import { nodeTlsOptions, resolveTls } from "@conch/core/tls";
import { createPool } from "mysql2/promise";
import net from "node:net";

import { mapMysqlError, MysqlPool } from "./pool.ts";

const CONNECT_TIMEOUT_MS = 10_000;

export function buildPoolOptions(
  params: ConnectionParams,
  tls: ResolvedTls
): PoolOptions {
  const options: PoolOptions = {
    bigNumberStrings: true,
    connectTimeout: CONNECT_TIMEOUT_MS,
    database: params.database,
    // Dates as the server writes them: a JavaScript date would move them by this
    // Mac's time zone.
    dateStrings: true,
    decimalNumbers: false,
    host: params.host,
    multipleStatements: false,
    password: params.password,
    port: params.port,
    supportBigNumbers: true,
    user: params.username,
    waitForConnections: true,
  };
  const ssl = nodeTlsOptions(tls);
  if (ssl) {
    options.ssl =
      tls.mode === "verify" ? { ...ssl, verifyIdentity: true } : ssl;
  }
  const serverName = params.tlsServerName;
  if (ssl && serverName) {
    options.host = serverName;
    options.stream = () => net.connect(params.port, params.host);
  }
  return options;
}

export class MysqlDriver implements Driver {
  readonly dbType = "mysql";

  async testConnection(
    params: ConnectionParams
  ): Promise<TestConnectionResult> {
    const start = performance.now();
    const tls = await resolveTls(params.tls);
    const pool = createPool({
      ...buildPoolOptions(params, tls),
      connectionLimit: 1,
    });
    try {
      await pool.query("SELECT 1");
      return {
        latencyMs: Math.round(performance.now() - start),
        message: `${this.dbType} connection successful`,
        success: true,
      };
    } catch (error) {
      throw mapMysqlError(error);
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
    const pool = createPool({
      ...buildPoolOptions(params, tls),
      connectAttributes: { program_name: this.dbType },
      connectionLimit: 5,
    });
    try {
      await pool.query("SELECT 1");
    } catch (error) {
      try {
        await pool.end();
      } catch {
        // pool may already be ending
      }
      throw mapMysqlError(error);
    }
    return new MysqlPool(pool, params.database);
  }
}
