# What leaves your Mac

- **Your credentials never do.** Connections and the AI key are encrypted on disk in `~/.config/conch` (`%LOCALAPPDATA%\Conch` on Windows). Nothing uploads them, and the AI never sees them.
- **When you ask a question**, the AI provider you chose receives the question, the names and types of your tables and columns, the SQL it wrote, and up to 20 rows of the result so it can title and draw the answer. With a local model through Ollama, none of this leaves your Mac.
- **It also receives the context you gave the connection**: the table and column comments stored in your database, your notes for the AI, and up to 3 of your saved SQL widgets on that connection that match the question.
- **Value hints send real values.** For up to 12 category columns (names like `status`, `plan` or `country`), Conch reads up to 20 distinct values from a sample of 5,000 rows and sends them with the schema. They are on by default, except for connections marked Prod. To turn them off, edit the connection, open AI context and clear "Send the values of category columns".
- **PII redaction** for a connection masks values that look personal in all of the above before they are sent.
- **Everything else stays local.** Widgets, boards, raw SQL, table browsing and id lookups never call the AI.
- **The log stays on your Mac.** Conch writes what it does, and any error, to `~/Library/Logs/Conch/conch.log`, which only your account can read. It never holds passwords or result rows on purpose, but a database's error message can quote part of a query or a value, so read it before you attach it to an issue. Reveal Log in the launcher shows it.
- **No analytics.** Conch sends no usage data. Apart from your databases and the AI provider you chose, it contacts only GitHub, to check for updates, unless you add an MCP server or an HTTP endpoint yourself.

See [SECURITY.md](../SECURITY.md) for how the read-only guarantee is enforced and how to report a problem.
