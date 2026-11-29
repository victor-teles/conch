# Plan 026: Connect to hosted databases with TLS, Atlas SRV and a pasted URL

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- packages/core/src/types.ts packages/core/src/persistence.ts packages/drivers-pg packages/drivers-mysql packages/drivers-redis packages/drivers-clickhouse packages/drivers-mongo apps/app/src/bun/connection-access.ts apps/app/src/mainview/components/connection-form`
> and `git status --short` with the recorded current state. Reconcile routine drift;
> pause dependent work if drift invalidates scope, a protected contract, or an
> unresolved product or permission decision.

## Status

- **Priority**: P1 (launch blocker)
- **Effort**: M
- **Risk**: MED
- **Depends on**: none
- **Category**: bug
- **Planned at**: commit `9bc93682`, 2026-11-28 (clean tree)

## Why this matters

Conch cannot connect to most hosted databases. PostgreSQL, MySQL, Redis and
ClickHouse connections are always opened without TLS, MongoDB Atlas
(`mongodb+srv`) cannot be expressed at all, and the form takes host, port, user
and password only, although every backend developer holds a `DATABASE_URL`.
Neon, Azure, PlanetScale, Upstash, ClickHouse Cloud, Atlas and a default
RDS PostgreSQL 15+ refuse or cannot be reached. A first-time user who pastes
their real database fails before they ever ask a question. After this plan,
pasting a connection URL fills the form, TLS is on by default for remote hosts,
and Atlas works.

## Current state

- `packages/core/src/types.ts:21-30` — `ConnectionParams`, what every driver
  receives. No TLS field:

  ```ts
  export interface ConnectionParams {
    type: string;
    host: string;
    port: number;
    database: string;
    username: string;
    password: string;
    authSource?: string | null;
    trustServerCertificate?: boolean | null;
  }
  ```

- `packages/core/src/persistence.ts:73-92` — stored `DatabaseConnection`
  (same fields plus `id`, `name`, `createdAt`, `pinned`, `lastConnectedAt`,
  `color`, `emoji`, `environment`, `piiRedaction`, `customPiiPatterns`,
  `runConfig`). Stored encrypted; unknown fields are kept because records are
  plain JSON objects.
- `apps/app/src/bun/connection-access.ts:17-27` — `connectionParams()` maps a
  stored connection to `ConnectionParams`. This is the only bun-side mapper;
  `ensurePool` (line 37) uses it.
- `apps/app/src/bun/rpc.ts:766-770` — `connectToDatabase` takes
  `ConnectionParams` from the renderer; `testConnection` likewise
  (`packages/rpc/src/schema.ts:119-127`).
- Drivers, all without TLS:
  - `packages/drivers-pg/src/driver.ts:12-17` builds
    `postgres://user:pw@host:port/db` and passes it as `connectionString`
    (lines 27 and 52).
  - `packages/drivers-mysql/src/driver.ts:14-29` `buildPoolOptions` — no `ssl`.
  - `packages/drivers-redis/src/driver.ts` `createClient` — no `tls`.
  - `packages/drivers-clickhouse/src/driver.ts` `buildClickhouseUrl` — always
    `http://`.
  - `packages/drivers-mongo/src/driver.ts:15-21` `buildMongoUri` — always
    `mongodb://host:port/`; lines 35-38 turn TLS on only with
    `trustServerCertificate`, and then with `tlsAllowInvalidCertificates`.
    The form never sets that flag for MongoDB (see below), so Mongo TLS is
    unreachable today.
  - `packages/drivers-mssql/src/driver.ts:22` uses
    `trustServerCertificate ?? true`. **Leave MSSQL as it is.**
- Renderer form, `apps/app/src/mainview/components/connection-form/`:
  - `connection-form-state.ts` — `FormState`, `INITIAL_STATE`,
    `connectionToFormState`.
  - `lib.ts:77-130` — `buildConnection` and `buildConnectionParams`; both set
    `trustServerCertificate` only when `form.type === "mssql"`.
  - `server-fields.tsx` — Host, Port, Username, Auth source (Mongo), Password.
  - `index.tsx` — the form; the MSSQL "Trust server certificate" checkbox is
    the exemplar for a per-engine option, `ai-context-section.tsx` for a
    collapsible section.
  - `use-connection-form.ts` — state and handlers.
- `apps/app/src/mainview/lib/connections.ts` — renderer `DatabaseConnection`
  type (extends the IPC type), `DEFAULT_PORTS`.
