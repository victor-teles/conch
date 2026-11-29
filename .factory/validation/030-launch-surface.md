# Validation: plan 030, launch surface

Date: 2026-11-28. Worktree branch `t3/coach-product-critique-research`, uncommitted, on
top of `9bc93682` with plans 026–028 already in the tree and plan 029 being built in
the same worktree at the same time. Verdict: **Parts A and D built and tested; Part B
done for the local default only (hosted defaults wait on eval numbers); Part C text
done, the demo waits on footage.**

## What was built

### Part A: the Experimental switch

| Where                                                                                           | What                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/config.ts`                                                                   | `AppConfig.experimental?: boolean`                                                                                                                                                                                                                                            |
| `packages/core/src/actions.ts`                                                                  | `createActionStore` exposes `list` (needed for the prior-use check; no other change)                                                                                                                                                                                          |
| `apps/app/src/bun/launcher-config.ts` (+ new test)                                              | `hasExperimentalData(traces)`, `readExperimental(priorUse)` (absent key → prior-use check, answer persisted, runs once), `writeExperimental` (zod boolean)                                                                                                                    |
| `apps/app/src/bun/rpc.ts`                                                                       | `getExperimental` → `{ enabled, hasActivity }` (prior use from the mini-app, action, MCP server, HTTP endpoint and widget stores; `hasActivity` from `readAudit({ limit: 1 })`), `setExperimental`. Both in the shared handlers, like the clipboard setting. No gate changed. |
| `packages/rpc/src/schema.ts`                                                                    | the two requests                                                                                                                                                                                                                                                              |
| `apps/app/src/mainview/lib/ipc.ts`, `browser-ipc-stub.ts`                                       | wrappers; the stub stores `conch-experimental` and defaults to **on**                                                                                                                                                                                                         |
| `components/experimental/experimental-provider.tsx`                                             | `ExperimentalProvider` + `useExperimental()` (`{ state, enabled, hasActivity, set, retry }`); loading and no-provider both read as off                                                                                                                                        |
| `components/experimental/experimental-row.tsx`                                                  | the Settings row, same checkbox, loading, save-error and retry states as the clipboard row                                                                                                                                                                                    |
| `components/launcher/launcher-panel.tsx`                                                        | mounts the provider around the launcher's other providers                                                                                                                                                                                                                     |
| `root-commands.ts`                                                                              | `newApp`, `newSourceWidget`, `openActivity` are nullable, like `addSample`; a null handler leaves the command out                                                                                                                                                             |
| `views/root-items.ts`                                                                           | `offerBuildApp` (default `true`) drops the `build-app` row                                                                                                                                                                                                                    |
| `views/use-root-sections.ts`                                                                    | reads the switch: hides New App, New Widget from a Source, Build an app and the "Build an app" hint; Activity stays while the audit log has entries                                                                                                                           |
| `widgets/widget-actions.ts`, `actions/use-widget-run-actions.ts`, `widgets/widget-run-view.tsx` | "Add Action…" and "Manage Actions…" hidden when off **and** the widget has no actions                                                                                                                                                                                         |
| `views/settings-view.tsx`                                                                       | Actions group shown when on or the audit log has entries; Sources group shown when on or any MCP server / HTTP endpoint exists; new last group "Experimental" before About                                                                                                    |
| `test/launcher-ipc.tsx`                                                                         | the shared test harness mounts the provider and answers `getExperimental` with on                                                                                                                                                                                             |
| `apps/app/e2e/experimental-flow.spec.ts`                                                        | new spec (see below)                                                                                                                                                                                                                                                          |

### Part B: default models

- `packages/rpc/src/ai-providers.ts`: local `defaultModel` is `qwen2.5-coder`, first in
  `suggestedModels` (`["qwen2.5-coder", "llama3"]`). Test added in
  `ai-providers.test.ts` (local default, and every provider's default is listed first).
- Hosted `defaultModel`s are **unchanged**: `CONCH_EVAL_API_KEY` is not set here, so no
  eval numbers exist. See "Waiting on the owner".

### Part C: README

- Features in the plan's order: launcher; ask; a new "`>` for SQL, `#` for tables, and
  lookups" section (moved out of Ask); widgets; "Boards and watches" (watches
  paragraph added); agents; engines and connectivity; native experience.
