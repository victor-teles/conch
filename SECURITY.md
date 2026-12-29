# Security

Conch holds credentials for your databases and runs SQL that an AI model wrote. This page says what it promises, how the promises are kept, and how to report a problem.

## Report a vulnerability

Use [Report a vulnerability](https://github.com/victor-teles/conch/security/advisories/new) on GitHub. The report is private. Please do not open a public issue for a security problem.

Include the Conch version (Settings → About), the database engine, and the smallest steps that show the problem. Conch has one maintainer, so allow a few days for a reply.

Only the latest release gets security fixes while Conch is in beta.

## What Conch promises

1. **Questions and widgets never change your data.** SQL written by the AI, by a local agent or by an imported file runs read-only.
2. **A write only runs when you confirm it.** Changes from the SQL editor, row edits and write actions are off for every connection until you switch them on, and nothing is saved before Conch has shown you the exact call and you confirmed it.
3. **Your credentials stay on your computer.** They are encrypted on disk, and the AI and local agents never receive them.
4. **Agents reach only what you expose.** The MCP server is off by default, exposes no connection until you choose one, and takes no SQL from an agent.

## How they are kept

- **Read-only, enforced twice.** A guard refuses anything but a single read statement before it runs (`packages/agent/src/read-only-guard.ts`). Then each driver runs the statement in the engine's own read-only mode: a read-only transaction on PostgreSQL, MySQL and DuckDB, `readonly=1` on ClickHouse, a read-only handle on SQLite and a rolled-back transaction on SQL Server. MongoDB and Redis run only allow-listed read operations.
- **Values are never SQL.** Widget inputs travel as bind parameters.
- **Writes go through one path.** A write is compiled in the bun process, tied to a single-use token that expires after two minutes, checked against a write guard, run in a transaction with a row limit, and recorded in a hash-chained log you can read in Activity.
- **Row edits take the same path.** The window names a row by its place on a page the bun process holds and sends only the new values. The bun process writes the SQL, checks that each row still matches what you saw, and rolls the whole save back unless every statement changes exactly one row.
- **The SQL editor holds changes in a transaction.** A statement that only reads runs read-only. The first one that changes something opens a transaction, and only a commit you confirm saves it. A statement that fails is undone on its own, and the transaction is rolled back when you leave the editor, when the connection closes and after 10 minutes without a statement. A statement the database can't undo, such as `VACUUM` or most MySQL schema changes, runs alone after its own confirmation. Commits are recorded in Activity.
- **Storage.** `~/.config/conch` holds connections, the AI key and saved work, encrypted with AES-GCM. The key file is readable by your user only. On Windows the folder is `%LOCALAPPDATA%\Conch`, and the key is itself encrypted with the Windows Data Protection API for your Windows account, because file modes do not restrict access there. If Windows can't unlock the key, Conch says so and leaves the key and the data as they are.
- **SSH tunnels.** Conch starts `/usr/bin/ssh` (on Windows, the OpenSSH client in `System32\OpenSSH`, never an `ssh` found elsewhere) with an argument list, never a shell, and checks every value it passes (host, user, port, identity file) so none can be read as an option. It runs ssh with `BatchMode=yes` and `StrictHostKeyChecking=yes`, so it never accepts an unknown host key, never prompts, and never writes to `~/.ssh`. It does not read your private keys; ssh and your agent do. The tunnel listens on `127.0.0.1` only and stops when Conch disconnects or quits. Changing a connection's tunnel turns off its write permission, as changing its host does.
- **Agents.** The MCP server listens on a Unix socket in a private directory, never on a network port. Each client presents a token, every call is checked against what you exposed, results are capped and can be redacted, and errors have host names, users and passwords removed.

## Out of scope

- Other software running as your user. It can already read your files, including `~/.config/conch`, and on Windows it can ask Windows to unlock the key as Conch does.
- SQL you type yourself. With `>` it still runs read-only; in the SQL editor it can change what you confirm.
- Data you chose to expose to an agent.

## Known limits

- SQL Server and ClickHouse are in beta: their guards are tested, but not yet against a live server of every version.
- With a hosted AI provider, the question, your schema's table and column names, table and column comments, your notes for the connection, up to 3 matching saved SQL widgets from that connection and up to 20 result rows are sent to that provider. Use a local model if that is not acceptable for a database.
- Value hints send real values: up to 20 distinct values of up to 12 category columns (such as `status` or `plan`), read-only from a sample of 5,000 rows of tables (never views), cached for an hour. They are off by default for connections marked Prod, and the connection's "Send the values of category columns" box turns them off for any connection.
- Comments and values from the database are clipped and reduced to one line each, and the prompt marks them as data, not instructions. A hostile comment can still mislead the query, but the read-only guard limits what that query can do.
