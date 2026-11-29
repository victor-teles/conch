# Plan 033: Record a new hotkey and open Conch at login

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- apps/app/src/bun/launcher.ts apps/app/src/bun/launcher-hotkey.ts apps/app/src/bun/hotkey-native.ts apps/app/native apps/app/src/bun/launcher-config.ts apps/app/src/bun/rpc.ts packages/rpc/src/schema.ts apps/app/src/mainview/components/launcher/views/settings apps/app/src/mainview/components/welcome`
> and `git status --short`. Plan 032 is expected to have added
> `components/welcome/`; that is the baseline. Pause if drift invalidates a
> decision below.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (native code on the hotkey path; a broken hotkey makes the app
  unreachable)
- **Depends on**: `.factory/plans/032-welcome-window-onboarding.md`
- **Category**: direction
- **Planned at**: commit `9bc93682` + uncommitted plans 026–030, 2026-11-28

## Why this matters

The owner chose a Raycast-style onboarding that lets the user pick their own
hotkey and have Conch open at login. Today the hotkey can only be changed by
editing `~/.config/conch/conch.json` and restarting, and nothing registers Conch
as a login item, so after a reboot the menu-bar app is simply gone until the
user remembers to open it. A launcher that is not running when you press its
hotkey is broken from the user's point of view. This plan adds a hotkey
recorder (used in the welcome window's Hotkey step and in Settings) that
re-registers the hotkey live, and a launch-at-login toggle (welcome Ready step
and Settings).

## Current state

- `apps/app/src/bun/launcher-hotkey.ts` — `registerLauncherHotkey({
accelerator, onPress, system, monitor })` tries the system hot key first,
  then Electrobun's `GlobalShortcut` monitor; returns `"system" | "monitor" |
