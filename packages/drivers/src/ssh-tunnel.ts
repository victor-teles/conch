import type { SshTunnelOptions } from "@conch/core";

import { DbError } from "@conch/core";
import { parseSshOptions, SshHostSchema } from "@conch/core/connection-options";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";

import { resolveSshPath } from "./ssh-path.ts";

export const TUNNEL_OPEN_TIMEOUT_MS = 15_000;
export const TUNNEL_KILL_AFTER_MS = 2000;
const POLL_INTERVAL_MS = 100;
const PROBE_TIMEOUT_MS = 1000;
const STDERR_LIMIT = 4096;
const MESSAGE_LIMIT = 300;
const LOOPBACK = "127.0.0.1";

export interface TunnelTarget {
  host: string;
  port: number;
}

export interface Tunnel {
  localPort: number;
  closed: Promise<void>;
  close(): Promise<void>;
}

export interface TunnelProcess {
  readonly stderr: {
    on(event: "data", listener: (chunk: Buffer | string) => void): unknown;
  } | null;
  once(event: "exit", listener: () => void): unknown;
  once(event: "error", listener: (error: Error) => void): unknown;
  kill(signal: NodeJS.Signals): boolean;
}

export interface TunnelDeps {
  sshPath(): string;
  spawn(command: string, args: readonly string[]): TunnelProcess;
  pickFreePort(): Promise<number>;
  canConnect(port: number): Promise<boolean>;
  now(): number;
  sleep(ms: number): Promise<void>;
}

const IPV6_TARGET = /^[0-9A-Fa-f:.]+$/u;

const forwardTarget = (host: string): string => {
  const bare =
    host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (bare.includes(":") && IPV6_TARGET.test(bare)) {
    return `[${bare}]`;
  }
  if (SshHostSchema.safeParse(bare).success) {
    return bare;
  }
  throw new DbError(
    "INVALID_SSH",
    "The database host can't be reached through an SSH tunnel."
  );
};

const validPort = (port: number): number => {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new DbError("INVALID_SSH", "The database port is not valid.");
  }
  return port;
};

export const sshArguments = (
  ssh: SshTunnelOptions,
  target: TunnelTarget,
  localPort: number
): string[] => [
  "-N",
  "-L",
  `${LOOPBACK}:${validPort(localPort)}:${forwardTarget(target.host)}:${validPort(target.port)}`,
  "-o",
  "BatchMode=yes",
  "-o",
  "ExitOnForwardFailure=yes",
  "-o",
  "ConnectTimeout=10",
  "-o",
  "ServerAliveInterval=30",
  "-o",
  "ServerAliveCountMax=3",
  "-o",
  "StrictHostKeyChecking=yes",
  "-o",
  "UpdateHostKeys=no",
  "-o",
  "ControlMaster=no",
  "-o",
  "ControlPath=none",
  ...(ssh.port ? ["-p", String(ssh.port)] : []),
  ...(ssh.identityFile ? ["-i", ssh.identityFile] : []),
  ...(ssh.user ? ["-l", ssh.user] : []),
  "--",
  ssh.host,
];

const lastLine = (stderr: string): string | null => {
  const lines = stderr
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const line = lines.at(-1);
  return line ? line.slice(0, MESSAGE_LIMIT) : null;
};

export const tunnelFailure = (stderr: string, host: string): DbError => {
  if (stderr.includes("REMOTE HOST IDENTIFICATION HAS CHANGED")) {
    return new DbError(
      "SSH_HOST_KEY_CHANGED",
      `The SSH host key for ${host} has changed. Check with the server's owner before you trust it.`
    );
  }
  if (stderr.includes("Host key verification failed")) {
    return new DbError(
      "SSH_HOST_UNKNOWN",
      `This SSH host is not in your known hosts. Run \`ssh ${host}\` once in a terminal, then try again.`
    );
  }
  if (stderr.includes("Permission denied")) {
    return new DbError(
      "SSH_AUTH_FAILED",
      "SSH refused the key. Check that the key is in your ssh-agent or set an identity file."
    );
  }
  if (stderr.includes("Could not resolve hostname")) {
    return new DbError("SSH_HOST_NOT_FOUND", "SSH could not find that host.");
  }
  return new DbError(
    "SSH_FAILED",
    lastLine(stderr) ?? "The SSH tunnel closed before it opened."
  );
};

