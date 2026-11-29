import type { DatabaseType } from "@/lib/connections";
import type { TlsMode, TlsOptions } from "@/lib/ipc";

import { DEFAULT_PORTS } from "@/lib/connections";

import type { FormState } from "./connection-form-state";
import type { ParsedConnectionUrl } from "./parse-connection-url";

export const TLS_ENGINES = new Set<DatabaseType>([
  "postgresql",
  "mysql",
  "redis",
  "clickhouse",
  "mongodb",
]);

const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "::1", "[::1]"]);
const CLICKHOUSE_PORT = String(DEFAULT_PORTS.clickhouse);
const CLICKHOUSE_TLS_PORT = "8443";

export const defaultTlsMode = (host: string): TlsMode =>
  LOCAL_HOSTS.has(host.trim().toLowerCase()) ? "off" : "require";

const clickhousePort = (form: FormState, tlsMode: TlsMode): string => {
  if (form.type !== "clickhouse") {
    return form.port;
  }
  if (tlsMode !== "off" && form.port === CLICKHOUSE_PORT) {
    return CLICKHOUSE_TLS_PORT;
  }
  if (tlsMode === "off" && form.port === CLICKHOUSE_TLS_PORT) {
    return CLICKHOUSE_PORT;
  }
  return form.port;
};

export const withTlsMode = (form: FormState, tlsMode: TlsMode): FormState => ({
  ...form,
  port: clickhousePort(form, tlsMode),
  tlsMode,
});

export const withHost = (form: FormState, host: string): FormState => {
  const next = { ...form, host };
  return form.tlsModeTouched ? next : withTlsMode(next, defaultTlsMode(host));
};

export const withSrv = (form: FormState, srv: boolean): FormState => {
  const next = { ...form, srv };
  return srv && form.tlsMode === "off" ? withTlsMode(next, "require") : next;
};

const nameFor = (form: FormState, parsed: ParsedConnectionUrl): string => {
  if (form.name.trim()) {
    return form.name;
  }
  return parsed.type === "redis" || !parsed.database
    ? parsed.host
    : parsed.database;
};

export const withConnectionUrl = (
  form: FormState,
  parsed: ParsedConnectionUrl
): FormState => ({
  ...form,
  authSource: parsed.authSource,
  database: parsed.database,
  host: parsed.host,
  name: nameFor(form, parsed),
  password: parsed.password,
  port: parsed.port,
  srv: parsed.srv,
  tlsMode: parsed.tlsMode ?? defaultTlsMode(parsed.host),
  tlsModeTouched: parsed.tlsMode !== null,
  type: parsed.type,
  username: parsed.username,
});

export const tlsOptionsOf = (form: FormState): TlsOptions | undefined => {
  if (!TLS_ENGINES.has(form.type)) {
    return undefined;
  }
  const caCertPath = form.caCertPath.trim();
  return form.tlsMode === "verify" && caCertPath
    ? { caCertPath, mode: "verify" }
    : { mode: form.tlsMode };
};
