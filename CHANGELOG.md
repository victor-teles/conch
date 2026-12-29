# Changelog

What changed in each release of Conch, newest first.

## Unreleased

The first release of Conch as a database launcher. Earlier versions (0.0.x, named oh-my-query) were a different app, a tabbed SQL workspace, and do not update into this one.

### New

- One panel, summoned by a hotkey from any app. The hotkey needs no Accessibility permission.
- Ask a question in plain words and get a chart, a KPI or a table, with the SQL shown and run read-only.
- Refine an answer in place, drill into a segment, and see the assumptions the SQL made.
- `>` runs your own SQL read-only, `#` browses tables, `@` switches connection, and pasting an id or an email finds every table that holds it.
- Open a table with `#` and edit it: page and filter the rows, change cells, add and delete rows, then review every change and save them together. Works on PostgreSQL, MySQL, SQL Server, SQLite and DuckDB tables with a primary key.
- A SQL editor (`Cmd + E`): several statements, completion of tables, columns and keywords, a result for each statement, and everything you run kept in History. Any answer's SQL opens in it.
- Transactions in the SQL editor: the first change opens one, a bar shows it until you commit or roll back, and committing shows every statement first. Works on PostgreSQL, MySQL, SQL Server, SQLite and DuckDB.
- Every schema and view of a PostgreSQL, SQL Server or DuckDB database: browse them with `#`, ask about them, and expose them to agents with the rest of the connection.
- Widgets: saved answers with typed inputs that run again without the AI.
- Boards: windows of widgets that refresh on a schedule.
- Watches: a widget's value in the menu bar, and a notification when it crosses a line you set.
- Agents: an opt-in, read-only MCP server for Claude Code, Cursor and other local agents.
- Sources: widgets that read from MCP tools and HTTP endpoints.
- Apps and write actions (experimental): small tools you describe, with every write confirmed.
- Settings → Experimental turns apps, write actions and sources on. They start off on a new install and stay on for anyone who already made one.
- A local model defaults to `qwen2.5-coder`, a code model.
- History of every question, themes you can edit, `conch://` links, and export and import of widgets and boards.
- Hosted databases: TLS (Off, Require or Verify, with your own CA certificate), MongoDB Atlas `mongodb+srv`, and a connection URL pasted into Host fills the form.
- SSH tunnels to databases behind a bastion, through your system `ssh`, its config, agent and known hosts. No SSH passwords or passphrases.
- A sample database for the first run, with three example questions that work before you add an AI provider.
- A welcome window on first launch: the hotkey, your database, an AI provider, then a first question typed into the launcher for you. Set Up Conch… opens it again.
- Record a new hotkey in Settings or the welcome window. Spotlight's and the input-source shortcuts are refused by name, and a shortcut macOS refuses leaves the old one working.
- Open Conch at login, from Settings or the welcome window's last step.
- Conch updates itself.
- Send Feedback opens a GitHub issue with your version filled in, and Reveal Log finds the log to attach.
- Asks use more of what a colleague would know: notes for the AI on each connection, table and column comments, the values of category columns such as `status` (off by default for Prod connections), and your saved SQL widgets as examples.

### Windows beta

- Conch runs on Windows (x64), with `Ctrl` where macOS uses `Cmd`. The installer is not signed yet, so Windows warns about an unknown publisher. Agents over MCP and `conch://` links are macOS only.

### Fixed since beta 1

- Result tables show each value as the database holds it: large integers, codes such as `02134`, decimals and JSON in full, dates with their time, and `NULL` apart from empty text.
- Dates and times no longer move by your Mac's time zone (PostgreSQL, MySQL), and keep their microseconds.
- A PostgreSQL or SQL Server connection the server drops no longer closes Conch.
- SQL Server: tables outside `dbo` open and can be asked about, servers can be reached by IP address or through an SSH tunnel, joins keep columns that share a name, and a failed query shows its own error and leaves no transaction open.
- SQLite and DuckDB: a mistyped path is an error instead of a new, empty database.
- An unexpected error is written to the log and Conch keeps running. A window that breaks offers to reload.

### Engines

PostgreSQL, MySQL, SQLite, DuckDB, MongoDB and Redis. Microsoft SQL Server and ClickHouse are in beta.

### Removed

- The tabbed workspace, the editor, the result grid and the chat panel.
- Windows builds of the old app. The new Conch for Windows starts over as an unsigned beta.