- New `## Experimental` section before Development, opening with "Off until you turn them
  on in Settings → Experimental.", holding the Apps paragraph, a new "Write actions and
  sources" paragraph, and the Apps shortcut table (moved out of Keyboard Shortcuts).
- Install: "macOS first. Windows and Linux are not planned yet."
- "What leaves your Mac" was left byte-for-byte as found (plan 029 owns it; checked with
  an md5 of the section before and after the edit). Its last bullet still mentions adding
  an MCP server or HTTP endpoint; that is a privacy note, not a feature description.
- No demo image: `apps/video/public/footage/` does not exist, so no image link was added.

### Part D: release notes

- `apps/app/scripts/release-notes.ts` (+ `release-notes.test.ts`): pure
  `releaseNotes(changelog, version)` takes the `## <version>` section (`0.1.0`,
  `v0.1.0`, `[0.1.0] - date`), falls back to `## Unreleased` only for a
  `X.Y.Z-beta.N` version, and throws when neither exists or the section is empty. CLI:
  `bun apps/app/scripts/release-notes.ts <version> [CHANGELOG.md]`. Both files added to
  `apps/app/tsconfig.json` `include` so `check-types` covers them.
- `.github/workflows/release.yml`: the `prepare-releases` job now checks out the tag,
  sets up bun 1.4.4, writes the notes to `$RUNNER_TEMP/release-notes.md` and creates the
  release with `--notes-file`. `--generate-notes` is gone.