const pickFreePort = async (): Promise<number> => {
  const server = net.createServer();
  server.listen(0, LOOPBACK);
  await once(server, "listening");
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  server.close();
  await once(server, "close");
  return port;
};

const canConnect = (port: number): Promise<boolean> => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const socket = net.connect({ host: LOOPBACK, port });
  const finish = (open: boolean) => {
    socket.destroy();
    resolve(open);
  };
  socket.setTimeout(PROBE_TIMEOUT_MS, () => finish(false));
  socket.once("connect", () => finish(true));
  socket.once("error", () => finish(false));
  return promise;
};

const liveProcesses = new Set<TunnelProcess>();
const killLiveProcesses = () => {
  for (const child of liveProcesses) {
    child.kill("SIGTERM");
  }
};

const spawnSsh = (command: string, args: readonly string[]): TunnelProcess => {
  const child = spawn(command, args, {
    env: process.env,
    shell: false,
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });
  if (liveProcesses.size === 0) {
    process.once("exit", killLiveProcesses);
  }
  liveProcesses.add(child);
  child.once("exit", () => {
    liveProcesses.delete(child);
    if (liveProcesses.size === 0) {
      process.off("exit", killLiveProcesses);
    }
  });
  return child;
};

export const defaultTunnelDeps: TunnelDeps = {
  canConnect,
  now: () => Date.now(),
  pickFreePort,
  sleep: async (ms) => {
    await delay(ms);
  },
  spawn: spawnSsh,
  sshPath: () => resolveSshPath(),
};

const collectStderr = (child: TunnelProcess) => {
  let text = "";
  child.stderr?.on("data", (chunk) => {
    text = `${text}${String(chunk)}`.slice(-STDERR_LIMIT);
  });
  return () => text;
};

interface Exit {
  done: boolean;
  spawnError: Error | null;
}

const watchExit = (child: TunnelProcess, exit: Exit): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<void>();
  child.once("exit", () => {
    exit.done = true;
    resolve();
  });
  child.once("error", (error) => {
    exit.done = true;
    exit.spawnError = error;
    resolve();
  });
  return promise;
};

export const openTunnel = async (
  options: SshTunnelOptions,
  target: TunnelTarget,
  deps: TunnelDeps = defaultTunnelDeps
): Promise<Tunnel> => {
  const ssh = parseSshOptions(options);
  const sshPath = deps.sshPath();
  const localPort = await deps.pickFreePort();
  const args = sshArguments(ssh, target, localPort);
  const child = deps.spawn(sshPath, args);
  const stderr = collectStderr(child);
  const exit: Exit = { done: false, spawnError: null };
  const closed = watchExit(child, exit);

  const close = async (): Promise<void> => {
    if (exit.done) {
      return;
    }
    child.kill("SIGTERM");
    const outcome = await Promise.race([
      closed.then(() => "exited" as const),
      deps.sleep(TUNNEL_KILL_AFTER_MS).then(() => "running" as const),
    ]);
    if (outcome === "running") {
      child.kill("SIGKILL");
      await closed;
    }
  };

  const failure = (): DbError =>
    exit.spawnError
      ? new DbError("SSH_FAILED", `Conch could not start ${sshPath}.`)
      : tunnelFailure(stderr(), ssh.host);

  const deadline = deps.now() + TUNNEL_OPEN_TIMEOUT_MS;
  while (!exit.done) {
    if (await deps.canConnect(localPort)) {
      return { close, closed, localPort };
    }
    if (deps.now() >= deadline) {
      await close();
      throw new DbError("SSH_TIMEOUT", "The SSH tunnel did not open in time.");
    }
    await Promise.race([deps.sleep(POLL_INTERVAL_MS), closed]);
  }
  throw failure();
};
