# Plan 027: Reach databases behind a bastion through an SSH tunnel

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- packages/drivers/src packages/core/src/types.ts apps/app/src/bun/connection-access.ts apps/app/src/bun/write-permissions.ts apps/app/src/mainview/components/connection-form`
> and `git status --short` with the recorded current state. Plan 026 is expected
> to have changed these paths; reconcile with it. Pause if drift invalidates
> scope or a protected contract.

## Status

- **Priority**: P1 (launch blocker)
- **Effort**: M
- **Risk**: MED
- **Depends on**: `.factory/plans/026-tls-atlas-and-connection-urls.md`
- **Category**: direction
- **Planned at**: commit `9bc93682`, 2026-11-28 (clean tree)

## Why this matters

Production and staging databases usually accept connections only from inside a
private network, through a bastion host. Conch's user is a backend developer
debugging real data, and that data is exactly what they cannot reach today:
nothing in the codebase opens a tunnel. Every desktop database client they
already use has an SSH option, so its absence reads as "not a real tool".
After this plan a connection can name an SSH host, and Conch opens and owns the
tunnel for as long as it holds the connection.

## Decision recorded in this plan

**Conch runs the system `ssh` (`/usr/bin/ssh`), not an SSH library.**

- It honours `~/.ssh/config` (host aliases, `ProxyJump`, `IdentityAgent` for
  1Password and Secretive), the ssh-agent, and `known_hosts`, which is how
  developers already reach their bastions.
- It adds no dependency and no native module to the bun bundle.
- The cost: no password or passphrase prompt. Conch runs ssh with
  `BatchMode=yes`, so the key must be in the agent or unencrypted, and the host
  must already be in `known_hosts`. Conch never accepts an unknown host key on
  the user's behalf.

If the owner wants password-based SSH, that is a different plan (an SSH library
with its own known-hosts handling).

## Current state

- No file under `apps/app/src` or `packages` mentions SSH or tunnels.
- `packages/drivers/src/pool-manager.ts` — `ConnectionPoolManager` holds one
  `Pool` per connection id:

  ```ts
  async connect(connectionId: string, params: ConnectionParams): Promise<void> {
    const existing = this.#pools.get(connectionId);
    if (existing) {
      await safeClose(existing);
      this.#pools.delete(connectionId);
    }
    const pool = await getDriver(params.type).connect(connectionId, params);
    this.#pools.set(connectionId, pool);
  }
  ```

  `disconnect(id)` and `closeAll()` close pools. `packages/drivers/src/registry.ts`
  has `getDriver(type)`.

- `apps/app/src/bun/connection-access.ts:17-45` — `connectionParams()` and
  `ensurePool()`; every ask, widget run, lookup, watch and MCP call reaches a
  database through `ensurePool`.
- `apps/app/src/bun/rpc.ts:766-770` (`connectToDatabase`) and the
  `testConnection` handler take `ConnectionParams` from the renderer.
- `packages/core/src/types.ts:21` — `ConnectionParams` (after plan 026 it also
  has `tls` and `srv`).
- `apps/app/src/bun/write-permissions.ts:39-53` — `connectionIdentity()` hashes
  `type, host, port, database, username, authSource`. A write grant
  ("Allow write actions") is valid only while this identity is unchanged.
- `apps/app/src/bun/mcp-server/mcp-policy.ts` scrubs host, user and password
  from errors returned to MCP clients.
- Renderer form: `apps/app/src/mainview/components/connection-form/` (see plan
  026 for its files). `ai-context-section.tsx` is the exemplar for a
  collapsible section.
- The app is not sandboxed. A GUI app on macOS inherits launchd's
  `SSH_AUTH_SOCK`.

## Commands you will need

| Purpose           | Command                                      | Expected on success |
| ----------------- | -------------------------------------------- | ------------------- |
| Typecheck         | `bun run check-types`                        | exit 0              |
| Lint + format     | `bun run check`                              | exit 0              |
| Drivers tests     | `bun run --cwd packages/drivers test`        | all pass            |
| App unit tests    | `bun run --cwd apps/app test:unit <path>`    | all pass            |
| App browser tests | `bun run --cwd apps/app test:browser <path>` | all pass            |
| Everything, once  | `bun run --cwd apps/app test`                | all pass            |

## Implementation rules relevant to this plan

- TypeScript strict; no `any`; no unsafe casts; no comments unless the _why_
  is non-obvious.
- **Never build a shell command.** Spawn `/usr/bin/ssh` with an argument array
  (`node:child_process` `spawn`, no `shell`). Put `--` before the destination.
- **Validate every value that becomes an argument**, in bun, with zod:
  - host or alias: `^[A-Za-z0-9][A-Za-z0-9._-]{0,252}$`
  - user: `^[A-Za-z0-9._-]{1,64}$` (optional)
  - port: integer 1–65535 (optional)
  - identity file: absolute path to an existing regular file (optional)
    A value that starts with `-` must be impossible.
- Inject the process spawner as a port so tests never run a real `ssh`.
- Errors shown to the user come from ssh's stderr, trimmed to the last line and
  to 300 characters. Route them through `DbError` so the MCP scrubbing still
  applies; add the SSH host and user to what `mcp-policy.ts` scrubs.
- UI copy is plain: "SSH tunnel", "Uses your ssh config, agent and known
  hosts."

## Design

```ts
// on ConnectionParams and the stored DatabaseConnection
ssh?: SshTunnelOptions | null;

