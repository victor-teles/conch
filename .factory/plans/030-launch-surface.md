# Plan 030: A first launch that shows one promise: ask, keep, watch

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- apps/app/src/mainview/components/launcher packages/core/src/config.ts apps/app/src/bun/launcher-config.ts packages/rpc/src/ai-providers.ts README.md .github/workflows/release.yml`
> and `git status --short` with the recorded current state. Reconcile routine
> drift; pause if a protected contract would have to change.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none for Parts A, C and D; Part B uses numbers from
  `.factory/plans/028-ask-eval-set.md`
- **Category**: direction
- **Planned at**: commit `9bc93682`, 2026-11-28 (clean tree)

## Why this matters

Conch's pitch is "ask your database a question without leaving what you're
doing", and its trust rests on being read-only. A new user's launcher, though,
also offers to build apps with write buttons, add MCP and HTTP sources, and
open a write audit log; the README describes a Refund button four sections
after promising that statements which change data are refused. The public beta
release's notes describe the app that was removed (a query-plan tab, a tabbed
editor). The default Anthropic model is the most expensive one, on the user's
own key. And the README, for a product whose case is how a panel feels, has no
picture of the panel. This plan narrows what a new user sees to the core,
keeps the experimental features one switch away, and fixes the first
impression.

## Current state

**Entry points to experimental features (renderer)**

- `apps/app/src/mainview/components/launcher/root-commands.ts` — commands
  `new-app` ("New App"), `new-source-widget` ("New Widget from a Source…") and
  `activity` ("Activity").
- `apps/app/src/mainview/components/launcher/views/root-items.ts:314-333` —
  `askSection()` always adds a `build-app` row under the Ask row:

  ```ts
  items: [
    { connection: askWith, id: ASK_ITEM_ID, kind: "ask", prompt },
    { connection: askWith, id: BUILD_APP_ITEM_ID, kind: "build-app", prompt },
  ],
  ```

- `apps/app/src/mainview/components/launcher/views/use-root-sections.ts:64` —
  an empty-state hint "Describe a tool and press ↵ on Build an app".
- `apps/app/src/mainview/components/widgets/widget-actions.ts:57` — the
  widget menu item `add-action` ("Add Action…").
- `apps/app/src/mainview/components/launcher/views/settings-view.tsx` —
  Settings groups "Actions" (Activity) and "Sources".
- Saved apps appear as root rows (`kind: "mini-app"`) and saved actions on
  widgets; both must keep working for anyone who has them.

**The exemplar for a boolean setting** (follow it end to end):

- `packages/core/src/config.ts` — `AppConfig.clipboardLookups?: boolean`
  in `~/.config/conch/conch.json`.
- `apps/app/src/bun/launcher-config.ts` — `readClipboardLookups` /
  `writeClipboardLookups` (zod-parsed).
- `packages/rpc/src/schema.ts:254-262` — `getClipboardLookups` /
  `setClipboardLookups` requests; handlers in `apps/app/src/bun/rpc.ts:814`
  and `:918`.
- `apps/app/src/mainview/lib/ipc.ts:712` — renderer wrappers; the browser IPC
  stub emulates them.
- `apps/app/src/mainview/components/launcher/views/settings/use-clipboard-lookup-setting.ts`
  and `clipboard-lookup-row.tsx` — hook and row.

**Stores that reveal prior use** (bun): `mini-apps.enc`, `actions.enc`,
`mcp-servers.enc`, `http-endpoints.enc`, and widgets whose `source.kind` is
`mcp` or `http`.

**Models** — `packages/rpc/src/ai-providers.ts`:

```ts
anthropic: { defaultModel: "claude-opus-5-5",
  suggestedModels: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] },
