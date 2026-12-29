# Releasing Conch

A release starts when you push a tag. The [Release workflow](.github/workflows/release.yml) builds the macOS app for Apple Silicon and Intel, publishes the installers and updates the feed that installed copies read. A beta also gets a Windows x64 installer.

## Channels

| Tag             | Channel | Who gets it                                                   |
| --------------- | ------- | ------------------------------------------------------------- |
| `v0.2.0`        | stable  | Everyone on a stable build, and Homebrew                      |
| `v0.2.0-beta.1` | beta    | People who installed a beta (the app is named "Conch-canary") |

A copy of Conch only updates within its own channel. To move a tester from beta to stable, they install the stable build.

## One-time setup

### Apple signing (required for stable)

A stable release refuses to build without these repository secrets. A beta builds without them, but macOS blocks it until the tester removes the quarantine flag, so add them before the first beta you send to anyone.

| Secret                       | What it is                                                                 |
| ---------------------------- | -------------------------------------------------------------------------- |
| `APPLE_CERTIFICATE`          | Your "Developer ID Application" certificate, exported as `.p12`, in base64 |
| `APPLE_CERTIFICATE_PASSWORD` | The password you set when exporting the `.p12`                             |
| `APPLE_SIGNING_IDENTITY`     | For example `Developer ID Application: Your Name (TEAMID)`                 |
| `APPLE_API_KEY_P8`           | An App Store Connect API key (`AuthKey_<id>.p8`), in base64                |
| `APPLE_API_KEY_ID`           | The 10-character id of that key                                            |
| `APPLE_API_ISSUER_ID`        | The issuer id shown above the list of keys                                 |

The first three sign the app; the API key lets Apple notarize it. Create the key in App Store Connect, under Users and Access → Integrations → Team Keys, with the Developer role. Apple lets you download it only once.

To set a file as a secret without printing it:

```bash
base64 -i DeveloperID.p12 | gh secret set APPLE_CERTIFICATE
base64 -i AuthKey_<id>.p8 | gh secret set APPLE_API_KEY_P8
```

The current certificate expires on 2028-01-27. Before then, create a new one at developer.apple.com and replace the first two secrets. Copies already released keep working, because each signature carries a timestamp.

### Windows

Windows builds are not signed yet, so only a beta includes one and Windows warns about an unknown publisher. The release runs the [Windows build](.github/workflows/windows.yml) with the tag's version. It publishes `Conch_<version>_windows_x64.zip` only after the tests pass and the built app has been started and used on the runner. A Windows failure does not stop the macOS installers.

To try a build before a release, download the `Conch_<version>_windows_x64_unsigned` artifact from the "Windows build" run of a pull request.

### Homebrew

`HOMEBREW_TAP_TOKEN` lets the workflow tell `victor-teles/homebrew-tap` about a stable release. The tap writes `Casks/conch.rb` itself.

## Cut a release

1. Make sure `main` is green.
2. Add the changes to [CHANGELOG.md](CHANGELOG.md) under `## <version>` (for example `## 0.2.0`). A beta may leave them under `## Unreleased`. The release notes are that section, taken by `apps/app/scripts/release-notes.ts`; the workflow fails when there is none.
3. Tag and push:

   ```bash
   git tag v0.2.0-beta.1    # or v0.2.0 for stable
   git push origin v0.2.0-beta.1
   ```

4. Watch the workflow. When it ends, the release page has `Conch_<version>_arm64.dmg` and `Conch_<version>_x64.dmg`.
5. Read the release notes on the release page. To fix them, change CHANGELOG.md and run `gh release edit <tag> --notes-file <file>` with the script's output.

For a stable tag the workflow also commits the version into `apps/app/electrobun.config.ts` on `main` and updates the Homebrew cask.

## The update feed

Installed copies do not read the versioned releases. They read one rolling release tagged `updates`, which holds, for each channel and architecture, a manifest (`stable-macos-arm64-update-v2.json`), the app bundle it points to, and patches from the previous version. Each release replaces those files.

- Never delete the `updates` release: every installed copy would stop updating.
- The address is fixed in `apps/app/electrobun.config.ts` (`UPDATE_FEED_URL`) and is built into each copy. If it ever has to move, ship one last release at the old address first.

## Check a release

On a Mac that has the previous version installed:

1. Open Settings → About and press **Check Now**. It should offer the new version, then **Install and Restart**.
2. After the restart, About shows the new version.
3. Press the hotkey from another app. The launcher opens without asking for Accessibility.

On a clean Mac, download the `.dmg`, drag Conch to Applications and open it. macOS should open it without a warning; a warning means signing or notarization failed.

## Build locally

```bash
bun run --cwd apps/app desktop:build
```

This writes an unsigned stable build to `apps/app/artifacts`. It does not download the previous release or make patches; only CI does.

To sign and notarize it as well, have the certificate in your login keychain and set these first:

```bash
export ELECTROBUN_DEVELOPER_ID="Developer ID Application: Your Name (TEAMID)"
export ELECTROBUN_APPLEAPIKEY="<key id>"
export ELECTROBUN_APPLEAPIISSUER="<issuer id>"
export ELECTROBUN_APPLEAPIKEYPATH="$HOME/.appstoreconnect/private_keys/AuthKey_<key id>.p8"
```