export interface SshTunnelOptions {
  host: string;          // host name or ~/.ssh/config alias
  port?: number | null;
  user?: string | null;
  identityFile?: string | null;
}
```

`packages/drivers/src/ssh-tunnel.ts`:

```ts
export interface Tunnel {
  localPort: number;
  closed: Promise<void>;   // resolves when ssh exits
  close(): Promise<void>;
}
export const openTunnel = (
  ssh: SshTunnelOptions,
  target: { host: string; port: number },
  deps?: TunnelDeps        // spawn, pickFreePort, canConnect, now
): Promise<Tunnel>;
```

1. Pick a free local port (listen on `127.0.0.1:0`, read the port, close).
2. Spawn:
   `ssh -N -L 127.0.0.1:<local>:<target.host>:<target.port>
-o BatchMode=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=10
-o ServerAliveInterval=30 -o ServerAliveCountMax=3
[-p port] [-i identityFile] [-l user] -- <host>`
3. Resolve when a TCP connect to the local port succeeds; reject when ssh exits
   first (with its stderr line) or after 15 s (kill ssh, "The SSH tunnel did
   not open in time.").
4. `close()` sends SIGTERM, then SIGKILL after 2 s.

Friendly messages for the common stderr lines:

| stderr contains                | Message                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `Host key verification failed` | "This SSH host is not in your known hosts. Run `ssh <host>` once in a terminal, then try again." |
| `Permission denied`            | "SSH refused the key. Check that the key is in your ssh-agent or set an identity file."          |
| `Could not resolve hostname`   | "SSH could not find that host."                                                                  |
| anything else                  | the trimmed stderr line                                                                          |

`ConnectionPoolManager` owns tunnels beside pools:

- `connect()`: when `params.ssh` is set, open the tunnel first, then call the
  driver with `host: "127.0.0.1"`, `port: tunnel.localPort`, and
  `tlsServerName: params.host` (new optional `ConnectionParams` field; each
  driver passes it as `servername` when TLS mode is `verify`, so certificate
  checks still use the real host name). If the driver fails, close the tunnel.
- `disconnect()` and `closeAll()` close the tunnel after the pool.
- When `tunnel.closed` resolves while the pool is still registered, drop and
  close the pool, so the next `ensurePool` reconnects instead of using a dead
  socket.
- A `testConnection` helper in the same package does open-tunnel → driver test
  → close-tunnel, and the bun `testConnection` handler uses it.

SSH is offered for PostgreSQL, MySQL, MSSQL, ClickHouse, MongoDB (not with
`srv`) and Redis. Not for SQLite or DuckDB.

**Write grants**: `connectionIdentity()` adds `ssh: { host, port, user }`
**only when a tunnel is set**, so existing grants keep their hash and adding or
changing a tunnel invalidates the grant, as changing the host does.

## Scope

**In scope**:

- `packages/drivers/src/ssh-tunnel.ts` (+ test), `packages/drivers/src/pool-manager.ts`
  (+ test), `packages/drivers/src/index.ts`
- `packages/core/src/types.ts`, `packages/core/src/persistence.ts` (types)
- The five TLS-capable drivers: pass `tlsServerName` as `servername`
- `apps/app/src/bun/connection-access.ts`, the `testConnection` and
  `connectToDatabase` handlers in `apps/app/src/bun/rpc.ts`,
  `apps/app/src/bun/write-permissions.ts` (+ test),
  `apps/app/src/bun/mcp-server/mcp-policy.ts` (+ test)
- `apps/app/src/mainview/components/connection-form/**`,
  `apps/app/src/mainview/lib/connections.ts`, the browser IPC stub
- `apps/app/e2e/connection-flow.spec.ts`
- `README.md`, `SECURITY.md` (one paragraph), `CHANGELOG.md`
- `.factory/validation/027-ssh-tunnels.md` (create)

**Out of scope**:

- Password or passphrase prompts, an SSH library, `SSH_ASKPASS`.
- Accepting or storing host keys.
- Tunnels for MCP servers or HTTP endpoints (plan 018 sources).
- Windows and Linux paths to `ssh`.

## Git workflow

- Feature branch (`feat/027-ssh-tunnels`, or the operator's current branch).
  Never commit to `main`.
- Commit only if authorized: `Reach databases through an SSH tunnel (plan 027)`.
- Do not push or open a PR unless instructed.

## Steps

### Step 1: `openTunnel` with injected ports

Write `ssh-tunnel.ts` and its tests with a fake spawner (an `EventEmitter` with
`stderr`, `kill`, `exit`). Export the argument builder
(`sshArguments(ssh, target, localPort)`) and test it directly.

### Step 2: Pool manager

Tunnel ownership, `tlsServerName`, drop-on-exit. Extend the pool manager tests
with a fake driver and a fake tunnel factory.

### Step 3: Bun wiring

`connectionParams()` passes `ssh` through. Both renderer-facing handlers parse
`params.ssh` with the zod schema. `connectionIdentity()` and the MCP scrubbing
as described.

### Step 4: Form

A collapsible "SSH tunnel" section (closed unless the connection has one):
Host, Port (placeholder 22), User, Identity file (a button using plan 026's
file-pick request generalised to `pickFile({ purpose })`, or a second request).
Under it: "Uses your ssh config, agent and known hosts. Conch does not ask for
passwords." Hidden for SQLite and DuckDB and when MongoDB SRV is on.

### Step 5: Prove it on a real tunnel

With the fixture Postgres running, tunnel through the local machine if Remote
Login is enabled (`ssh localhost`), or through a small sshd container. Record
in `.factory/validation/027-ssh-tunnels.md`:

- a connection through the tunnel answers a `>` SQL query;
- killing the ssh process makes the next query reconnect, not hang;
- an unknown host shows the known-hosts message;
- quitting Conch leaves no `ssh -N` process (`pgrep -fl "ssh -N -L"`).

## Test plan

- `sshArguments`: all options, minimal options, `--` precedes the host.
- Validation: values starting with `-`, spaces, `;`, a relative identity path
  are rejected.
- `openTunnel`: resolves when the port accepts; rejects with each friendly
  message; times out and kills; `close()` escalates to SIGKILL.
- Pool manager: driver receives `127.0.0.1` and the local port; driver failure
  closes the tunnel; tunnel exit drops the pool; `closeAll` closes both.
- `connectionIdentity`: unchanged output without `ssh` (snapshot the exact
  object), different with it.
- Form browser test: section opens for a connection with a tunnel; saved
  connection carries `ssh`; hidden for SQLite.

## Done criteria

- [ ] `bun run check`, `bun run check-types`, `bun run --cwd apps/app test`
      and `bun run --cwd packages/drivers test` pass
- [ ] `grep -rn "shell: true\|exec(" packages/drivers/src/ssh-tunnel.ts`
      returns nothing
- [ ] The validation note records the four checks in Step 5
- [ ] `connectionIdentity` for a connection without a tunnel is byte-identical
      to before (test)
- [ ] README lists SSH tunnels and states the no-password limit
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- `/usr/bin/ssh` started from the packaged app cannot reach the user's agent
  (`SSH_AUTH_SOCK` missing in the app's environment). Report what the
  environment holds; do not work around it by reading private keys.
- The owner asks for password authentication: that needs the other design.
- Dropping a pool when its tunnel exits breaks a caller that keeps a `Pool`
  reference across awaits (watches, board refresh). Report the caller.

## Maintenance notes

- A reviewer should read `sshArguments` and the zod schema together: they are
  the injection boundary.
- If Windows or Linux builds return, `ssh` location and agent discovery need
  their own handling.
- Deferred: showing tunnel state in the connection row; reusing one tunnel for
  several connections to the same bastion.