google:    { defaultModel: "gemini-2.5-pro",
  suggestedModels: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-3.1-pro-preview"] },
local:     { defaultModel: "llama3", suggestedModels: ["llama3", "qwen2.5-coder"] },
openai:    { defaultModel: "gpt-5.2", suggestedModels: ["gpt-5.2", "gpt-5-mini", "gpt-4.1"] },
```

**README** — 234 lines; the only images are the logo. Features are listed in
this order: launcher, ask, widgets, boards, agents, apps, engines, native.
"Apps and write actions are experimental" is the last sentence of the Apps
paragraph (line 60).

**Release notes** — `.github/workflows/release.yml:89` creates the release with
`--generate-notes`, which lists merged PR titles. For `v0.1.0-beta.1` that
produced the old app's history. `CHANGELOG.md` has an accurate "Unreleased"
section for the launcher.

**Video** — `apps/video/` (Remotion). `render:real` cuts the real launcher out
of recordings in the git-ignored `apps/video/public/footage/`; its README
explains re-recording. Output goes to `apps/video/out/`.

## Commands you will need

| Purpose           | Command                                                           | Expected on success       |
| ----------------- | ----------------------------------------------------------------- | ------------------------- |
| Typecheck         | `bun run check-types`                                             | exit 0                    |
| Lint + format     | `bun run check`                                                   | exit 0                    |
| App tests, scoped | `bun run --cwd apps/app test:unit <path>` / `test:browser <path>` | all pass                  |
| Everything, once  | `bun run --cwd apps/app test`                                     | all pass                  |
| e2e               | `bun run --cwd apps/app e2e`                                      | all pass                  |
| Render the video  | `bun run --cwd apps/video render:real`                            | file in `apps/video/out/` |

This plan changes flows under `apps/app/e2e/`, so the e2e suite is part of
done.

## Implementation rules relevant to this plan

- The switch hides **authoring entry points**. It is not a security boundary:
  every existing gate (write opt-in, native confirm, review tick, audit log)
  stays exactly as it is, and bun handlers are not changed to refuse calls.
- Saved apps, saved actions and source widgets keep appearing and running with
  the switch off. Nothing a user made may disappear.
- React: one small provider or hook for the setting; do not thread a boolean
  prop through the launcher tree. No `forwardRef`. Derive visibility in
  render.
- TypeScript strict; no `any`; no comments unless the _why_ is non-obvious.
- Copy is plain. No "✨", no "powerful", no "beta-quality".

## Design

### Part A: the Experimental switch

- `AppConfig.experimental?: boolean`.
- `readExperimental()` in `launcher-config.ts`: when the key is absent, return
  `true` if any of the stores above holds a record (prior use), else `false`,
  and **persist the answer**, so the check runs once. `writeExperimental(bool)`
  mirrors `writeClipboardLookups`.
- Requests `getExperimental` / `setExperimental`; a `experimentalChanged`
  message to every window is not needed (only the launcher shows these entry
  points) — the renderer updates its own state on a successful set.
- Renderer: `useExperimental()` backed by a small context provider mounted
  with the other launcher providers (`components/app-providers.tsx`), loading
  once and exposing `{ enabled, set }`. While loading, treat it as off.
- With the switch **off**, hide:
  - commands `new-app`, `new-source-widget`, `activity`;
  - the `build-app` row in `askSection()` (pass a flag into
    `buildRootSections`' input);
  - the "Build an app" empty-state hint;
  - the `add-action` item in widget menus, **unless the widget already has
    actions** (then editing must stay reachable);
  - the Settings groups "Actions" and "Sources".
    The `activity` command and the Settings "Actions" group stay visible when the
    audit log has entries.
- Settings gets a last group before About, "Experimental":
  label "Apps, write actions and sources", description "Small tools you
  describe, buttons that change data, and widgets that read MCP servers or
  HTTP APIs. These change between releases.", with the same toggle control the
  clipboard row uses.
- Browser IPC stub: default **on**, so the existing e2e specs
  (`mini-app-flow`, `action-flow`, `actions`, `source-widget-flow`) keep
  passing unchanged. Add one spec that turns it off and asserts the entry
  points are gone and a saved app still opens.

### Part B: default models chosen by evidence

Run plan 028's eval for each provider's suggested models that the owner has a
key for. For each provider, the default becomes **the cheapest suggested model
whose accuracy is within 3 points of that provider's best on both sets**.
Record the table in the validation note. Without eval numbers, do not change
`defaultModel` for hosted providers.

Independently of the eval: the local default becomes `qwen2.5-coder` (a code
model; `llama3` is a general model two generations old) and stays first in
`suggestedModels`.

### Part C: README

1. A demo directly under the tagline: a short looping capture of the ask flow
   (summon → question → streaming SQL → chart), as a GIF under 8 MB or an MP4
   attached to the repo, stored at `.github/demo.gif`. Render it with
   `apps/video`. This needs footage only the owner can record; see STOP
   conditions.
2. Feature order: launcher, ask, `>` / `#` / lookup, widgets, boards and
   watches, agents (MCP server), engines and connectivity, native feel.
3. A final section, "Experimental", holding the Apps paragraph and a new
   paragraph on write actions and MCP/HTTP sources, opening with: "Off until
   you turn them on in Settings → Experimental."
4. One line in Install: "macOS first. Windows and Linux are not planned yet."

### Part D: release notes

- `release.yml`: replace `--generate-notes` with notes taken from
  `CHANGELOG.md`: the section whose heading matches the version being
  released, or "Unreleased" for a beta. Extract it in a small script
  (`apps/app/scripts/release-notes.ts`, pure function + test) and pass
  `--notes-file`.
- Write the corrected body for the existing `v0.1.0-beta.1` release to
  `.factory/validation/030-beta-1-release-notes.md`. **Editing the published
  release (`gh release edit v0.1.0-beta.1 --notes-file …`) is outward-facing
  and needs the owner's go-ahead**; give them the command.

## Scope

**In scope**:

- `packages/core/src/config.ts`, `apps/app/src/bun/launcher-config.ts` (+ test),
  `apps/app/src/bun/rpc.ts` (two handlers), `packages/rpc/src/schema.ts`
- `apps/app/src/mainview/lib/ipc.ts`, the browser IPC stub
- `apps/app/src/mainview/components/app-providers.tsx`, a new
  `components/experimental/` (provider, hook, settings row, tests)
- `apps/app/src/mainview/components/launcher/root-commands.ts`,
  `views/root-items.ts`, `views/use-root-sections.ts`,
  `views/settings-view.tsx`, `components/widgets/widget-actions.ts`, their
  tests and snapshots
- `apps/app/e2e/` — one new spec
- `packages/rpc/src/ai-providers.ts` (+ test)
- `README.md`, `.github/demo.gif`, `CHANGELOG.md`
- `.github/workflows/release.yml`, `apps/app/scripts/release-notes.ts` (+ test)
- `.factory/validation/030-launch-surface.md`,
  `.factory/validation/030-beta-1-release-notes.md`

**Out of scope**:

- Removing any feature or changing bun-side gates.
- `@conch/rpc` protected contracts (`mini-app.ts`, `action.ts`, `source.ts`,
  `widget.ts`).
- The Agents (MCP server) feature: it is read-only and stays visible.
- A website or docs site.
- Editing the published release without the owner's go-ahead.

## Git workflow

- Feature branch (`feat/030-launch-surface`, or the operator's current branch).
- Commit only if authorized: `Hide experimental features behind a switch (plan 030)`.
- Do not push, tag, or edit a GitHub release unless instructed.

## Steps

1. Part A bun side: config, read/write with the prior-use check, requests,
   tests (fresh install → off and persisted; a mini-app record → on).
2. Part A renderer: provider, hook, the hidden entry points, the Settings
   group; update snapshots after reviewing the diff.
3. Stub and the new e2e spec; run the full e2e suite.
4. Part D: the notes script, the workflow change, the corrected beta notes
   file.
5. Part C text changes (everything but the demo file).
6. Part B, when eval numbers exist.
7. Demo: render and add `.github/demo.gif` when footage exists.

## Test plan

- `launcher-config.test.ts`: the four prior-use cases, persistence, zod
  rejection of a non-boolean.
- `root-commands` and `root-items` tests: with the flag off, no `new-app`,
  `new-source-widget` or `build-app`; with it on, today's output exactly.
- `widget-actions` test: `add-action` hidden when off and the widget has no
  actions; shown when the widget has actions.
- Settings browser test: the group renders, the toggle calls
  `setExperimental`, an error restores the previous state (as the clipboard
  row's test does).
- `release-notes.test.ts`: picks the version section; falls back to
  Unreleased for a beta; fails loudly when neither exists.
- e2e: switch off → typing a question shows Ask but no "Build an app";
  "New App" does not match; a pre-seeded saved app still opens.

## Done criteria

- [ ] `bun run check`, `bun run check-types`, `bun run --cwd apps/app test`
      and `bun run --cwd apps/app e2e` pass
- [ ] Fresh config: the root, the command list, widget menus and Settings show
      no app, action or source authoring entry point
- [ ] A config dir that already holds a mini-app or an action shows everything
      as before, with no user step
- [ ] `git diff 9bc93682 -- packages/rpc/src/mini-app.ts packages/rpc/src/action.ts packages/rpc/src/source.ts packages/rpc/src/widget.ts` is empty
- [ ] `grep -n "generate-notes" .github/workflows/release.yml` returns nothing
- [ ] README: experimental features appear only under "Experimental"; the
      demo is the first thing after the tagline, or the validation note says it
      waits on footage
- [ ] The validation note holds the model table and the chosen defaults, or
      says Part B waits on eval numbers
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- No footage exists in `apps/video/public/footage/` and the executor cannot
  record the desktop app: finish everything else, leave the README without a
  broken image link, and report that the demo waits on the owner.
- Hiding an entry point would strand existing data (an app or action that can
  no longer be edited or deleted with the switch off). Keep that path visible
  and report it.
- The owner has not approved editing the published release: stop at the notes
  file.

## Maintenance notes

- A feature leaves "Experimental" by deleting its condition, not by adding a
  second switch.
- New authoring entry points for apps, actions or sources must read
  `useExperimental()`; a reviewer should grep for `new-app`-style additions.
- Deferred: showing the estimated cost of an ask; a website; a short "what is
  experimental" page linked from the Settings row.
