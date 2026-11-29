# Plan 031: Keep the encryption key in the macOS Keychain

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- packages/core/src/crypto.ts packages/core/src/paths.ts packages/core/package.json apps/app/src/bun SECURITY.md README.md`
> and `git status --short` with the recorded current state. Reconcile routine
> drift; pause if the storage format of any `.enc` file changed.

## Status

- **Priority**: P2 (before the public launch, after signing exists)
- **Effort**: M
- **Risk**: HIGH (a mistake locks users out of their saved connections)
- **Depends on**: Apple Developer ID signing secrets in the repository (owner
  action, listed in `RELEASING.md`). No plan dependency.
- **Category**: security
- **Planned at**: commit `9bc93682`, 2026-11-28 (clean tree)

## Why this matters

Conch encrypts connections, the AI key and saved work with AES-GCM, and stores
the 32-byte key in `~/.config/conch/.key`, in the same directory as the data it
protects. The file is mode 0600, so the real protection is the file permission:
any process running as the user can read both files and decrypt everything.
`README.md` says "encrypted on disk", which is true and will still be read as
overclaiming by the first security-minded reader on launch day. Holding the key
in the login Keychain, readable without a prompt only by the signed Conch
binary, makes the encryption mean what it says.

## Current state

- `packages/core/src/crypto.ts` — the only module that touches the key:
  - `readKeyFile()` / `writeKeyFile(raw)` — base64 text at `keyPath()`, file
    mode `0o600`, directory `0o700`, written through a `.tmp` rename.
  - `migrateFromKeytar()` — reads the legacy key from the keyring service
    `oh-my-query`, account `history-encryption-key`, through `keytar`, behind
    an injectable `setLegacyKeyLoader()`.
  - `loadOrCreateKey()` — in order: key file, legacy keytar (then writes the
    file), `KEY_MISSING` error when encrypted connections exist without a key,
    else a fresh random key written to the file.
  - `getKey()` caches the imported `CryptoKey`; `encryptLine` / `decryptLine`
    use it.
- `packages/core/src/paths.ts:18` — `keyPath()` is `~/.config/conch/.key`.
- `packages/core/package.json` — still depends on `keytar` (a native Node
  module) for the legacy read only.
- `packages/core/src/crypto.test.ts` — existing tests; they inject the legacy
  loader and use a temp app dir.
- Native calls from bun use `bun:ffi` directly, with no compiled addon:
  `apps/app/src/bun/app-hide-native.ts` (Objective-C runtime),
  `apps/app/src/bun/native-symbols.ts` (`cString`, `symbolAddress`), and
  `apps/app/src/bun/hotkey-native.ts` (a small C dylib built by
  `apps/app/scripts/copy-bun-assets.ts` from `apps/app/native/hotkey.c`).
- **Constraint**: keep `@conch/core` out of the imports of
  `apps/app/src/bun/index.ts`; evaluating its WASM top-level await before
  `electrobun/main` deadlocks the worker.
- Signing: `apps/app/electrobun.config.ts:62` signs only when
  `ELECTROBUN_DEVELOPER_ID` is set; the bundle identifier is `dev.conch.app`.
  `desktop:dev` runs unsigned. As of 2026-11-24 the repository has no Apple
  signing secrets, and the published beta is unsigned.
- `SECURITY.md:25` — "The key file is readable by your user only."

## Commands you will need

| Purpose           | Command                                                                 | Expected on success           |
| ----------------- | ----------------------------------------------------------------------- | ----------------------------- |
| Typecheck         | `bun run check-types`                                                   | exit 0                        |
| Lint + format     | `bun run check`                                                         | exit 0                        |
| Core tests        | `bun run --cwd packages/core test`                                      | all pass                      |
| App tests         | `bun run --cwd apps/app test`                                           | all pass                      |
| Signed build      | `bun run --cwd apps/app desktop:build` with the signing environment set | a signed `.app`               |
| Inspect signature | `codesign -dv --verbose=4 <path to .app>`                               | Developer ID authority listed |

## Implementation rules relevant to this plan

- **Never lose a key.** Every migration step writes the new location, reads it
  back, compares the bytes, and only then removes the old one.
- **Never prompt in a loop.** A Keychain read that would show a dialog on every
  launch is worse than the file. If prompt-free access cannot be proven for
  signed builds across an update, stop (see STOP conditions).
- Do not use the `/usr/bin/security` command to store the key: an item it
  creates trusts the `security` tool, so any process can read it back through
  that tool without a prompt, which is no better than the file.
- Keep the key store behind a port, so `crypto.ts` stays testable without the
  Keychain and so the file store remains for dev and tests.
- TypeScript strict; no `any`; no comments unless the _why_ is non-obvious
  (FFI signatures usually deserve one line).
- Never log key bytes, base64 or otherwise.

## Design

```ts
// packages/core/src/key-store.ts
export interface KeyStore {
  read(): Promise<Uint8Array | null>;
  write(raw: Uint8Array): Promise<void>;
  remove(): Promise<void>;
}
export const fileKeyStore: KeyStore; // today's behaviour
export function setKeyStore(store: KeyStore): void;
```

- `crypto.ts` asks the configured store; the default is `fileKeyStore`, so
  tests and `desktop:dev` behave as today.
- `apps/app/src/bun/keychain-native.ts` implements `KeyStore` on
  Security.framework through `bun:ffi` (`SecItemAdd`, `SecItemCopyMatching`,
  `SecItemDelete` with CoreFoundation dictionaries), as a generic password:
  service `dev.conch.app`, account `encryption-key`,
  `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, not synchronizable. If
  building CF dictionaries through FFI proves fragile, a second small C helper
  next to `native/hotkey.c` (`keychain.c` → `libconch-keychain.dylib`, built by
  the same script) is the fallback; the dylib is loaded into the signed bun
  process, so the Keychain still sees Conch as the caller.
