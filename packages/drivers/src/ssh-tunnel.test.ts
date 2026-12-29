import { DbError } from "@conch/core";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";

import type { TunnelDeps, TunnelProcess } from "./ssh-tunnel.ts";

import { SSH_PATH } from "./ssh-path.ts";
import {
  openTunnel,
  sshArguments,
  TUNNEL_KILL_AFTER_MS,
  TUNNEL_OPEN_TIMEOUT_MS,
} from "./ssh-tunnel.ts";

const TARGET = { host: "db.internal", port: 5432 };
const LOCAL_PORT = 50_123;

class FakeSsh implements TunnelProcess {
  readonly signals: NodeJS.Signals[] = [];
  exitOn: NodeJS.Signals[] = ["SIGTERM", "SIGKILL"];
  readonly #data: ((chunk: Buffer | string) => void)[] = [];
  readonly #exit: (() => void)[] = [];
  readonly #error: ((error: Error) => void)[] = [];
  readonly stderr = {
    on: (_event: "data", listener: (chunk: Buffer | string) => void) => {
      this.#data.push(listener);
    },
  };

  once(event: "exit", listener: () => void): void;
  once(event: "error", listener: (error: Error) => void): void;
  once(event: "exit" | "error", listener: (error: Error) => void): void {
    (event === "exit" ? this.#exit : this.#error).push(listener);
  }

  kill(signal: NodeJS.Signals): boolean {
    this.signals.push(signal);
    if (this.exitOn.includes(signal)) {
      queueMicrotask(() => this.exit());
    }
    return true;
  }

  exit(): void {
    for (const listener of this.#exit.splice(0)) {
      listener();
    }
  }

  failToStart(error: Error): void {
    for (const listener of this.#error.splice(0)) {
      listener(error);
    }
  }

  fail(stderr: string): void {
    for (const listener of this.#data) {
      listener(Buffer.from(stderr));
    }
    this.exit();
  }
}

type Probe = (attempt: number, child: FakeSsh) => boolean;

interface Harness {
  child: FakeSsh;
  deps: TunnelDeps;
  spawned: { command: string; args: readonly string[] }[];
  clock: { now: number };
}

const harness = (probe: Probe): Harness => {
  const child = new FakeSsh();
  const clock = { now: 0 };
  const spawned: Harness["spawned"] = [];
  let attempt = 0;
  const deps: TunnelDeps = {
    canConnect: async () => {
      attempt += 1;
      await delay(0);
      return probe(attempt, child);
    },
    now: () => clock.now,
    pickFreePort: async () => {
      await delay(0);
      return LOCAL_PORT;
    },
    sleep: async (ms) => {
      clock.now += ms;
      await delay(0);
    },
    spawn: (command, args) => {
      spawned.push({ args, command });
      return child;
    },
    sshPath: () => SSH_PATH,
  };
  return { child, clock, deps, spawned };
};

const opensOnThirdProbe: Probe = (attempt) => attempt >= 3;
const opensAtOnce: Probe = () => true;
const neverOpens: Probe = () => false;
const failsOnSecondProbe =
  (stderr: string): Probe =>
  (attempt, child) => {
    if (attempt === 2) {
      child.fail(stderr);
    }
    return false;
  };
const failsToStart: Probe = (_attempt, child) => {
  child.failToStart(new Error("ENOENT"));
  return false;
};

const COMMON_OPTIONS = [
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
];

describe("sshArguments", () => {
  it("builds the minimal forward with -- before the host", () => {
    expect(sshArguments({ host: "bastion" }, TARGET, LOCAL_PORT)).toStrictEqual(
      [
        "-N",
        "-L",
        "127.0.0.1:50123:db.internal:5432",
        ...COMMON_OPTIONS,
        "--",
        "bastion",
      ]
    );
  });

  it("adds port, identity file and user before --", () => {
    expect(
      sshArguments(
        {
          host: "bastion.example.com",
          identityFile: "/Users/me/.ssh/id_ed25519",
          port: 2222,
          user: "ec2-user",
        },
        TARGET,
        LOCAL_PORT
      )
    ).toStrictEqual([
      "-N",
      "-L",
      "127.0.0.1:50123:db.internal:5432",
      ...COMMON_OPTIONS,
      "-p",
      "2222",
      "-i",
      "/Users/me/.ssh/id_ed25519",
      "-l",
      "ec2-user",
      "--",
      "bastion.example.com",
    ]);
  });

  it("brackets an IPv6 target", () => {
    const args = sshArguments(
      { host: "bastion" },
      { host: "::1", port: 5432 },
      1
    );
    expect(args[2]).toBe("127.0.0.1:1:[::1]:5432");
  });

  it.each(["db.internal:22:evil", "db internal", "-db", ""])(
    "refuses the target host %j",
    (host) => {
      expect(() =>
        sshArguments({ host: "bastion" }, { host, port: 5432 }, LOCAL_PORT)
      ).toThrow("The database host can't be reached through an SSH tunnel.");
    }
  );
});

describe("openTunnel", () => {
  it("spawns ssh with an argument list and resolves once the port accepts", async () => {
    const { deps, spawned } = harness(opensOnThirdProbe);
    const tunnel = await openTunnel(
      { host: "bastion", user: "me" },
      TARGET,
      deps
    );
    expect(tunnel.localPort).toBe(LOCAL_PORT);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toBe(SSH_PATH);
    expect(spawned[0]?.args).toStrictEqual(
      sshArguments({ host: "bastion", user: "me" }, TARGET, LOCAL_PORT)
    );
  });

  it("validates options before spawning", async () => {
    const { deps, spawned } = harness(opensAtOnce);
    await expect(
      openTunnel({ host: "-oProxyCommand=sh" }, TARGET, deps)
    ).rejects.toThrow("The SSH tunnel settings are not valid.");
    expect(spawned).toHaveLength(0);
  });

  it("reports a missing OpenSSH client before it spawns anything", async () => {
    const { deps, spawned } = harness(opensAtOnce);
    const missing = new DbError("SSH_NOT_INSTALLED", "Install OpenSSH.");
    await expect(
      openTunnel({ host: "bastion" }, TARGET, {
        ...deps,
        sshPath: () => {
          throw missing;
        },
      })
    ).rejects.toBe(missing);
    expect(spawned).toHaveLength(0);
  });

  it.each([
    [
      "Host key verification failed.\r\n",
      "SSH_HOST_UNKNOWN",
      "This SSH host is not in your known hosts. Run `ssh bastion` once in a terminal, then try again.",
    ],
    [
      "me@bastion: Permission denied (publickey).\n",
      "SSH_AUTH_FAILED",
      "SSH refused the key. Check that the key is in your ssh-agent or set an identity file.",
    ],
    [
      "ssh: Could not resolve hostname bastion: nodename nor servname provided\n",
      "SSH_HOST_NOT_FOUND",
      "SSH could not find that host.",
    ],
    [
      "@@@\nWARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\nHost key verification failed.\n",
      "SSH_HOST_KEY_CHANGED",
      "The SSH host key for bastion has changed. Check with the server's owner before you trust it.",
    ],
    [
      "debug noise\nchannel_setup_fwd_listener_tcpip: cannot listen to port: 50123\n\n",
      "SSH_FAILED",
      "channel_setup_fwd_listener_tcpip: cannot listen to port: 50123",
    ],
    ["", "SSH_FAILED", "The SSH tunnel closed before it opened."],
  ])(
    "rejects with a friendly message for %j",
    async (stderr, code, message) => {
      const { deps } = harness(failsOnSecondProbe(stderr));
      await expect(
        openTunnel({ host: "bastion" }, TARGET, deps)
      ).rejects.toMatchObject({ code, message });
    }
  );

  it("trims a long stderr line to 300 characters", async () => {
    const { deps } = harness(failsOnSecondProbe(`${"x".repeat(500)}\n`));
    await expect(
      openTunnel({ host: "bastion" }, TARGET, deps)
    ).rejects.toMatchObject({ message: "x".repeat(300) });
  });

  it("reports a failed spawn", async () => {
    const { deps } = harness(failsToStart);
    await expect(openTunnel({ host: "bastion" }, TARGET, deps)).rejects.toThrow(
      `Conch could not start ${SSH_PATH}.`
    );
  });

  it("times out and kills ssh", async () => {
    const { child, clock, deps } = harness(neverOpens);
    await expect(
      openTunnel({ host: "bastion" }, TARGET, deps)
    ).rejects.toMatchObject({
      code: "SSH_TIMEOUT",
      message: "The SSH tunnel did not open in time.",
    });
    expect(clock.now).toBeGreaterThanOrEqual(TUNNEL_OPEN_TIMEOUT_MS);
    expect(child.signals).toStrictEqual(["SIGTERM"]);
  });

  it("close() sends SIGTERM and resolves closed", async () => {
    const { child, deps } = harness(opensAtOnce);
    const tunnel = await openTunnel({ host: "bastion" }, TARGET, deps);
    await tunnel.close();
    await tunnel.closed;
    expect(child.signals).toStrictEqual(["SIGTERM"]);
    await tunnel.close();
    expect(child.signals).toStrictEqual(["SIGTERM"]);
  });

  it("close() escalates to SIGKILL when ssh ignores SIGTERM", async () => {
    const { child, clock, deps } = harness(opensAtOnce);
    child.exitOn = ["SIGKILL"];
    const tunnel = await openTunnel({ host: "bastion" }, TARGET, deps);
    await tunnel.close();
    expect(child.signals).toStrictEqual(["SIGTERM", "SIGKILL"]);
    expect(clock.now).toBe(TUNNEL_KILL_AFTER_MS);
  });

  it("closed resolves when ssh exits on its own", async () => {
    const { child, deps } = harness(opensAtOnce);
    const tunnel = await openTunnel({ host: "bastion" }, TARGET, deps);
    child.exit();
    await expect(tunnel.closed).resolves.toBeUndefined();
  });
});