- File picking: bun already opens a native file panel inside `runModal`
  (`apps/app/src/bun/rpc.ts:561`, used by bundle import and themes).
- Fixtures: `infra/docker-compose.yaml` starts Postgres, MariaDB, MongoDB,
  Redis and ClickHouse on 127.0.0.1, all without TLS.

## Commands you will need

| Purpose            | Command                                             | Expected on success |
| ------------------ | --------------------------------------------------- | ------------------- |
| Install            | `bun install`                                       | exit 0              |
| Typecheck          | `bun run check-types`                               | exit 0              |
| Lint + format      | `bun run check` (`bun run fix` to auto-fix)         | exit 0              |
| One driver's tests | `bun run --cwd packages/drivers-pg test`            | all pass            |
| App unit tests     | `bun run --cwd apps/app test:unit <path>`           | all pass            |
| App browser tests  | `bun run --cwd apps/app test:browser <path>`        | all pass            |
| Everything, once   | `bun run --cwd apps/app test`                       | all pass            |
| Fixture databases  | `docker compose -f infra/docker-compose.yaml up -d` | containers healthy  |

Run the scoped tests while iterating; run `bun run check`,
`bun run check-types` and `bun run --cwd apps/app test` once before declaring
done. Never poll with `sleep` loops.

## Implementation rules relevant to this plan

- TypeScript strict, `noUncheckedIndexedAccess`. No `any`, no unsafe casts.
- No code comments unless the _why_ is non-obvious; one short line then.
- React 19: ref as a prop, never `forwardRef`. Components over ~150 lines or
  with more than ~6 props get split. No boolean-prop proliferation: use a
  `mode` enum.
- Validate at system edges: the renderer's `ConnectionParams` are untrusted in
  bun. Parse the new field with zod where `testConnection` and
  `connectToDatabase` receive it.
- Colocate tests: `*.test.ts` for pure logic, `*.browser.test.tsx` for
  components (`import { render } from "vitest-browser-react"`).
- Voice for UI copy: quiet, plain, no marketing words. Example: "Encrypt the
  connection. The certificate is not checked."
- Passwords: never log a connection URL or put one in an error message.

## Design

One new optional field, shared by the stored connection and
`ConnectionParams`:

```ts
export type TlsMode = "off" | "require" | "verify";

export interface TlsOptions {
  mode: TlsMode;
  caCertPath?: string | null;
}
// on ConnectionParams and DatabaseConnection:
tls?: TlsOptions | null;
srv?: boolean | null; // MongoDB only: mongodb+srv
```

- `off` — no TLS. `require` — TLS, certificate not checked (libpq `require`).
  `verify` — TLS, certificate and host name checked against the system roots,
  or against `caCertPath` (a PEM file, read by the driver at connect time, at
  most 1 MB) when set.
- **A stored connection without `tls` behaves as `off`**, exactly as today.
  No migration rewrites existing records.
- **Default for a new connection**: `off` when the host is `localhost`,
  `127.0.0.1` or `::1`; `require` otherwise. The form switches the default
  when the host changes, until the user picks a mode themselves.
- MSSQL keeps `trustServerCertificate` and shows no TLS control. SQLite and
  DuckDB have none.

Driver mapping (export each options builder so it can be unit tested):

| Engine     | `require`                                            | `verify`                                            |
| ---------- | ---------------------------------------------------- | --------------------------------------------------- |
| PostgreSQL | `ssl: { rejectUnauthorized: false }`                 | `ssl: { rejectUnauthorized: true, ca? }`            |
| MySQL      | `ssl: { rejectUnauthorized: false }`                 | `ssl: { rejectUnauthorized: true, ca? }`            |
| Redis      | `tls: { rejectUnauthorized: false }`                 | `tls: { rejectUnauthorized: true, ca? }`            |
| MongoDB    | `tls: true, tlsAllowInvalidCertificates: true`       | `tls: true`, `tlsCAFile` when a CA is set           |
| ClickHouse | `https://` URL plus an agent that skips verification | `https://` URL, `tls: { ca_cert }` when a CA is set |

- PostgreSQL: stop building a URL. Pass `host`, `port`, `user`, `password`,
  `database` and `ssl` as discrete options, so no query-string rule of
  `pg-connection-string` can reinterpret the TLS mode.
- MongoDB with `srv: true`: build `mongodb+srv://[auth@]host/` (no port).
  SRV implies TLS in the driver; `tls.mode === "off"` is not offered when
  `srv` is on. Keep honouring `trustServerCertificate` for records that
  already have it.