- The app installs the Keychain store at startup **only when the running build
  is a signed release** (stable or canary channel and a valid signature;
  decide the check in Step 1). Unsigned and dev builds keep the file store.
- Migration on a signed build, inside `loadOrCreateKey()`:
  1. Keychain has a key → use it.
  2. Else the key file has one → write it to the Keychain, read it back,
     compare, then delete the file.
  3. Else the legacy keytar path, then as step 2.
  4. Else the existing `KEY_MISSING` check, then a fresh key in the Keychain.
- Downgrade safety: a user who goes back to an older or unsigned build finds no
  key file. That build must fail with the existing `KEY_MISSING` error and not
  create a fresh key over their data, which `hasExistingEncryptedConnections()`
  already guarantees for connections. Confirm it covers the case where only
  other `.enc` files exist; widen the check if not.
- Remove the `keytar` dependency if the legacy read can go through the same
  Security.framework binding (service `oh-my-query`, account
  `history-encryption-key`); otherwise leave it and say so.

## Scope

**In scope**:

- `packages/core/src/key-store.ts` (create, + test), `packages/core/src/crypto.ts`
  (+ test), `packages/core/src/index.ts`, `packages/core/package.json`
- `apps/app/src/bun/keychain-native.ts` (create, + test with a fake binding),
  optionally `apps/app/native/keychain.c` and `apps/app/scripts/copy-bun-assets.ts`
- The bun startup path that installs the store (not through `index.ts` importing
  `@conch/core` at top level)
- `SECURITY.md`, `README.md` ("What leaves your Mac"), `CHANGELOG.md`
- `.factory/validation/031-encryption-key-in-keychain.md` (create)

**Out of scope**:

- Changing the cipher, the nonce handling or any `.enc` file format.
- Touch ID or per-read user presence.
- Moving connection passwords into individual Keychain items.
- Windows and Linux key stores.

## Git workflow

