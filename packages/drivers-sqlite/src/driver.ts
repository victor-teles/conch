import type {
  ConnectionParams,
  Driver,
  Pool,
  TestConnectionResult,
} from "@conch/core";
import type { Database as BunDatabase } from "bun:sqlite";

import { DbError } from "@conch/core";
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";

import { mapSqliteError, SqlitePool } from "./pool.ts";

const MEMORY = ":memory:";

export function resolvePath(params: ConnectionParams): string {
  const path = params.database?.trim();
  return path && path.length > 0 ? path : MEMORY;
}

function openDatabase(params: ConnectionParams): BunDatabase {
  const path = resolvePath(params);
  try {
    return new Database(path, { readwrite: true });
  } catch (error) {
    throw path === MEMORY || existsSync(path)
      ? mapSqliteError(error)
      : new DbError("FILE_NOT_FOUND", `There is no database file at ${path}.`);
  }
}

function safeClose(db: BunDatabase): void {
  try {
    db.close();
  } catch {
    // already closed
  }
}

function probe(db: BunDatabase): void {
  try {
    db.query("SELECT 1").get();
  } catch (error) {
    throw mapSqliteError(error);
  }
}

export class SqliteDriver implements Driver {
  readonly dbType = "sqlite";

  async testConnection(
    params: ConnectionParams
  ): Promise<TestConnectionResult> {
    const start = performance.now();
    const db = openDatabase(params);
    try {
      probe(db);
      return await Promise.resolve({
        latencyMs: Math.round(performance.now() - start),
        message: `${this.dbType} connection successful`,
        success: true,
      });
    } finally {
      safeClose(db);
    }
  }

  async connect(_id: string, params: ConnectionParams): Promise<Pool> {
    const db = openDatabase(params);
    try {
      probe(db);
    } catch (error) {
      safeClose(db);
      throw error;
    }
    return await Promise.resolve(
      new SqlitePool(
        db,
        this.dbType,
        resolvePath(params) === MEMORY ? null : () => openDatabase(params)
      )
    );
  }
}
