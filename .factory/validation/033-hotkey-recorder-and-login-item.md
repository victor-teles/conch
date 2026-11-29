# Validation: plan 033, hotkey recorder and open at login

Built on `t3/coach-product-critique-research` on top of the uncommitted plans 026–032, 2026-11-29. Not committed.

## What was built

- **Native**: `hotkey.c` gains `conch_hotkey_replace`, which registers the new Carbon hot key under a fresh id and only then unregisters the old one; a refusal leaves the old key and its callback untouched. `hotkey-native.ts` exposes `register`, `replace` and `unregister`. `login-item-native.ts` calls `SMAppService.mainApp` (`status`, `registerAndReturnError:`, `unregisterAndReturnError:`, `openSystemSettingsLoginItems`) through `bun:ffi`.
- **Bun logic** (pure, tested with fakes):
  - `launcher-hotkey.ts` `createLauncherHotkey`: `change` (system replace, else monitor, else keep the old key), `pause` (releases the key, resumes after 30 s), `reregisterMonitor` for the Accessibility grant.
  - `hotkey-rules.ts` `checkLauncherHotkey`: one spelling in ⌃⌥⇧⌘ order; refuses unreadable input, unknown keys, no modifier (F-keys allowed), Shift alone, and Spotlight / input-source shortcuts by name.
  - `hotkey-setting.ts`: check, change, then write `conch.json`; a failed write puts the old key back. Announces `launcherHotkeyChanged`.
  - `login-item.ts`: maps `SMAppServiceStatus` to `enabled | disabled | requires-approval | unavailable`; a refusal throws with macOS's message.