- Feature branch (`feat/031-keychain-key`, or the operator's current branch).
- Commit only if authorized: `Keep the encryption key in the Keychain (plan 031)`.
- Do not push, tag or release unless instructed.

## Steps

### Step 1: Spike — prove prompt-free access survives an update

This step decides whether the plan proceeds. With a signed build:

1. Write a throwaway item from the signed app's bun process and read it back:
   no dialog.
2. Build a second signed version with a higher version number, replace the
   app, read the item: no dialog. (The Keychain ties access to the code
   signature's designated requirement, which a Developer ID build keeps across
   versions.)
3. Read the item from a different process (`security find-generic-password -s
dev.conch.app -w`): macOS must ask for permission.
4. Note which binary the Keychain names as the caller (the Electrobun launcher
   or the bundled bun), and confirm both carry the same Team ID.
5. Decide how the app detects "signed release build" at runtime.

Record all five in the validation note. If 1 or 2 shows a dialog, stop.

### Step 2: `KeyStore` port and file store

Refactor `crypto.ts` onto the port with no behaviour change. Existing tests
pass unchanged.

### Step 3: Keychain store and migration

Implement the binding and the migration order. Unit-test the migration with an
in-memory fake `KeyStore` standing in for the Keychain.

### Step 4: Wire it at startup, signed builds only

### Step 5: Verify on a real profile

On a Mac with existing Conch data: install the signed build, confirm
connections still open, `~/.config/conch/.key` is gone, and
`security find-generic-password -s dev.conch.app` finds the item. Install the
next build over it and confirm no dialog. Record in the validation note.

### Step 6: Documentation

`SECURITY.md` Storage paragraph: the key lives in the login Keychain on signed
builds and in a user-only file on development builds; what that does and does
not protect against (it protects the files at rest and from other processes
reading the key silently; it does not protect against malware that can drive
Conch itself).

## Test plan

- `key-store.test.ts`: the file store round trip, modes `0600`/`0700`, remove.
- `crypto.test.ts`, new cases with fake stores: Keychain hit; file → Keychain
  migration removes the file only after a matching read-back; a read-back
  mismatch keeps the file and throws; legacy keytar → Keychain; no key with
  encrypted data present → `KEY_MISSING`, nothing created; fresh install →
  key created in the configured store.
- `keychain-native.test.ts` with a fake FFI binding: status codes map to
  `null` (not found), a typed error (denied), and bytes (found).
- Manual, recorded: Steps 1 and 5.

## Done criteria

- [ ] `bun run check`, `bun run check-types`, `bun run --cwd packages/core test`
      and `bun run --cwd apps/app test` pass
- [ ] The validation note records Step 1's five findings and Step 5's result
- [ ] On a signed build with prior data: no `.key` file, data readable, no
      Keychain dialog at launch or after an update
- [ ] On `desktop:dev`: behaviour identical to before (file store)
- [ ] `grep -rn "find-generic-password\|add-generic-password" apps packages --include=*.ts`
      returns nothing
- [ ] `SECURITY.md` describes the new storage accurately
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- The repository has no signing secrets and no signed build can be produced:
  do Step 2 only (the port, no behaviour change), mark the plan BLOCKED on
  signing, and stop.
- Step 1 shows a Keychain dialog for the signed app on first read or after an
  update.
- The migration cannot be made atomic enough that a crash between "write to
  Keychain" and "delete file" leaves both readable (both present is fine; both
  absent is not).
- `bun:ffi` and the C-helper fallback both fail to call Security.framework
  from the bundled bun.

## Maintenance notes

- A change of Team ID or bundle identifier orphans the Keychain item. Before
  any such change, ship a release that writes the key back to the file.
- A reviewer should trace every path in `loadOrCreateKey()` and ask "what does
  the user have on disk if the process dies here?".
- Deferred: a "Reset encryption" command for a user who lost the key; per-item
  Keychain storage for passwords.
