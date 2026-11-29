import type {
  ConnectionParams,
  Driver,
  Pool,
  TestConnectionResult,
} from "@conch/core";
import type { ResolvedTls } from "@conch/core/tls";
import type { MongoClientOptions } from "mongodb";

import { resolveTls } from "@conch/core/tls";
import { MongoClient } from "mongodb";

import { mapMongoError, MongoPool } from "./pool.ts";

const SERVER_SELECTION_TIMEOUT_MS = 10_000;

export function buildMongoUri(params: ConnectionParams): string {
  const auth = params.username
    ? `${encodeURIComponent(params.username)}${
        params.password ? `:${encodeURIComponent(params.password)}` : ""
      }@`
    : "";
  if (params.srv) {
    return `mongodb+srv://${auth}${params.host}/`;
  }
  return `mongodb://${auth}${params.host}:${params.port}/`;
}

const applyTls = (
  options: MongoClientOptions,
  params: ConnectionParams,
  tls: ResolvedTls
): void => {
  if (tls.mode === "verify") {
    options.tls = true;
    if (tls.ca !== null) {
      options.ca = tls.ca;
    }
  } else if (tls.mode === "require" || params.trustServerCertificate) {
    options.tls = true;
    options.tlsAllowInvalidCertificates = true;
  }
  if (options.tls && params.tlsServerName) {
    options.servername = params.tlsServerName;
  }
};

export function buildMongoClientOptions(
  params: ConnectionParams,
  appName: string,
  tls: ResolvedTls
): MongoClientOptions {
  const options: MongoClientOptions = {
    appName,
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
  };
  if (params.authSource) {
    options.authSource = params.authSource;
  }
  if (params.ssh) {
    options.directConnection = true;
  }
  applyTls(options, params, tls);
  return options;
}

async function openClient(
  params: ConnectionParams,
  appName: string
): Promise<MongoClient> {
  const tls = await resolveTls(params.tls);
  try {
    return new MongoClient(
      buildMongoUri(params),
      buildMongoClientOptions(params, appName, tls)
    );
  } catch (error) {
    throw mapMongoError(error);
  }
}

async function safeClose(client: MongoClient): Promise<void> {
  try {
    await client.close();
  } catch {
    // already closing
  }
}

export class MongoDriver implements Driver {
  readonly dbType = "mongodb";

  async testConnection(
    params: ConnectionParams
  ): Promise<TestConnectionResult> {
    const start = performance.now();
    const client = await openClient(params, this.dbType);
    try {
      await client.connect();
      await client.db(params.database || "admin").command({ ping: 1 });
      return {
        latencyMs: Math.round(performance.now() - start),
        message: `${this.dbType} connection successful`,
        success: true,
      };
    } catch (error) {
      throw mapMongoError(error);
    } finally {
      await safeClose(client);
    }
  }

  async connect(_id: string, params: ConnectionParams): Promise<Pool> {
    const client = await openClient(params, this.dbType);
    try {
      await client.connect();
      await client.db(params.database || "admin").command({ ping: 1 });
    } catch (error) {
      await safeClose(client);
      throw mapMongoError(error);
    }
    return new MongoPool(client, params.database || "admin");
  }
}
