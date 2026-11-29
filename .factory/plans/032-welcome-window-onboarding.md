# Plan 032: A welcome window walks a new user to their first answer

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- apps/app/src/bun/index.ts apps/app/src/bun/panel-windows.ts apps/app/src/bun/panel-ref.ts apps/app/src/bun/rpc.ts apps/app/src/bun/launcher.ts apps/app/src/bun/tray-status.ts packages/core/src/config.ts packages/rpc/src/schema.ts apps/app/src/mainview/routes apps/app/src/mainview/components/connection-form apps/app/src/mainview/components/launcher/views`
> and `git status --short`. At planning time the tree held plans 026–030
> uncommitted on top of `9bc93682`; those changes are the baseline this plan
> builds on, not drift. Pause only if drift invalidates a protected contract or
> a decision below.

## Status

- **Priority**: P1
- **Effort**: L
- **Risk**: MED
- **Depends on**: plans 026 (pasted URLs, TLS), 029 (AI context fields in the
  connection form) and 030 (experimental switch) as they exist in the tree.
  `.factory/plans/033-hotkey-recorder-and-login-item.md` builds on this plan.
- **Category**: direction
- **Planned at**: commit `9bc93682` + uncommitted plans 026–030, 2026-11-28

## Why this matters

Conch is a menu-bar app with no Dock icon. On first launch a new user sees a
small icon in the menu bar and nothing else; if they find the panel, it says
"No databases yet" in one line and offers a form. Nothing tells them the hotkey,
nothing asks for an AI provider until a question fails, and nothing ends with an
answer. Raycast solves the same problem with a welcome window: one idea per
screen, one primary button, keyboard-first, ending with "press the hotkey".
This plan gives Conch that window, ending with the user's first question staged
in the launcher.

## Decisions recorded in this plan (owner, 2026-11-28)

- **Surface**: a separate welcome window, like Raycast's, not the launcher
  panel.
- **Steps**: Welcome → Hotkey → Connect your database → AI provider → Ready
  (with a first question to try). The owner also chose a hotkey recorder and a
  launch-at-login toggle; those need native work and are plan 033. In this plan
  the Hotkey step shows the current hotkey read-only, and the Ready step has no
  login toggle yet.
- **Raycast is the reference for structure and behaviour, not its look.** Conch
  keeps its own tokens, type, the vermilion mark and motion system.

Defaults chosen by the planner (change before building if you disagree):

1. The window opens on launch only when onboarding was never completed **and**
   there are no saved connections. An existing user with connections is marked
   complete silently and never sees it.
2. Every step after Welcome can be skipped. Skipping Connect still finishes
   onboarding; the launcher's existing first-run row stays as the fallback.
3. Closing the window (red button or ⌘W) counts as finished, so it never
   reopens by itself. It can be reopened from the root command
   "Set Up Conch…" and from the tray menu.

## Current state

**Bun process**

- `apps/app/src/bun/index.ts` — `main()` creates the RPC handlers
  (`createAppRpcs`), panel windows (`createPanelWindows`) and the launcher
  (`createLauncher`), then `rpcs.background.start()`. Hard rule, first line of
  the file: do not import `@conch/core` here (its WASM top-level await before
  `electrobun/main` deadlocks the worker). Put first-launch logic in a module
  called from `createAppRpcs` / `background.start`, as other services are.
- `apps/app/src/bun/launcher.ts` — `createLauncher()` creates the panel
  `BrowserWindow` (transparent, always on top, `titleBarStyle: "hidden"`), the
  tray, and registers the hotkey. `LauncherController` has `show`, `hide`,
  `navigate(view)`, `toggle`, `runModal`. The tray menu comes from
  `tray-status.ts` (`trayMenu`, `trayActionOf`); `tray.on("tray-clicked")`
  switches on action kinds `open | settings | quit | update | watches |