- `RELEASING.md`: steps 2 and 5 describe the changelog-driven notes.
- `.factory/validation/030-beta-1-release-notes.md`: the corrected body for
  `v0.1.0-beta.1`, produced by the script from `CHANGELOG.md` **as it was at the tag**
  (`git show 9bc93682:CHANGELOG.md`, the tag's commit), so it leaves out TLS/SSH, which
  came after the beta.
- `CHANGELOG.md`: two lines under Unreleased (the switch, the local default).

## Done criteria

| Criterion                                                                                                  | Result             | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bun run check` passes                                                                                     | PASS               | Exit 0, "Found 0 warnings and 0 errors".                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `bun run check-types` passes                                                                               | PASS               | Exit 0, 15/15 tasks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `bun run --cwd apps/app test` passes                                                                       | PASS (after rerun) | Full run: 2607 passed, 3 failed in 2 files, all in plan 029's in-progress connection form (`AiContextSection` threw `reading 'onAiNotesChange'`; `connection-edit-view` snapshot of 029's new section). Rerun of those two files once 029 settled: 29/29 passed. New tests: `launcher-config.test.ts` (11), `release-notes.test.ts` (7), plus cases in `root-commands`, `root-items`, `ai-providers`, `settings-view`, `root-view-apps`, `widget-run-view`. No snapshot was updated. |
| `bun run --cwd apps/app e2e` passes                                                                        | PASS (after rerun) | Full run: 46 passed, 1 failed: `mini-app-flow` "builds a refund desk…" at its last `executeAction` count (17 s under the full parallel load). Rerun alone with `--repeat-each=3`: 6/6 passed. `action-flow`, `actions`, `source-widget-flow` passed with the stub's default on. New `experimental-flow.spec.ts`: 2/2.                                                                                                                                                                |
| Fresh config shows no app, action or source authoring entry point                                          | PASS               | Bun: `readExperimental` returns and persists `false` with empty stores (unit test). Renderer with the switch off: no `new-app`, `new-source-widget`, `activity` commands (`root-commands.test.ts`), no `build-app` row (`root-items.test.ts`, `root-view-apps`), no "Build an app" hint, no "Add Action…"/"Manage Actions…" (`widget-run-view`), no Actions/Sources groups (`settings-view`); e2e `experimental-flow` checks the root, the command search and Settings.              |
| A config dir with a mini-app or an action shows everything with no user step                               | PASS               | `hasExperimentalData` is true for a saved app, a saved action, an MCP server, an HTTP endpoint and a widget with an `mcp`/`http` source; `readExperimental` then persists `true` and never asks again (unit tests). Saved apps stay on the root and open with the switch off (browser test and e2e), and a widget with actions keeps both action items.                                                                                                                              |
| Protected contracts unchanged                                                                              | PASS               | `git diff 9bc93682 -- packages/rpc/src/mini-app.ts packages/rpc/src/action.ts packages/rpc/src/source.ts packages/rpc/src/widget.ts` is empty.                                                                                                                                                                                                                                                                                                                                       |
| `grep -n "generate-notes" .github/workflows/release.yml` returns nothing                                   | PASS               | grep exit 1, no output.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| README: experimental features only under "Experimental"; demo first after the tagline, or noted as waiting | PASS (demo waits)  | Apps, write actions, sources and the app shortcuts sit under `## Experimental`. The demo waits on footage (below). The untouched "What leaves your Mac" section still names MCP servers and HTTP endpoints in its privacy bullet.                                                                                                                                                                                                                                                    |
| Validation note holds the model table, or says Part B waits                                                | PASS (waits)       | Hosted defaults wait on eval numbers; local default changed to `qwen2.5-coder`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `.factory/plans/README.md` row updated                                                                     | NOT RUN            | The coordinator owns the plan index; it was not edited here.                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Waiting on the owner

1. **Hosted default models (Part B).** Run plan 028's eval for each suggested model you
   have a key for, then set each provider's `defaultModel` to the cheapest suggested model
   within 3 points of that provider's best on both sets:

   ```bash
   export CONCH_EVAL_API_KEY=…
   bun run --cwd apps/app eval:ask -- --provider anthropic --model claude-opus-5-5
   bun run --cwd apps/app eval:ask -- --provider anthropic --model claude-sonnet-5-5
   bun run --cwd apps/app eval:ask -- --provider anthropic --model claude-haiku-5-5
   bun run --cwd apps/app eval:ask -- --provider openai --model gpt-5.2
   bun run --cwd apps/app eval:ask -- --provider openai --model gpt-5-mini
   bun run --cwd apps/app eval:ask -- --provider openai --model gpt-4.1
   bun run --cwd apps/app eval:ask -- --provider google --model gemini-2.5-pro
   bun run --cwd apps/app eval:ask -- --provider google --model gemini-2.5-flash
   bun run --cwd apps/app eval:ask -- --provider google --model gemini-3.1-pro-preview
   ```

   See `.factory/validation/028-ask-eval-set.md` for flags and report files. No model
   table exists yet.

2. **Demo (Part C).** Record footage per `apps/video/README.md` into
   `apps/video/public/footage/`, run `bun run --cwd apps/video render:real`, convert to a
   GIF under 8 MB at `.github/demo.gif`, and add it directly under the tagline in
   `README.md`.
3. **Beta 1 release notes (Part D).** Outward-facing, so not run:

   ```bash
   gh release edit v0.1.0-beta.1 --notes-file .factory/validation/030-beta-1-release-notes.md
   ```

## Adaptations

- The provider is mounted in `LauncherPanel`, where the launcher's providers live;
  `components/app-providers.tsx` wraps every window (boards, apps) and only holds
  `MotionConfig`.
- `getExperimental` also returns `hasActivity`, so the renderer does not read and verify
  the whole audit log to decide whether to show Activity.
- "Manage Actions…" follows "Add Action…": both hidden when off and the widget has no
  actions, both shown when it has some.
- The Settings Sources group also stays visible while any MCP server or HTTP endpoint
  exists, so a source a user made can still be edited with the switch off (the plan's
  STOP condition about stranding data).
- `createActionStore` gained `list` in `@conch/core` (one line) for the prior-use check.
- The `setExperimental` handler is in the shared handlers, like `setClipboardLookups`;
  the switch is not a security boundary.