- ClickHouse `require`: check whether the installed `@clickhouse/client`
  accepts a custom `http_agent`. If it does not, offer only `off` and `verify`
  for ClickHouse and say so in the plan's validation note.

Connection URL parser (renderer, pure): `parseConnectionUrl(text)` returns the
form fields it could read, or `null`. It accepts `postgres://`,
`postgresql://`, `mysql://`, `mariadb://`, `mongodb://`, `mongodb+srv://`,
`redis://`, `rediss://`. It percent-decodes user and password, takes the path
as the database (the Redis path as the database index), reads `sslmode`
(`disable` → off, `verify-ca`/`verify-full` → verify, anything else → require),
`ssl=true`/`tls=true` → require, `authSource`, and sets `srv` for
`mongodb+srv`. Query parameters it does not know are ignored. It never throws.

Paste behaviour: pasting text that parses into the **Host** field fills the
whole form (type, host, port, database, user, password, TLS, SRV) and names
the connection after the database when the name is empty. Anything else pastes
normally. A hint under Host says "Paste a connection URL here to fill the
form."

## Scope

**In scope**:

- `packages/core/src/types.ts`, `packages/core/src/persistence.ts` (types only)
- `packages/drivers-pg/src/driver.ts`, `packages/drivers-mysql/src/driver.ts`,
  `packages/drivers-redis/src/driver.ts`,
  `packages/drivers-clickhouse/src/driver.ts`,
  `packages/drivers-mongo/src/driver.ts`, and their tests
- A shared helper for reading the CA file (suggested:
  `packages/core/src/tls-options.ts` + test)
- `apps/app/src/bun/connection-access.ts`, the `testConnection` /
  `connectToDatabase` handlers in `apps/app/src/bun/rpc.ts` (validation only),
  one new bun request to pick a CA file
- `packages/rpc/src/schema.ts` (the new request)
- `apps/app/src/mainview/components/connection-form/**`,
  `apps/app/src/mainview/lib/connections.ts`, `apps/app/src/mainview/lib/ipc.ts`
  and the browser IPC stub
- `apps/app/e2e/connection-flow.spec.ts`
- `README.md` (one sentence under "Eight database engines"), `CHANGELOG.md`
- `.factory/validation/026-tls-atlas-and-connection-urls.md` (create)

**Out of scope**:

- SSH tunnels — plan 027.
- Client certificates (mTLS), Kerberos, IAM auth.
- `packages/drivers-mssql` — its TLS handling stays.
- A paste handler on the launcher root. A URL carries a password and the root
  input is not a secret field.
- `connectionIdentity` in `apps/app/src/bun/write-permissions.ts` — TLS mode is
  not part of a connection's identity; do not add it.

## Git workflow

- Work on a feature branch (`feat/026-tls-and-urls`, or continue the operator's
  current branch). Never commit to `main`.
- Commit only if authorized; message style is a plain sentence, for example
  `Connect with TLS, Atlas SRV and pasted URLs (plan 026)`.
- Do not push or open a PR unless instructed.

## Steps

### Step 1: Types and the CA helper

Add `TlsMode`, `TlsOptions`, `tls` and `srv` to `ConnectionParams` and to the
stored `DatabaseConnection`. Add a zod schema for `TlsOptions`. Add
`readCaCert(path)`: absolute path only, regular file, at most 1 MB, returns the
PEM text, throws a `DbError` with a message that names the file but not its
contents.

### Step 2: Drivers

Apply the mapping table. Each driver exports its options builder
(`buildPgConfig`, `buildPoolOptions`, `buildRedisOptions`,
`buildClickhouseConfig`, `buildMongoUri`, `buildMongoClientOptions`). The Redis
driver duplicates its client for reads (`@conch/drivers/read`); confirm the
duplicate inherits `tls`.

Map TLS failures to a message a person can act on, per driver's existing
`map*Error`: a certificate failure says "The server's certificate could not be
verified. Use Require, or add the server's CA certificate." A server that
refuses plaintext says "This server requires TLS. Set TLS to Require."

**Evidence**: `bun run --cwd packages/drivers-pg test` (and the other four) →
all pass, including the new builder tests.

### Step 3: Bun mapping and validation

`connectionParams()` in `connection-access.ts` passes `tls` and `srv` through.
The `testConnection` and `connectToDatabase` handlers parse `params.tls` with
the zod schema before use. Add a `pickCaCertificate` request (launcher only)
that opens the file panel inside `runModal`, as bundle import does, and returns
the chosen path or `null`.

