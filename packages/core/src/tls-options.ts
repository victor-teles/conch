import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import type { ConnectionParams, TlsOptions } from "./types.ts";

import { DbError } from "./error.ts";

export const MAX_CA_CERT_BYTES = 1024 * 1024;
const MAX_CA_PATH_LENGTH = 4096;

export const TlsOptionsSchema = z.strictObject({
  caCertPath: z.string().max(MAX_CA_PATH_LENGTH).nullable().optional(),
  mode: z.enum(["off", "require", "verify"]),
});

const ConnectionTlsSchema = z.object({
  srv: z.boolean().nullable().optional(),
  tls: TlsOptionsSchema.nullable().optional(),
});

export const parseConnectionTls = (
  params: ConnectionParams
): ConnectionParams => {
  const parsed = ConnectionTlsSchema.safeParse({
    srv: params.srv,
    tls: params.tls,
  });
  if (!parsed.success) {
    throw new DbError("INVALID_TLS", "The TLS settings are not valid.");
  }
  return {
    ...params,
    srv: parsed.data.srv ?? null,
    tls: parsed.data.tls ?? null,
  };
};

export type ResolvedTls =
  | { mode: "off" }
  | { mode: "require" }
  | { mode: "verify"; ca: string | null };

const caError = (filePath: string, problem: string): DbError =>
  new DbError("TLS_CA_INVALID", `The CA certificate ${filePath} ${problem}.`);

const statFile = async (filePath: string) => {
  try {
    return await fs.stat(filePath);
  } catch {
    throw caError(filePath, "could not be found");
  }
};

export const readCaCert = async (filePath: string): Promise<string> => {
  if (!path.isAbsolute(filePath)) {
    throw caError(filePath, "needs an absolute path");
  }
  const stats = await statFile(filePath);
  if (!stats.isFile()) {
    throw caError(filePath, "is not a file");
  }
  if (stats.size > MAX_CA_CERT_BYTES) {
    throw caError(filePath, "is larger than 1 MB");
  }
  const text = await fs.readFile(filePath, "utf8");
  if (!text.includes("-----BEGIN CERTIFICATE-----")) {
    throw caError(filePath, "is not a PEM certificate");
  }
  return text;
};

export const resolveTls = async (
  tls?: TlsOptions | null
): Promise<ResolvedTls> => {
  const mode = tls?.mode ?? "off";
  if (mode !== "verify") {
    return { mode };
  }
  const caPath = tls?.caCertPath?.trim();
  return { ca: caPath ? await readCaCert(caPath) : null, mode };
};

export interface NodeTlsOptions {
  rejectUnauthorized: boolean;
  ca?: string;
  servername?: string;
}

const checkedTlsOptions = (tls: ResolvedTls): NodeTlsOptions | null => {
  if (tls.mode === "off") {
    return null;
  }
  if (tls.mode === "require") {
    return { rejectUnauthorized: false };
  }
  return tls.ca === null
    ? { rejectUnauthorized: true }
    : { ca: tls.ca, rejectUnauthorized: true };
};

export const nodeTlsOptions = (
  tls: ResolvedTls,
  serverName?: string | null
): NodeTlsOptions | null => {
  const options = checkedTlsOptions(tls);
  return options && serverName
    ? { ...options, servername: serverName }
    : options;
};