open-watched`. Check whether the panel is visible at startup (it is created
  without `hidden`); on first run the welcome window must be the only visible
  window.
- `apps/app/src/bun/panel-windows.ts` — `createPanelWindows()` opens
  `BrowserWindow`s for `PanelRef`s (`apps/app/src/bun/panel-ref.ts`:
  `kind: "board" | "app"`, `windowKey(ref)`, `panelUrl(baseUrl, ref)` →
  `#/<kind>/<id>`). Windows get `titleBarStyle: "hiddenInset"`, a remembered
  frame, and their own RPC from `createRpc(ref)`.
- Electrobun `BrowserWindow` options (`apps/app/.hutch/types/sdks/main/core/BrowserWindow.d.ts`)
  include `frame`, `titleBarStyle`, `hidden`, `activate`, `transparent` and
  `styleMask` with `Titled`, `Closable`, `Miniaturizable`, `Resizable`,
  `FullSizeContentView` (see `proc/native.d.ts:348`).
- `apps/app/src/bun/rpc.ts`:
  - `LauncherOnlyMethod` (line ~222) lists methods other windows are refused,
    including `pickCaCertificate` and `pickSshIdentityFile`
    (`refuseOutsideLauncher`, `boardRefusals()`).
  - `createWindowRpc(ref)` (line ~1032) gives `app` windows extra methods and
    every other window `boardHandlers`.
  - `common` handlers already include `saveConnections`, `testConnection`,
    `connectToDatabase`, `addSampleDatabase`, `saveAiSettings`,
    `testAiSettings`, `getLauncherHotkey`, `getSchema`.
- `packages/core/src/config.ts` — `AppConfig` in `~/.config/conch/conch.json`
  (`launcherHotkey`, `clipboardLookups`, `watchingPaused`, `theme`,
  `experimental`). `apps/app/src/bun/launcher-config.ts` is the exemplar for
  reading and writing one config key with zod.
- `packages/rpc/src/schema.ts:94` — `LauncherNavigateView`, including
  `{ kind: "ask-draft"; prompt: string; connection: string | null }` (fills the
  launcher input, never runs) and `"root"`. `DEFAULT_LAUNCHER_HOTKEY` is
  `"Option+Shift+Space"`, `SAMPLE_CONNECTION_ID` is `"sample-store"`.

**Renderer**

- Routes (`apps/app/src/mainview/routes/`): `index.tsx` (launcher),
  `board.$boardId.tsx`, `app.$appId.tsx`, `__root.tsx` (wraps `AppProviders`).
  `routeTree.gen.ts` is generated by the TanStack Router Vite plugin when Vite
  runs; never edit it by hand.
- `components/connection-form/` — `ConnectionForm({ connection?, onSuccess?,
draft? })` with TLS (026), SSH (027) and AI context (029) sections, and
  `parse-connection-url.ts` (`parseConnectionUrl(text)` returns form fields or
  `null`). `DATABASE_OPTIONS` and `EMOJI_BY_TYPE` in `constants.ts`;
  engine icons in `components/icons/database-icons` (`DATABASE_ICON_MAP`).
- `components/launcher/views/settings/` — `AiSettingsSection` built on
  `useAiSettingsForm()` (provider select, key field, model field, test, save);
  `HotkeyRow` + `useLauncherHotkeySetting()` (read-only, shows `KeyCombo`
  keycaps from `formatAccelerator`).
- `components/launcher/views/use-sample-database.ts` and
  `first-run-note.tsx` — today's first-run path inside the panel.
- `components/launcher/root-commands.ts` — `rootCommands(handlers)`; the
  exemplar for adding "Set Up Conch…".
- `components/brand/conch-mark.tsx` — the mark.
- Motion: `lib/motion.ts` (`SPRING`, `SPRING_SOFT`, `FADE_IN/OUT`,
  `useMotionPreset()`), primitives in `components/motion/` (`Pressable`,
  `Reveal`, `SwapText`). `MotionConfig reducedMotion="user"` wraps the app.
