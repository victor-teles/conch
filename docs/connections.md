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

Agents see every schema and view of a connection you expose, not only the default schema.

## Schemas and views

`#` lists the tables and views of every schema on PostgreSQL, SQL Server and DuckDB. Type `billing.invoices` to find a table in one schema. Questions can use all of them too. Views open read-only.

## Editing rows

Press `#`, choose a table and press `Enter` to open its rows. Conch asks once per connection before it allows changes; to turn them off again, edit the connection and clear **Allow write actions**.

Changes wait in the table until you press `Cmd + S`. Conch then shows every statement and value, and runs them in one transaction after you confirm: either all of them are saved or none. If someone else changed a row since you opened it, the save stops and tells you.

Rows can be edited in PostgreSQL, MySQL, SQL Server, SQLite and DuckDB tables that have a primary key. Without one, a table opens read-only.