### Step 4: URL parser

`connection-form/parse-connection-url.ts` + `parse-connection-url.test.ts`.

### Step 5: Form

- `FormState` gains `tlsMode: TlsMode`, `tlsModeTouched: boolean`,
  `caCertPath: string`, `srv: boolean`.
- A `TlsField` component (segmented control Off / Require / Verify, plus a
  "CA certificate…" button and the chosen file name when the mode is Verify).
  Shown for PostgreSQL, MySQL, Redis, ClickHouse and MongoDB.
- MongoDB gets a "SRV record (Atlas)" checkbox; when on, the Port field hides.
- Host `onPaste` runs `parseConnectionUrl`; on a match it prevents the default
  paste and fills the form.
- ClickHouse: when TLS turns on and the port is still the default 8123, set
  8443; the reverse when it turns off.
- `buildConnection`, `buildConnectionParams` and `connectionToFormState`
  carry the new fields.

### Step 6: Stub, e2e, docs

The browser IPC stub accepts the new fields and the new request. Extend
`e2e/connection-flow.spec.ts`: paste a Postgres URL into Host and assert the
filled fields and that `__conchIpcLog` records `tls.mode === "require"` on
save. README: add "TLS and MongoDB Atlas (`mongodb+srv`) are supported; paste a
connection URL into Host to fill the form." CHANGELOG: one line under
Unreleased.

### Step 7: Prove it against real TLS

Start a TLS PostgreSQL locally, for example:

```bash
docker run --rm -d --name conch-pg-tls -e POSTGRES_PASSWORD=conch -p 127.0.0.1:55432:5432 \
  postgres:16 -c ssl=on \
  -c ssl_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem \
  -c ssl_key_file=/etc/ssl/private/ssl-cert-snakeoil.key
```

Record in `.factory/validation/026-…md`: `off` connects (the image also
accepts plaintext), `require` connects, `verify` fails with the certificate
message. If the owner supplies a hosted database, record `verify` succeeding
there. Record the ClickHouse `require` decision from the Design section.

## Test plan

- Driver builders (one `describe` per driver): no `tls` → today's options
  exactly; `require`; `verify` without CA; `verify` with CA (use a temp file);
  Mongo `srv` URI has no port; Mongo legacy `trustServerCertificate` still
  works.
- `readCaCert`: relative path rejected, missing file, file over 1 MB.
- `parseConnectionUrl`: one case per scheme; encoded `@` and `:` in the
  password; `sslmode` values; `rediss://`; `mongodb+srv` with `authSource`;
  garbage and plain host names return `null`.
- Form (`*.browser.test.tsx`, model on the existing connection-form tests):
  default mode follows the host until touched; paste fills the form; SRV hides
  Port; Verify shows the CA button; saved connection carries `tls`.
- e2e as in Step 6.

## Done criteria

- [ ] `bun run check` and `bun run check-types` exit 0
- [ ] `bun run --cwd apps/app test` and the five driver packages' tests pass
- [ ] A connection saved before this plan (no `tls` field) connects exactly as
      before (builder test proves identical options)
- [ ] Pasting `postgres://u:p%40ss@db.example.com:6543/app?sslmode=require`
      into Host fills type, host, port, database, user, password and TLS
- [ ] `grep -rn "postgres://" packages/drivers-pg/src/driver.ts` returns nothing
- [ ] The validation note records the three TLS modes against a real TLS server
- [ ] No connection URL or password appears in any log line or error message
      added by this plan
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- Bun's TLS stack rejects `rejectUnauthorized: false` or a custom `ca` for one
  of the client libraries (a Bun compatibility gap). Report which driver and
  the error; do not ship a mode that silently skips encryption.
- Supporting a mode would need a client library upgrade across a major version.
- A change to `connectionIdentity` or to any `@conch/rpc` protected contract
  (`widget.ts`, `action.ts`, `mcp.ts`, `theme.ts`, `card-spec.ts`) seems
  necessary.

## Maintenance notes

- Plan 027 (SSH tunnels) connects drivers to `127.0.0.1:<local port>`. With
  `verify`, the TLS server name must stay the real host, so keep the place
  where each driver sets TLS options easy to extend with a `servername`.
- A reviewer should check that no path builds a URL string containing the
  password, and that `require` is described honestly as "not checked".
- Deferred: client certificates; reading `~/.pgpass` or importing connections
  from TablePlus.