- Type roles: `type-input | title | body | meta | micro` utilities; tokens from
  the theme store (`lib/theme/`); `bg-scrim`, `--brand` (vermilion: the mark,
  the caret and progress only).
- Browser mode: `lib/browser-ipc-stub.ts` emulates bun; e2e specs live in
  `apps/app/e2e/` and can record requests through `globalThis.__conchIpcLog`.

## Commands you will need

| Purpose            | Command                                               | Expected on success |
| ------------------ | ----------------------------------------------------- | ------------------- |
| Typecheck          | `bun run check-types`                                 | exit 0              |
| Lint + format      | `bun run check` (`bunx oxfmt <files>` to format)      | exit 0              |
| Unit (pure logic)  | `bun run --cwd apps/app test:unit <path>`             | all pass            |
| Browser components | `bun run --cwd apps/app test:browser <path>`          | all pass            |
| All app tests once | `bun run --cwd apps/app test`                         | all pass            |
| e2e                | `bun run --cwd apps/app e2e`                          | all pass            |
| Web build          | `bun run dev:web` → `http://localhost:3001/#/welcome` | page renders        |
| Desktop            | `bun run --cwd apps/app desktop:dev`                  | app launches        |

The desktop check uses a temporary config directory so the real
`~/.config/conch` is untouched; see Step 7.

## Implementation rules relevant to this plan

- TypeScript strict; no `any`; no unsafe casts; no comments unless the _why_ is
  non-obvious. React 19: ref as a prop, no `forwardRef`. Components over ~150
  lines or with more than one responsibility get split; one component per file;
  at most ~6 props; no boolean-prop proliferation (use a `step` union).
- State: the step machine is a `useReducer` with a discriminated union; derive
  everything else in render. Hotkeys live in a `useWelcomeKeys` hook.
- Reuse, don't fork: the Connect step renders the existing `ConnectionForm`; the
  AI step reuses `useAiSettingsForm` and the existing field components. If a
  component needs a different layout, add a `variant`, do not copy it.
- Bun validates everything the window sends (zod), as for every other window.
- Copy is quiet and specific. No "✨", no "powerful", no exclamation marks.
- Accessibility: each step's heading receives focus when the step changes; the
  step indicator is `aria-label="Step 2 of 5"`; status text uses `role="status"`;
  visible focus rings; every control reachable by keyboard; WCAG AA contrast.
- Motion: step changes slide 24 px and fade with `SPRING_SOFT`; under reduced
  motion they cross-fade only. No decorative loops. The mark may do one entrance
  on the Welcome step.

## Design

### The window

- `PanelRef` gains `kind: "welcome"` (id `"main"`), URL `#/welcome/main` via
  `panelUrl`, window key `welcome:main`. Add a `welcome.$id.tsx` route (or
  `welcome.tsx` with a matching `panelUrl` special case — pick one and keep
  `panelUrl` the single source of the URL).
- Fixed size 640 × 560 pt, centered on the cursor's screen, `titleBarStyle:
"hiddenInset"`, not resizable, not full-screen, closable and miniaturizable
  (via `styleMask`). Not always on top. Its frame is not remembered.
- Its RPC (`createWindowRpc` for `kind: "welcome"`): `common` plus
  `pickCaCertificate`, `pickSshIdentityFile` (so the full connection form works)
  plus the new welcome methods below; every other launcher-only method stays
  refused.

### First launch

`apps/app/src/bun/onboarding.ts` (pure decisions + a small service):

```ts
export type OnboardingRecord = { completedAt: string; outcome: "finished" | "closed" | "existing-user" };
// AppConfig.onboarding?: OnboardingRecord
export const shouldOpenWelcome = (record: OnboardingRecord | undefined, connectionCount: number): "open" | "mark-existing" | "skip";
```

- Called once from `background.start()` (or the equivalent startup hook in
  `createAppRpcs`), after `rpcs` and `windows` exist.
- `"open"`: open the welcome window, keep the launcher hidden.
- `"mark-existing"`: write `{ outcome: "existing-user" }`.
- Any read or write failure logs and opens nothing: never block startup.

New requests (welcome window and launcher):

| Request            | Does                                                                           |
| ------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openWelcome`      | Opens or focuses the welcome window (launcher only; used by the root command). |
| `finishOnboarding` | `{ outcome: "finished"                                                         | "skipped", tryView: LauncherNavigateView \| null }`: writes the record, closes the window, then shows the launcher with `tryView`(or`"root"`). Validated with zod; `tryView`limited to`"root"`and`ask-draft`. |

