# Validation: plan 032, welcome window onboarding

Built on `t3/coach-product-critique-research` on top of the uncommitted plans 026–030, 2026-11-28/29. Not committed.

## What was built

- **Bun**: `onboarding.ts` (record in `conch.json` `onboarding`, `shouldOpenWelcome`, `finishOnboarding` validation, close handling), `window-handlers.ts` (handler sets per window, moved out of `rpc.ts`), `PanelRef` kind `welcome` (`#/welcome/main`, key `welcome:main`), a fixed 640×560 non-resizable window centered on the cursor's screen with no remembered frame, launcher created hidden when the welcome window opens, tray item and root command "Set Up Conch…", and a Window menu (Minimize ⌘M, Close ⌘W).
- **Renderer**: `components/welcome/` (step machine, keys, dots, five steps, `first-question.ts`), route `welcome.$id.tsx`, `AiSettingsForm` with a `welcome` variant (provider rows), `KeyCombo` `size="large"`, `withDatabaseType` shared by the form and the engine grid.
- **Launcher freshness**: the welcome window's connection and AI writes send a new `launcherDataChanged` message; `ConnectionsProvider`, `WidgetsProvider` and `useAiReadiness` reload on it. Without this the launcher, loaded once at startup, could not find a connection made during setup.

## Adaptations from the plan

- `firstQuestion(schema, now)` became `firstQuestions(connectionId, schema)` and `firstCommands(schema, { sql })`: nothing in the questions depends on the date. The schema comes from `peekSchema` (it resolves the default schema and opens the pool) rather than `getSchema`.
- The latency in "Connected to {name} · {n} ms" is the time `activate` took (connect + set active), measured in the renderer.
- The decision runs in `index.ts` before `createLauncher`, not in `background.start()`, because the launcher has to be created hidden to avoid a flash of two windows.
- Added the Window menu: without it ⌘W closed no window at all (boards included), and the plan counts ⌘W as finishing.

## Evidence

| Check                                    | Result                                                                                                                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`                          | pass                                                                                                                                                                                                                         |
| `bun run check-types`                    | pass                                                                                                                                                                                                                         |
| `bun run --cwd apps/app test`            | pass: 299 files, 2689 tests                                                                                                                                                                                                  |
| `bunx playwright test` (all e2e)         | pass: 49 tests                                                                                                                                                                                                               |
| `e2e/onboarding-flow.spec.ts`            | 2/2 pass: URL paste → save → skip AI → ↓ to the second row → launcher input holds `#events`, `finishOnboarding` called with `ask-draft`, no `runSql`; sample database → Open Conch → launcher root lists Sample Store        |
| Unit: `onboarding.test.ts`               | open / mark-existing / skip, corrupt record read as absent then overwritten, unreadable config opens nothing, finish rejects `settings`, `widget-run` and an empty prompt, close writes only when nothing was recorded       |
| Unit: `window-handlers.test.ts`          | welcome window refuses `executeAction`, `saveAction`, `prepareAction`, `setThemeSettings`, `saveTheme`, `importTheme`, `setWriteActionsAllowed`, `openWelcome`, `saveMiniApp`, `stageMiniAppAction`; keeps both file pickers |
| Browser: `welcome-view.browser.test.tsx` | 15 tests, 6 snapshots (Welcome, Hotkey, Connect choices, Connect failure, AI, Ready)                                                                                                                                         |

### Browser walk-through (keyboard only)

Script drove `http://localhost:3001/#/welcome/main` with keys only (↵, Tab, ←/→ in the engine grid, ⇧Tab, ⌘[, ↓) in dark, light and dark with `prefers-reduced-motion: reduce`. Each run ended with the launcher input holding `#events` and no page errors. Focus after each step change was the step heading; after choosing an engine, the first form field; after "Back to engines" or adding the sample, the heading again.

Screenshots: `032/dark-*.png`, `032/light-*.png` (1 welcome, 2 hotkey, 3 connect, 3b form, 3c connected, 4 AI, 5 ready, 6 launcher).

### Desktop (native, `HOME` set to a temporary directory)

Built with `electrobun build --env=dev` and started `Conch-dev.app/Contents/MacOS/launcher` with `HOME` pointed at an empty scratch directory, so the real `~/.config/conch` was not read or written. Driven with cua-driver.

1. First launch: the only window on screen was "Welcome to Conch", 640×560 (`desktop-1-welcome.png`). Two renderers reported ready; the launcher window existed but was not shown.
2. ↵ ↵, "Try the sample database instead": "Connected to Sample Store · 59 ms" against the real generated SQLite file.
3. ↵, Skip, Ready listed `> SELECT * FROM customers LIMIT 20` and `#customers` from the real schema.
4. Choosing the SQL row closed the welcome window and showed the launcher on Sample Store with the SQL typed and not run (`desktop-2-launcher-staged.png`). `conch.json` gained `onboarding: { outcome: "skipped" }`.
5. Relaunch with the same `HOME`: no welcome window, one renderer.
6. Hotkey → typed "setup" → ↵ on "Set Up Conch…": the welcome window opened again and the launcher hid.
7. With a second empty `HOME`: ⌘W on the welcome window closed it and wrote `outcome: "closed"`. ⌘W on the launcher panel leaves it open.

Not checked natively: the tray's "Set Up Conch…" item (covered by `tray-status.test.ts` and the launcher switch), and whether the green title-bar button still zooms a non-resizable window.

## Fixed along the way

- `e2e/lookup-flow.spec.ts` pressed ⌘, right after `goto("/")`, before the launcher had mounted its key handler. A slower first load (the welcome route was first imported eagerly) made two of its tests fail. The spec now waits for the search box, and the welcome route loads its view lazily so the launcher never pays for it.

## Known limitations

- The staged question shows the launcher's "From link" chip and link announcement, because setup reuses the `ask-draft` link view as the plan specified. A setup-specific marker would need a new `LauncherNavigateView` variant.
- A connection that fails to connect stays saved (the form saved it); the step offers "Edit connection".
- Light and dark screenshots are from the browser build; the native screenshots are dark only.
