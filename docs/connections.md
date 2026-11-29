# Connections

Conch connects to **PostgreSQL**, **MySQL**, **SQLite**, **DuckDB**, **MongoDB** and **Redis**, plus **Microsoft SQL Server** and **ClickHouse** in beta.

## Add a connection

Paste a connection URL into Host and Conch fills in the form. TLS and MongoDB Atlas (`mongodb+srv`) are supported.

With no database added yet, the launcher offers **Try the Sample Database**. It creates a small store on your Mac (customers, products and a year of orders) with three widgets, so you can look around before you connect anything of your own.

## SSH tunnels

A database behind a bastion is reached through an SSH tunnel. Conch runs your system `ssh`, so your ssh config (aliases, `ProxyJump`), your agent (including 1Password or Secretive) and your known hosts apply.

Conch never asks for an SSH password or key passphrase:

- The key must be in your agent or unencrypted.
- The host must already be in your known hosts. Run `ssh <host>` once in a terminal.

## Agents (MCP)

Conch can serve the connections you choose to local agents such as Claude Code and Cursor over MCP. It is off until you turn it on, and it is read-only. Agents never see your credentials and never write SQL themselves: they ask questions and run your saved widgets through the same guard the launcher uses. Every call is listed in an audit log.
