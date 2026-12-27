import type { DialectType } from "@conch/core/client";

import type { DatabaseConnection as IpcDatabaseConnection } from "@/lib/ipc";

import {
  addSampleDatabase as ipcAddSampleDatabase,
  getConnections as ipcGetConnections,
  saveConnections as ipcSaveConnections,
} from "@/lib/ipc";

export interface RunConfig {
  sandbox: boolean;
  maxRows: number | null;
  timeoutSecs: number;
}

export const DEFAULT_RUN_CONFIG: RunConfig = {
  maxRows: 100,
  sandbox: true,
  timeoutSecs: 30,
};

export type DatabaseType =
  | "postgresql"
  | "mysql"
  | "sqlite"
  | "mongodb"
  | "redis"
  | "clickhouse"
  | "duckdb"
  | "mssql";

export type ConnectionEnvironment = "dev" | "staging" | "prod";

export type ConnectionColor =
  | "honey"
  | "denim"
  | "moss"
  | "plum"
  | "clay"
  | "stone";

export interface DatabaseConnection extends Omit<
  IpcDatabaseConnection,
  "type" | "color" | "environment"
> {
  type: DatabaseType;
  color?: ConnectionColor;
  environment?: ConnectionEnvironment;
  piiRedaction?: boolean;
  customPiiPatterns?: string[];
  runConfig?: Partial<RunConfig>;
}

export const DEFAULT_PORTS: Record<DatabaseType, number> = {
  clickhouse: 8123,
  duckdb: 0,
  mongodb: 27_017,
  mssql: 1433,
  mysql: 3306,
  postgresql: 5432,
  redis: 6379,
  sqlite: 0,
};

const SQL_DIALECTS: Partial<Record<DatabaseType, DialectType>> = {
  clickhouse: "clickhouse",
  duckdb: "duckdb",
  mssql: "tsql",
  mysql: "mysql",
  postgresql: "postgresql",
  sqlite: "sqlite",
};

export const sqlDialectOf = (type: DatabaseType): DialectType | null =>
  SQL_DIALECTS[type] ?? null;

export const isSqlDatabase = (type: DatabaseType): boolean =>
  sqlDialectOf(type) !== null;

const normalizeConnection = (
  raw: Partial<DatabaseConnection> & Pick<DatabaseConnection, "id">
): DatabaseConnection =>
  ({
    ...raw,
    lastConnectedAt: raw.lastConnectedAt ?? null,
    pinned: raw.pinned ?? false,
  }) as DatabaseConnection;

export const getConnections = async (): Promise<DatabaseConnection[]> => {
  const connections = await ipcGetConnections();
  return connections.map((c) =>
    normalizeConnection(c as unknown as DatabaseConnection)
  );
};

export const addSampleConnection = async (): Promise<DatabaseConnection> => {
  const connection = await ipcAddSampleDatabase();
  return normalizeConnection(connection as unknown as DatabaseConnection);
};

const writeConnections = async (
  connections: DatabaseConnection[]
): Promise<void> => {
  await ipcSaveConnections(connections as unknown as IpcDatabaseConnection[]);
};

export const saveConnection = async (
  connection: DatabaseConnection
): Promise<void> => {
  const connections = await getConnections();
  connections.push(normalizeConnection(connection));
  await writeConnections(connections);
};

export const updateConnection = async (
  updated: DatabaseConnection
): Promise<void> => {
  const current = await getConnections();
  const connections = current.map((c) =>
    c.id === updated.id ? normalizeConnection(updated) : c
  );
  await writeConnections(connections);
};

export const deleteConnection = async (id: string): Promise<void> => {
  const current = await getConnections();
  const connections = current.filter((c) => c.id !== id);
  await writeConnections(connections);
};

export const togglePinConnection = async (id: string): Promise<void> => {
  const current = await getConnections();
  const connections = current.map((c) =>
    c.id === id ? { ...c, pinned: !c.pinned } : c
  );
  await writeConnections(connections);
};

export const markConnectionUsed = async (id: string): Promise<void> => {
  const current = await getConnections();
  const connections = current.map((connection) =>
    connection.id === id
      ? { ...connection, lastConnectedAt: new Date().toISOString() }
      : connection
  );
  await writeConnections(connections);
};

export const resolveRunConfig = (connection: DatabaseConnection): RunConfig => {
  const merged = { ...DEFAULT_RUN_CONFIG, ...connection.runConfig };
  return {
    ...merged,
    timeoutSecs: merged.timeoutSecs ?? DEFAULT_RUN_CONFIG.timeoutSecs,
  };
};

export const isPiiRedactionEnabled = (
  connection: DatabaseConnection
): boolean => {
  if (connection.piiRedaction !== undefined) {
    return connection.piiRedaction;
  }
  return connection.environment === "prod";
};

export const connectionIdentityKey = (connection: DatabaseConnection): string =>
  JSON.stringify([
    connection.id,
    connection.type,
    connection.host,
    connection.port,
    connection.database,
    connection.username,
    connection.password,
    connection.authSource ?? null,
    connection.trustServerCertificate ?? null,
    connection.tls ?? null,
    connection.srv ?? null,
    connection.ssh ?? null,
  ]);
