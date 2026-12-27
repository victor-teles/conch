<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png" />
    <img src=".github/assets/banner-dark.png" alt="Conch, the database launcher for macOS. Press Option Shift Space, ask a question, and get a chart from your database." width="100%" />
  </picture>
</p>

<p align="center">
  <a href="https://github.com/victor-teles/conch/releases"><img src="https://img.shields.io/github/v/release/victor-teles/conch?include_prereleases&label=release&color=fc4738" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/macOS-14%2B-fc4738" alt="macOS 14 or later" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-fc4738" alt="MIT license" /></a>
</p>

# Conch

The database launcher for macOS.

Press a hotkey from any app, ask your database a question in plain words, and get a chart or a table back. Conch writes the SQL, runs it read-only, and refuses anything that would change your data. Press `Esc` and you are back where you were.

```
⌥ ⇧ Space   →   revenue by region last quarter   →   ↵
```

> [!NOTE]
> Conch is in beta. It is used daily, but details still change between releases. [Tell us what breaks](https://github.com/victor-teles/conch/issues/new).

## Install

Download the latest `.dmg` from [Releases](https://github.com/victor-teles/conch/releases), open it and drag Conch to Applications. Conch updates itself after that. It runs on macOS 14 or later, on Apple Silicon and Intel.

The first time it opens, a short welcome sets your hotkey, your first database and an AI provider. No database at hand? Choose **Try the Sample Database** in the launcher.

## What you can do

- **Ask.** Type a question and press `Enter`. The panel shows the SQL as it is written, runs it read-only, and draws a chart, a KPI or a table. Press `Enter` again to refine the answer in place.
- **Skip the AI when you want.** `>` runs your own SQL, `#` opens a table so you can filter and edit its rows, and a pasted id or email finds every table that holds it. None of these calls the AI.
- **Write SQL.** `Cmd + E` opens an editor with table and column completion. It runs a statement or a whole script, and holds changes in a transaction until you commit or roll back.
- **Keep answers.** Save an answer as a widget with typed inputs such as a date range or a region. Widgets run the saved SQL with bind parameters and never call the AI again.
- **Put them on screen.** Boards are windows with a grid of widgets that refresh on a schedule. A watch keeps one widget in the menu bar and notifies you when it crosses a line.
- **Let your agents ask.** Turn on the MCP server and Claude Code or Cursor can ask questions and run widgets on the connections you choose: read-only, without your credentials, with an audit log.

Conch works with **PostgreSQL**, **MySQL**, **SQLite**, **DuckDB**, **MongoDB** and **Redis**, plus **SQL Server** and **ClickHouse** in beta, over TLS or an SSH tunnel. The AI can be **OpenAI**, **Anthropic**, **OpenRouter**, or a **local model** through Ollama or any OpenAI-compatible endpoint.

## Keyboard

| Keys                     | Action                                    |
| ------------------------ | ----------------------------------------- |
| `Option + Shift + Space` | Open or close the launcher                |
| `Enter`                  | Ask, refine, run a widget or open a board |
| `Cmd + K`                | Actions for the selected row              |
| `>` / `#` / `@`          | Run SQL, browse tables, switch connection |
| `Cmd + E`                | Open the SQL editor                       |
| `Cmd + Y`                | Search past questions and SQL             |
| `Esc`                    | Go back, clear the field, then close      |

Every shortcut: [Keyboard shortcuts](docs/keyboard-shortcuts.md).

## Privacy

- **Your credentials stay on your Mac**, encrypted in `~/.config/conch`. The AI never sees them.
- **When you ask**, the AI provider you chose gets the question, your schema, the SQL and up to 20 result rows. With a local model, nothing leaves your Mac.
- **Everything else is local.** Widgets, boards, raw SQL and table browsing never call the AI.
- **No analytics.** Conch talks to your databases, your AI provider and GitHub (for updates), plus any MCP server or HTTP endpoint you add.

The full list: [What leaves your Mac](docs/privacy.md). How the read-only guarantee works: [SECURITY.md](SECURITY.md).

## Documentation

- [Connections](docs/connections.md): engines, connection URLs, SSH tunnels, the sample database, agents over MCP.
- [Keyboard shortcuts](docs/keyboard-shortcuts.md): the launcher, answers, boards and apps.
- [What leaves your Mac](docs/privacy.md): exactly what the AI provider receives.
- [Experimental features](docs/experimental.md): apps you describe, write actions, MCP and HTTP sources.
- [Contributing](CONTRIBUTING.md): set up, test and send a change.

## Development

You need [Bun](https://bun.sh) 1.4.4 and the Xcode command line tools.

```sh
bun install
bun run dev:web                      # the interface in a browser, with recorded answers
bun run --cwd apps/app desktop:dev   # the desktop app
```

More in [CONTRIBUTING.md](CONTRIBUTING.md) and [RELEASING.md](RELEASING.md).

## License

[MIT](LICENSE)
