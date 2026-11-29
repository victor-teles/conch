import type { DatabaseType } from "@/lib/connections";
import type { SshTunnelOptions } from "@/lib/ipc";

import type { FormState } from "./connection-form-state";

const SSH_ENGINES = new Set<DatabaseType>([
  "clickhouse",
  "mongodb",
  "mssql",
  "mysql",
  "postgresql",
  "redis",
]);

export const offersSsh = (form: FormState): boolean =>
  SSH_ENGINES.has(form.type) && !(form.type === "mongodb" && form.srv);

const MAX_PORT = 65_535;

const sshPort = (raw: string): number | null => {
  const value = raw.trim();
  return value ? Number(value) : null;
};

export const sshProblem = (form: FormState): string | null => {
  if (!offersSsh(form) || !form.sshHost.trim()) {
    return null;
  }
  const port = sshPort(form.sshPort);
  if (
    port !== null &&
    !(Number.isInteger(port) && port > 0 && port <= MAX_PORT)
  ) {
    return "SSH port must be between 1 and 65535";
  }
  return null;
};

export const sshOptionsOf = (form: FormState): SshTunnelOptions | undefined => {
  const host = form.sshHost.trim();
  if (!offersSsh(form) || !host) {
    return undefined;
  }
  return {
    host,
    identityFile: form.sshIdentityFile.trim() || null,
    port: sshPort(form.sshPort),
    user: form.sshUser.trim() || null,
  };
};
