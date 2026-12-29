import fs from "node:fs/promises";
import { z } from "zod";

import type { ConnectionParams, SshTunnelOptions } from "./types.ts";

import { DbError } from "./error.ts";
import { isAbsoluteFilePath } from "./windows-paths.ts";

const MAX_IDENTITY_PATH_LENGTH = 4096;

export const SSH_TUNNEL_TYPES: ReadonlySet<string> = new Set([
  "clickhouse",
  "mongodb",
  "mssql",
  "mysql",
  "postgresql",
  "redis",
]);

export const SshHostSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,252}$/u);

export const SshTunnelOptionsSchema = z.strictObject({
  host: SshHostSchema,
  identityFile: z
    .string()
    .max(MAX_IDENTITY_PATH_LENGTH)
    .regex(/^[^\n\r]+$/u)
    .refine((value) => !value.includes("\u0000") && isAbsoluteFilePath(value))
    .nullable()
    .optional(),
  port: z.number().int().min(1).max(65_535).nullable().optional(),
  user: z
    .string()
    .regex(/^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$/u)
    .nullable()
    .optional(),
});

const invalid = (message: string): DbError =>
  new DbError("INVALID_SSH", message);

export const parseSshOptions = (value: unknown): SshTunnelOptions => {
  const parsed = SshTunnelOptionsSchema.safeParse(value);
  if (!parsed.success) {
    throw invalid("The SSH tunnel settings are not valid.");
  }
  return {
    host: parsed.data.host,
    identityFile: parsed.data.identityFile ?? null,
    port: parsed.data.port ?? null,
    user: parsed.data.user ?? null,
  };
};

export const parseSshTunnel = (
  params: Pick<ConnectionParams, "type" | "srv" | "ssh">
): SshTunnelOptions | null => {
  if (params.ssh === undefined || params.ssh === null) {
    return null;
  }
  if (!SSH_TUNNEL_TYPES.has(params.type)) {
    throw invalid("SSH tunnels work with server databases only.");
  }
  if (params.srv) {
    throw invalid("SSH tunnels don't work with MongoDB SRV connections.");
  }
  return parseSshOptions(params.ssh);
};

const identityError = (filePath: string, problem: string): DbError =>
  new DbError(
    "SSH_IDENTITY_INVALID",
    `The identity file ${filePath} ${problem}.`
  );

export const assertIdentityFile = async (filePath: string): Promise<void> => {
  if (!isAbsoluteFilePath(filePath)) {
    throw identityError(filePath, "needs an absolute path");
  }
  const stats = await fs.stat(filePath).catch(() => null);
  if (!stats) {
    throw identityError(filePath, "could not be found");
  }
  if (!stats.isFile()) {
    throw identityError(filePath, "is not a file");
  }
};

export const resolveSshTunnel = async (
  params: Pick<ConnectionParams, "type" | "srv" | "ssh">
): Promise<SshTunnelOptions | null> => {
  const ssh = parseSshTunnel(params);
  if (ssh?.identityFile) {
    await assertIdentityFile(ssh.identityFile);
  }
  return ssh;
};