- **RPC**: `setLauncherHotkey`, `pauseLauncherHotkey`, `getLoginItem`, `setLoginItem`, `openLoginItemSettings` (launcher and welcome window; refused in boards and app windows), message `launcherHotkeyChanged` (every window).
- **Renderer**:
  - `components/hotkey-recorder/` (`recordKeys` from `event.code`, `useHotkeyRecorder`, `HotkeyRecorder` with `settings` and `welcome` variants). Recording captures keys before any window shortcut, pauses the hotkey and always resumes it (finish, Esc, blur, unmount).
  - Settings → Launcher: the hotkey row is the recorder; a new "Open Conch at login" row.
  - Welcome: the Hotkey step records ("Press it from any app to open Conch. Click it to choose another."); the Ready step has "Open Conch at login" (default on, applied when setup finishes; a failure doesn't block finishing).
  - `useLauncherAccelerator` and `useLauncherHotkeySetting` follow `launcherHotkeyChanged`, so the in-panel close key and the keycaps update without a restart.

## Adaptations from the plan

- `changeHotkey` is synchronous: every native call it makes is synchronous.
- A change made while the hotkey is paused first takes the old key back, then swaps, so the swap never has a gap.
- Added `openLoginItemSettings` as its own request for the "Open Login Items" button.
- Also refused ⌃⌥Space (the other default input-source shortcut) alongside the plan's three.
- `SMAppServiceStatus.notFound` (a main app that was never registered) reads as `disabled`.

## Evidence

| Check                                       | Result                                                                                                                                                                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`                             | pass                                                                                                                                                                                                                                                           |
| `bun run check-types`                       | pass (15/15)                                                                                                                                                                                                                                                   |
| `bun run --cwd apps/app test`               | pass: 305 files, 2788 tests                                                                                                                                                                                                                                    |
| `bunx playwright test` (all e2e)            | pass: 50 tests                                                                                                                                                                                                                                                 |
| Native harness (`clang` + `hotkey.c`)       | register ⌃⌥K 0; replace with ⌃⌥J 0; replace with the held ⌃⌥J −9878 (refused, old kept); replace back 0                                                                                                                                                        |
| Unit: `launcher-hotkey.test.ts`             | swap system→system, system refuses → monitor (old system key released), both refuse → old kept, monitor → system, same chord is no change, exactly one key across a run of changes, pause/resume, 30 s auto-resume, change during a pause                      |
| Unit: `hotkey-rules.test.ts`                | accepted spellings, ⌘Space / ⌥⌘Space (Spotlight), ⌃Space / ⌃⌥Space (input sources), no modifier, Shift alone, unknown keys, unreadable input                                                                                                                   |
| Unit: `hotkey-setting.test.ts`              | saved and announced in one spelling; Spotlight refused before touching the hotkey; macOS refusal saves nothing; failed write restores the old key; not ready; pause takes a boolean only                                                                       |
| Unit: `login-item.test.ts`                  | every status mapping, on, off, no-op when already matching, refusal reported with status unchanged, waiting approval kept, unavailable                                                                                                                         |
| Browser: `hotkey-recorder.browser.test.tsx` | 9 tests, 3 snapshots (idle, recording, error): click starts, lone modifier ignored, combo accepted, Esc cancels, blur and unmount resume, bun refusal keeps old keys, unknown key, page shortcuts never see recorded keys, reset                               |
| Browser: `login-item-row.browser.test.tsx`  | 5 tests, 2 snapshots: on and read back, refusal puts the box back, requires-approval sentence and button, unavailable, retry                                                                                                                                   |
| Browser: `welcome-view.browser.test.tsx`    | 22 tests: records ⌃⌥K in the Hotkey step and the pause goes true then false; ↵ on the recorder records instead of moving on; login item applied before `finishOnboarding`; unchecked leaves it alone; a failure still finishes; requires-approval; unavailable |
| e2e: `onboarding-flow.spec.ts`              | 3/3: records ⌃⌥K, `__conchIpcLog` shows `pauseLauncherHotkey` true then false and `setLauncherHotkey` `Control+Option+K`, Ready shows ⌃⌥K, `setLoginItem` `{ enabled: true }`, the launcher then closes on ⌃⌥K                                                 |

### Desktop (native, `HOME` set to a temporary directory)

Built with `electrobun build --env=dev`, started `Conch-dev.app/Contents/MacOS/launcher` with `HOME` pointed at a scratch directory (onboarding already recorded), driven with cua-driver. The real `~/.config/conch` was not read or written.

1. Launch: `[launcher] hotkey Option+Shift+Space: system`.
2. Settings → Launcher hotkey → click → ⌃⌥K: the row showed ⌃⌥K and "Reset to ⌥⇧Space"; log `[hotkey] now Control+Option+K: system`; `conch.json` gained `"launcherHotkey": "Control+Option+K"`.
3. With Finder frontmost: ⌥⇧Space no longer showed the launcher; ⌃⌥K showed it.
4. Recorder → ⌘Space: Spotlight took the keys before Conch saw them (macOS intercepts its own shortcut), so the Spotlight message cannot appear natively while Spotlight owns ⌘Space; the refusal is covered by unit and browser tests. The launcher lost focus, the recorder stopped, and ⌃⌥K worked again from Finder afterwards (pause always resumed).
5. Open Conch at login → on: the box stayed checked (bun read back `enabled`). `sfltool dumpbtm` listed `Conch-dev`, `URL: …/build/dev-macos-arm64/Conch-dev.app`, `Disposition: [enabled, allowed, notified]`: the app bundle was registered, not the bun binary.
6. Quit and relaunch with the same `HOME`: `[launcher] hotkey Control+Option+K: system`; ⌃⌥K opened the launcher from Finder; Settings read back ⌃⌥K and the login box checked.
7. Cleanup: login box off (`sfltool` now `Disposition: [disabled, allowed, notified]`; macOS keeps a disabled record), Reset to ⌥⇧Space (log `[hotkey] now Option+Shift+Space: system`, config back to the default).

Not run natively: the monitor fallback path (needs a key Carbon refuses and Accessibility trust; covered by unit tests), the `requires-approval` state (needs the user to switch the item off in System Settings; covered by browser tests), the welcome window's recorder (same component as Settings; covered by browser and e2e), and a reboot (the login item was verified through `SMAppService.status` and BTM instead).

## Fixed along the way

- `e2e/app-boots.spec.ts` looked up the hotkey keycaps with a loose `getByLabel("⌥ ⇧ Space")`, which now also matches the recorder button's name; it matches exactly. A first full e2e run, made while lint and type checks ran alongside it, also failed three timing-sensitive specs (refine, source widget, theme); they passed alone and in the clean full rerun (50/50).

## Known limitations

- A shortcut macOS keeps for itself and intercepts (⌘Space with Spotlight on) never reaches the recorder, so its named refusal shows only when the shortcut reaches Conch (for example when Spotlight's shortcut is turned off).
- Carbon reports conflicts with system shortcuts only; a chord another app (Raycast, Alfred) already uses through an event monitor is accepted (deferred in the plan).
- In a dev build the login item points at the dev app in the build folder.