The window's `close` event writes `{ outcome: "closed" }` if nothing was
written yet. The tray menu gains "Set Up Conch…" (action kind `welcome`).

### The flow

`components/welcome/` (one component per file):

| File                                                                                             | Role                                                              |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `welcome-view.tsx`                                                                               | Layout: step body, footer with step dots, Back and primary button |
| `use-welcome-flow.ts`                                                                            | `useReducer` step machine + what the primary button does per step |
| `use-welcome-keys.ts`                                                                            | ↵ primary, ⌘[ or ⌥← back, Esc does nothing (no accidental exit)   |
| `step-dots.tsx`                                                                                  | Five dots; the current one in `--brand`, done ones in foreground  |
| `steps/welcome-step.tsx`, `hotkey-step.tsx`, `connect-step.tsx`, `ai-step.tsx`, `ready-step.tsx` | One per step                                                      |
| `first-question.ts`                                                                              | Pure: suggests a first question from a schema                     |

Steps (title / body / primary button):

1. **Welcome** — the mark, "Welcome to Conch", "Ask your database a question
   from any app, and keep the answers you need." Primary: "Get Started ↵".
2. **Hotkey** — large keycaps of the current hotkey (`KeyCombo`,
   `formatAccelerator`), "Your hotkey", "Press it from any app to open Conch.
   Press it again, or Esc, to go back to what you were doing." A muted line:
   "You can change it in Settings." Primary: "Continue". (Plan 033 turns the
   keycaps into a recorder.)
3. **Connect your database** — "Connect your database", "Paste a connection URL
   or choose an engine. Your credentials stay on this Mac."
   - A large URL field. Pasting or typing text that `parseConnectionUrl`
     accepts opens the form pre-filled (the user still names, tests and saves).
   - A grid of the eight engines (icon + label, keyboard-navigable with arrows);
     choosing one opens `ConnectionForm` with that type inside the step, with a
     "Back to engines" link.
   - "Try the sample database instead" (calls `addSampleDatabase`).
   - Primary: "Continue", enabled once a connection was saved or the sample was
     added; the step shows "Connected to {name} · {latency} ms" when done.
     A secondary "Skip for now".
   - Saving makes the new connection the active one (the same `activate` path
     the launcher uses; reuse `ConnectionsProvider` if it can mount in this
     window, else call the same IPC sequence and say which in the report).
4. **AI provider** — "Choose how Conch writes SQL", "Pick a provider and paste a
   key, or run a local model. The key is encrypted on this Mac." Provider
   choices as large rows (Anthropic, OpenAI, OpenRouter, Google, Local), then
   the existing key, model and test controls. Primary: "Continue" after a
   successful save; secondary "Skip — you can still run SQL with > and browse
   tables with #".
5. **Ready** — "You're all set", the hotkey keycaps again, and up to three
   first questions as rows:
   - With an AI provider: from `firstQuestion(schema)` (below).
   - Without one: `> SELECT * FROM {table} LIMIT 20` and `#{table}`.
   - Choosing a row (↵ on it, or click) calls `finishOnboarding` with an
     `ask-draft` view (prompt + connection id), which closes the window and
     opens the launcher with the question typed but not run.
   - Primary: "Open Conch" (finishes with `"root"`).

`firstQuestion(schema, now)` — pure, deterministic:

- Sample database (`SAMPLE_CONNECTION_ID`): fixed set — "Revenue by month this
  year", "Top 10 customers by total spent", "Orders by status".
- Otherwise rank tables by row estimate, skip names that look internal
  (`schema_migrations`, `_prisma_migrations`, `ar_internal_metadata`,
  `knex_*`, `flyway_*`, `django_*`, `__*`). For the largest table with a
  timestamp-like column (`created_at`, `inserted_at`, `createdAt`, `date`):
  "New {table} per week over the last 3 months". For a table with a
  `status`-like column: "{Table} by status". Fallback: "How many rows are in
  each table?". Table names humanised (`order_items` → "order items").

### Launcher changes

- Root command "Set Up Conch…" (keywords: welcome, onboarding, setup, start)
  calling `openWelcome`.
- The existing first-run row and sample command stay as they are.

### Browser mode and e2e

- The stub implements `openWelcome` (opens `#/welcome/main` in a new tab, like
  `openBoard`), `finishOnboarding` (records the call; navigates to `#/` and
  emits `launcherNavigate` with the view), and keeps `addSampleDatabase`,
  `saveConnections`, `testConnection`, `saveAiSettings`, `testAiSettings`.

## Scope

**In scope**

- `apps/app/src/bun/onboarding.ts` (+ test), `panel-ref.ts` (+ test),
  `panel-windows.ts`, `rpc.ts`, `tray-status.ts` (+ test), `launcher.ts`
  (tray action, first-run visibility), `index.ts` only if startup ordering needs
  it (no `@conch/core` import)
- `packages/core/src/config.ts`, `packages/rpc/src/schema.ts`
- `apps/app/src/mainview/routes/welcome*.tsx`,
  `apps/app/src/mainview/components/welcome/**` (+ tests, snapshots),
  `components/launcher/root-commands.ts` (+ test), `lib/ipc.ts`,
  `lib/browser-ipc-stub.ts`
- Small `variant` additions to `ConnectionForm` or AI settings components if the
  window layout needs them (+ tests)
- `apps/app/e2e/onboarding-flow.spec.ts` (create)
- `README.md` ("First run" paragraph), `CHANGELOG.md`
- `.factory/validation/032-welcome-window-onboarding.md` (create)

**Out of scope**

- Recording a new hotkey and launch at login — plan 033.
- Account creation, telemetry, email capture, video or tutorial screens.
- Changing what the launcher's first-run row does.
- The protected `@conch/rpc` contracts (`card-spec.ts`, `widget.ts`,
  `action.ts`, `mcp.ts`, `theme.ts`, `mini-app.ts`, `source.ts`).

## Git workflow

- Work on a feature branch (`feat/032-welcome-window`, or continue the
  operator's current branch). Never commit to `main`.
- Commit only if authorized: `Add a welcome window for first launch (plan 032)`.
- Do not push or open a PR unless instructed.

## Steps

### Step 1: Record and decision (bun, pure)

`OnboardingRecord`, `shouldOpenWelcome`, config read/write with zod, tests for
all three outcomes and for a corrupt config value (treated as absent once, then
overwritten).

### Step 2: The window kind and its RPC

`PanelRef` `welcome`, URL, fixed-size window options, `createWindowRpc` branch,
`openWelcome`, `finishOnboarding`, close handling, tray item. Test the handler
set: the welcome RPC refuses `executeAction`, `saveAction`, `setThemeSettings`
(launcher-only methods other than the two pickers).

### Step 3: Startup

Open the welcome window on first launch; make sure the launcher panel is not
shown alongside it. Mark existing users.

### Step 4: Route, layout, step machine, keys

`welcome-view.tsx`, `use-welcome-flow.ts`, `use-welcome-keys.ts`,
`step-dots.tsx`, Welcome and Hotkey steps.

### Step 5: Connect and AI steps

Reusing `ConnectionForm` and the AI settings pieces; URL paste; engine grid;
sample database.

### Step 6: Ready step and `firstQuestion`

### Step 7: Prove it

- Browser: `bun run dev:web`, walk `#/welcome/main` with the keyboard only, in
  dark and light themes and with reduced motion; screenshots of each step into
  the validation note's folder (`.factory/validation/032/`).
- e2e (below).
- Desktop: run `desktop:dev` with `HOME` pointed at a temporary directory (so
  `~/.config/conch` resolves there; confirm with `packages/core/src/paths.ts`)
  and verify: the welcome window is the only window on first launch; finishing
  with a question opens the launcher with it typed; relaunching does not open
  the window again; "Set Up Conch…" reopens it. Use the `cua-driver` skill to
  drive and screenshot the native window. If the app cannot start with a
  different `HOME`, record that and test with a backup of the real config
  directory restored afterwards **only if the owner agrees**; otherwise mark
  NOT RUN.

## Test plan

- `onboarding.test.ts`: `shouldOpenWelcome` for (no record, 0 connections),
  (no record, 2 connections), (record, 0 connections).
- `panel-ref.test.ts`: welcome URL and key; board keys unchanged.
- RPC handler test: refused and allowed methods for the welcome window;
  `finishOnboarding` rejects a `tryView` other than `root`/`ask-draft`.
- `first-question.test.ts`: sample set; created_at table; status table;
  internal tables skipped; empty schema fallback; humanised names.
- `use-welcome-flow` test: next/back/skip transitions; Continue disabled on
  Connect until saved; AI skip.
- Browser tests per step (render, primary interaction, keyboard), plus
  snapshots of each step in the populated state and the Connect step's error
  state (failed test connection).
- e2e `onboarding-flow.spec.ts`: open `#/welcome/main`, ↵ through Welcome and
  Hotkey, paste a Postgres URL and save, skip AI, choose the second suggested
  row, assert `finishOnboarding` was called with an `ask-draft` view and the
  launcher input holds the prompt; a second test adds the sample database.

## Done criteria

- [ ] `bun run check`, `bun run check-types`, `bun run --cwd apps/app test` and
      `bun run --cwd apps/app e2e` pass
- [ ] A fresh config directory and no connections: launching shows only the
      welcome window (desktop check recorded, or NOT RUN with the reason)
- [ ] A config directory with connections and no onboarding record: no welcome
      window, and the record is written as `existing-user` (unit test)
- [ ] The whole flow works with the keyboard alone (e2e + recorded browser
      walk-through)
- [ ] Finishing from a suggested question opens the launcher with that question
      typed and not run
- [ ] The welcome window cannot call `executeAction`, `saveAction` or theme
      writes (test)
- [ ] `git diff 9bc93682 -- packages/rpc/src/card-spec.ts packages/rpc/src/widget.ts packages/rpc/src/action.ts packages/rpc/src/mcp.ts packages/rpc/src/theme.ts packages/rpc/src/mini-app.ts packages/rpc/src/source.ts`
      shows no change from this plan
- [ ] Screenshots of every step (dark, light) in `.factory/validation/032/`
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- Electrobun cannot open a non-resizable window, or a second window on launch
  steals the hotkey or focus handling in `focus-policy.ts` in a way that cannot
  be fixed in scope. Report what happens.
- `ConnectionForm` cannot render outside the launcher without
  `ConnectionsProvider` and the provider cannot mount in another window. Report
  the dependency; do not duplicate the form.
- Making the launcher hidden at startup changes how the cold-start link
  routing (`link-router.ts`, `launcher.navigate` before `rendererReady`) works.

## Maintenance notes

- Plan 033 replaces the Hotkey step's keycaps with a recorder and adds a
  launch-at-login toggle to the Ready step; keep both steps' bodies small so
  those additions slot in.
- Any new first-run requirement (a permission, a new provider) is a new step in
  `use-welcome-flow.ts`, not a new window.
- Reviewers: check that the welcome RPC is not `launcherHandlers`, and that
  closing the window mid-flow never leaves a half-saved connection (the form
  saves only on its own Save).
- Deferred: importing connections from TablePlus, Postico or `~/.pgpass`; a
  "What's new" window for updates.
