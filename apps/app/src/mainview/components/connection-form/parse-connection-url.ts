import type { DatabaseType } from "@/lib/connections";
import type { TlsMode } from "@/lib/ipc";

import { DEFAULT_PORTS } from "@/lib/connections";

export interface ParsedConnectionUrl {
  type: DatabaseType;
  host: string;
  port: string;
  database: string;
  username: string;
  password: string;
  authSource: string;
  tlsMode: TlsMode | null;
  srv: boolean;
}

const SCHEMES: Record<string, DatabaseType> = {
  mariadb: "mysql",
  mongodb: "mongodb",
  "mongodb+srv": "mongodb",
  mysql: "mysql",
  postgres: "postgresql",
  postgresql: "postgresql",
  redis: "redis",
  rediss: "redis",
};

const URL_PATTERN = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/is;
const MAX_PORT = 65_535;

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const splitOnce = (text: string, separator: string): [string, string] => {
  const index = text.indexOf(separator);
  return index === -1
    ? [text, ""]
    : [text.slice(0, index), text.slice(index + separator.length)];
};

const parseHostPort = (
  authority: string
): { host: string; port: string } | null => {
  const [first = ""] = authority.split(",");
  const bracketed = /^\[([^\]]+)\](?::(\d*))?$/.exec(first);
  if (bracketed) {
    return { host: bracketed[1] ?? "", port: bracketed[2] ?? "" };
  }
  const colons = first.split(":").length - 1;
  if (colons > 1) {
    return { host: first, port: "" };
  }
  const [host, port] = splitOnce(first, ":");
  if (port !== "" && !/^\d+$/.test(port)) {
    return null;
  }
  return { host, port };
};

const validPort = (port: string, type: DatabaseType): string => {
  const value = Number(port);
  return Number.isInteger(value) && value > 0 && value <= MAX_PORT
    ? String(value)
    : String(DEFAULT_PORTS[type]);
};

const SSL_MODES: Record<string, TlsMode> = {
  disable: "off",
  "verify-ca": "verify",
  "verify-full": "verify",
};

const booleanTls = (value: string | null): TlsMode | null => {
  if (value === null) {
    return null;
  }
  return value.toLowerCase() === "true" ? "require" : "off";
};

const tlsFromQuery = (query: URLSearchParams): TlsMode | null => {
  const sslMode = query.get("sslmode");
  if (sslMode !== null) {
    return SSL_MODES[sslMode.toLowerCase()] ?? "require";
  }
  if (query.get("tlsAllowInvalidCertificates")?.toLowerCase() === "true") {
    return "require";
  }
  return booleanTls(query.get("tls")) ?? booleanTls(query.get("ssl"));
};

const TLS_SCHEMES = new Set(["mongodb+srv", "rediss"]);

const tlsFor = (scheme: string, query: URLSearchParams): TlsMode | null => {
  const fromQuery = tlsFromQuery(query);
  if (!TLS_SCHEMES.has(scheme)) {
    return fromQuery;
  }
  return fromQuery === "verify" ? "verify" : "require";
};

const databaseFor = (type: DatabaseType, path: string): string => {
  const database = decode(path.replace(/^\/+/, ""));
  if (type !== "redis") {
    return database;
  }
  return /^\d+$/.test(database) ? database : "0";
};

const parseSafely = (text: string): ParsedConnectionUrl | null => {
  const match = URL_PATTERN.exec(text.trim());
  const scheme = match?.[1]?.toLowerCase() ?? "";
  const type = SCHEMES[scheme];
  if (!(match && type)) {
    return null;
  }
  const [beforeFragment] = splitOnce(match[2] ?? "", "#");
  const [beforeQuery, queryText] = splitOnce(beforeFragment, "?");
  const at = beforeQuery.lastIndexOf("@");
  const userInfo = at === -1 ? "" : beforeQuery.slice(0, at);
  const [authority, pathText] = splitOnce(beforeQuery.slice(at + 1), "/");
  const hostPort = parseHostPort(authority);
  if (!hostPort?.host) {
    return null;
  }
  const [user, password] = splitOnce(userInfo, ":");
  const query = new URLSearchParams(queryText);
  return {
    authSource: query.get("authSource") ?? "",
    database: databaseFor(type, pathText),
    host: decode(hostPort.host),
    password: decode(password),
    port: validPort(hostPort.port, type),
    srv: scheme === "mongodb+srv",
    tlsMode: tlsFor(scheme, query),
    type,
    username: decode(user),
  };
};

export const parseConnectionUrl = (
  text: string
): ParsedConnectionUrl | null => {
  try {
    return parseSafely(text);
  } catch {
    return null;
  }
};
