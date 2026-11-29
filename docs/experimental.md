# Experimental features

These are off until you turn them on in Settings → Experimental, and they change between releases. If you made an app, an action or a source before the switch existed, they stay on for you.

## Apps: small tools you describe

Type what you need, such as "a refund desk: failed charges next to their orders, with a Refund button", and choose **Build an app**. The panel assembles as it is written: inputs, cards that read from your databases, MCP tools or HTTP endpoints, and actions.

Press `Cmd + S` to review it. Every action that changes data needs your tick, the target's **Allow write actions** setting and a system confirmation before it is saved. A saved app opens in its own window and runs on fresh data each time without calling the AI. A write still asks you to confirm in the launcher every time it runs.

## Write actions

A widget can carry actions: copy a value, open a link, or change data through SQL, an MCP tool or an HTTP request. A write runs only on a target where you turned on **Allow write actions**, and only after you confirm it in the launcher. Every write is recorded in an encrypted, verified activity log.

## Sources

Widgets can read from sources other than your databases: a read-only MCP tool, or an HTTP endpoint that answers a GET with JSON.

Keyboard shortcuts for apps: [Keyboard shortcuts](keyboard-shortcuts.md#apps-experimental).