"failed"`.
- `apps/app/src/bun/hotkey-native.ts` — `createSystemHotkey()` loads
  `libconch-hotkey.dylib` (built from `apps/app/native/hotkey.c` by
  `apps/app/scripts/copy-bun-assets.ts`) and returns `{ register(combo,
onPress) }`. Registering again replaces the previous Carbon hot key
  (`register_on_main` calls `unregister_on_main` first). On failure it calls
  `conch_hotkey_unregister`, which **also removes the previous hot key**.
- `apps/app/src/bun/hotkey-combo.ts` — `parseHotkeyCombo(accelerator)` maps an
  accelerator such as `Option+Shift+Space` to Carbon `{ keyCode, modifiers }`
  (ANSI key codes, modifier masks), or `null`.
- `apps/app/src/bun/launcher.ts:209-229` — at startup, registers the hotkey,
  logs the result, and when it fell back to the monitor asks for Accessibility
  trust (`requireAccessibility`) and re-registers once granted.
- `apps/app/src/bun/launcher-config.ts` — `readLauncherHotkey()`; there is no
  writer. `packages/rpc/src/schema.ts` has `getLauncherHotkey` only and
  `DEFAULT_LAUNCHER_HOTKEY`.
- The renderer closes the panel on its own hotkey when the monitor fallback is
  active (`matchesAccelerator` in `use-launcher-hotkeys.ts`; boards and app windows forward it from `use-board-hotkeys.ts` and `use-mini-app-hotkeys.ts`); it must learn a
  changed hotkey.
- Settings: `components/launcher/views/settings/hotkey-row.tsx` +
  `use-launcher-hotkey-setting.ts` show the hotkey read-only (`KeyCombo`,
  `formatAccelerator` in `lib/format-accelerator.ts`).
- Electrobun exposes no login-item API (searched the generated SDK types in
  `apps/app/.hutch/types`). Native calls use `bun:ffi` against the Objective-C
  runtime: `apps/app/src/bun/app-hide-native.ts` is the exemplar
  (`dlopen("/usr/lib/libobjc.A.dylib")`, `objc_getClass`, `sel_registerName`,
  `objc_msgSend` through `linkSymbols`, `native-symbols.ts`).
- The app requires macOS 14, so `SMAppService` (macOS 13+) is available.
- Plan 032's welcome window has a Hotkey step (read-only keycaps) and a Ready
  step; its RPC is `common` plus a few welcome methods.

## Commands you will need

| Purpose            | Command                                                  | Expected on success |
| ------------------ | -------------------------------------------------------- | ------------------- |
| Typecheck          | `bun run check-types`                                    | exit 0              |
| Lint + format      | `bun run check`                                          | exit 0              |
| Unit               | `bun run --cwd apps/app test:unit <path>`                | all pass            |
| Browser            | `bun run --cwd apps/app test:browser <path>`             | all pass            |
| All app tests once | `bun run --cwd apps/app test`                            | all pass            |
| e2e                | `bun run --cwd apps/app e2e`                             | all pass            |
| Desktop            | `bun run --cwd apps/app desktop:dev`                     | app launches        |
| Signed build       | `bun run --cwd apps/app desktop:build` (signing env set) | `.app` built        |

## Implementation rules relevant to this plan

- **The app must never end up with no hotkey.** A change registers the new
  hotkey first; only on success is the old one gone and the config written. On
  failure the old hotkey is registered again and the user sees why.
- Native code is isolated behind small ports (`SystemHotkey`, `LoginItem`) so
  logic is unit-tested with fakes. FFI signatures get one-line comments.
- Validate the accelerator in bun with `parseHotkeyCombo` and a zod schema;
  reject combos with no modifier (except F-keys), combos with only Shift, and
  `Command+Space` / `Control+Space` / `Command+Option+Space` (Spotlight and
  input-source defaults) with a message that names the conflict.
- TypeScript strict; no `any`; React 19 rules; one component per file; tests
  colocated.
- Copy: "Press the keys you want", "That shortcut belongs to Spotlight. Choose
  another.", "Open Conch at login".

## Design

### Hotkey change

- `hotkey.c`: separate "try register" from "unregister": a new
  `conch_hotkey_replace(key_code, modifiers, callback)` registers the new hot
  key with a second `EventHotKeyID`, and only on success unregisters the old
  one and swaps; on failure it leaves the old one untouched and returns the
  status. Keep `conch_hotkey_register` for startup.
- `launcher.ts`: `LauncherController.changeHotkey(accelerator): Promise<
{ ok: true; registration: "system" | "monitor" } | { ok: false; message } >`.
  Order: system replace → else monitor register for the new accelerator → else
  restore and fail. When the result is `"monitor"`, run the existing
  Accessibility flow.
- While recording, the current hotkey must not fire (the user may press it).
  `pauseHotkey(paused: boolean)`: unregister while paused, re-register on
  resume; resume is automatic after 30 s and when the recording window loses
  focus.
- `launcher-config.ts`: `writeLauncherHotkey(accelerator)`.
- Requests (launcher and welcome window): `setLauncherHotkey({ accelerator })`,
  `pauseLauncherHotkey({ paused })`. A `launcherHotkeyChanged` message tells the
  launcher renderer the new accelerator (for `matchesAccelerator`).

### Hotkey recorder (renderer)

`components/hotkey-recorder/` — `HotkeyRecorder({ value, onChange })`:

- Shows the current keycaps; clicking (or ↵/Space when focused) starts
  recording: "Press the keys you want", Esc cancels.
- `keydown` builds an accelerator from `event.code` (layout-independent; map to
  the names `parseHotkeyCombo` knows) and the modifier keys; a lone modifier
  does nothing; the first complete combo ends recording and calls `onChange`.
- While recording it calls `pauseLauncherHotkey(true)`; it always resumes on
  finish, cancel, blur and unmount.
- Shows the error message from `setLauncherHotkey` under the keycaps and keeps
  the old value.
- A "Reset to ⌥⇧Space" text button when the value differs from the default.

Used in plan 032's Hotkey step (body copy becomes "Press it from any app to
open Conch. Click it to choose another.") and in Settings (`HotkeyRow` becomes
the recorder; the row's description stays).

### Launch at login

- `apps/app/src/bun/login-item-native.ts`: `createLoginItem(): LoginItem |
null` with `status(): "enabled" | "disabled" | "requires-approval" |
"unavailable"` and `setEnabled(on: boolean): Promise<status>`, using
  `ServiceManagement.framework` → `+[SMAppService mainAppService]`,
  `-status`, `-registerAndReturnError:`, `-unregisterAndReturnError:`.
  `dlopen` the framework so the class is loaded. `null` off macOS or when the
  class is missing.
- `"requires-approval"`: the user must allow it in System Settings → General →
  Login Items; show that sentence and a button that opens it
  (`+[SMAppService openSystemSettingsLoginItems]`).
- Requests: `getLoginItem`, `setLoginItem({ enabled })` (launcher and welcome
  window).
- UI: a toggle row "Open Conch at login" in the welcome Ready step (default on,
  applied when the user leaves the step with Open Conch or a question) and in
  Settings → Launcher.
- Dev builds: `SMAppService` registers whatever bundle is running; in
  `desktop:dev` that is the dev app. Show the toggle but label the status
  honestly if it is `unavailable`.

## Scope

**In scope**

- `apps/app/native/hotkey.c`, `apps/app/scripts/copy-bun-assets.ts` (only if
  the build line changes), `apps/app/src/bun/hotkey-native.ts`,
  `launcher-hotkey.ts` (+ test), `launcher.ts`, `launcher-config.ts` (+ test),
  new `login-item-native.ts` + `login-item.ts` (port + logic, + test),
  `rpc.ts`, `packages/rpc/src/schema.ts`
- `apps/app/src/mainview/components/hotkey-recorder/**` (+ tests),
  `components/launcher/views/settings/hotkey-row.tsx` and a new login row
  (+ tests), `components/welcome/steps/hotkey-step.tsx` and `ready-step.tsx`
  (+ tests), `components/launcher/use-launcher-hotkeys.ts`, `components/board/use-board-hotkeys.ts`, `components/mini-app/window/use-mini-app-hotkeys.ts`,
  `lib/ipc.ts`, `lib/browser-ipc-stub.ts`
- `apps/app/e2e/onboarding-flow.spec.ts` (extend)
- `README.md` (Keyboard Shortcuts note: change the hotkey in Settings),
  `CHANGELOG.md`
- `.factory/validation/033-hotkey-recorder-and-login-item.md` (create)

**Out of scope**

- Per-command hotkeys.
- Non-ANSI keyboard layouts beyond what `event.code` already gives.
- A launch agent plist or helper app; `SMAppService.mainApp` only.

## Git workflow

- Feature branch (`feat/033-hotkey-and-login`, or the operator's current
  branch). Never commit to `main`.
- Commit only if authorized: `Record a hotkey and open at login (plan 033)`.
- Do not push or open a PR unless instructed.

## Steps

1. `hotkey.c` replace function, rebuilt dylib, `SystemHotkey.replace` in the
   port, `changeHotkey` with restore-on-failure; unit tests with a fake system
   and monitor (success, system refuses → monitor, both refuse → old restored).
2. Validation rules and conflict messages (pure, tested).
3. Requests, config writer, `launcherHotkeyChanged`, pause with auto-resume.
4. `HotkeyRecorder` + Settings row + welcome Hotkey step.
5. Login item port, native binding, requests, Settings row, welcome Ready
   toggle.
6. Prove it on the desktop (`desktop:dev`, with the `cua-driver` skill):
   change the hotkey to `Control+Option+K`, press it from another app, confirm
   the panel opens and the old hotkey no longer does; try `Command+Space` and
   see the Spotlight message with the old hotkey still working; restart and
   confirm the new hotkey persists; turn launch at login on and read
   `status` back. Restore the default hotkey afterwards. Record the results;
   anything that needs a signed build or a reboot is NOT RUN with the reason.

## Test plan

- `launcher-hotkey.test.ts`: the three change outcomes; pause/resume; resume
  after 30 s (fake timers); never zero registered hotkeys across any sequence.
- Validation: accepted combos, each refused category, unknown key.
- `launcher-config.test.ts`: writer round trip, zod rejection.
- `login-item.test.ts` with a fake binding: each status maps to UI state;
  `setEnabled` failure reports and leaves the toggle as it was.
- `HotkeyRecorder` browser test: start, lone modifier ignored, combo accepted,
  Esc cancels, blur resumes the hotkey (assert the IPC calls), error keeps the
  old value; snapshot idle, recording and error states.
- e2e: in the welcome flow, record `Control+Option+K` and see it in the Ready
  step's keycaps; `__conchIpcLog` shows `pauseLauncherHotkey` true then false.

## Done criteria

- [ ] `bun run check`, `bun run check-types`, `bun run --cwd apps/app test`,
      `bun run --cwd apps/app e2e` pass
- [ ] A refused hotkey leaves the previous hotkey working (unit test + desktop
      check, or NOT RUN with the reason)
- [ ] Recording pauses the current hotkey and always resumes it (tests)
- [ ] `Command+Space` is refused with the Spotlight message (test)
- [ ] Launch at login reads back `enabled` after turning it on (desktop check or
      NOT RUN with the reason); `requires-approval` shows the System Settings
      sentence and button (test)
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- Carbon refuses to register a second hot key while the first is held, so a
  replace without a gap is impossible. Report it; do not ship a change path that
  can leave no hotkey.
- `SMAppService` cannot be called through `bun:ffi` from the bundled bun, or
  registers the bun binary instead of `Conch.app`. Report it and ship the
  hotkey half alone.
- The monitor fallback cannot unregister an old accelerator through
  `GlobalShortcut`.

## Maintenance notes

- `hotkey.c` now holds up to two hot key ids during a swap; anyone adding
  per-command hotkeys must give each its own id.
- A reviewer should trace `changeHotkey` for every failure path and confirm a
  hotkey is registered at the end of each.
- Deferred: warning when another app (Raycast, Alfred) already uses the chosen
  combo; Carbon reports only system conflicts.
