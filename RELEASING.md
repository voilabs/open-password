# Releasing Open Password

Repository: https://github.com/voilabs/open-password

The initial repository and release are **private previews**. Do not change repository visibility or publish store releases until the owner has reviewed them.

## Version lines

Desktop, extension and CLI use `0.4.2`. Mobile uses `1.2.2` with independently incremented Android version codes. Keep each app's package metadata and native/extension manifest consistent when changing versions.

## Mobile previews in CI

Push to `main` or run **CI** on `main` in GitHub Actions. Download `mobile-apk` and `mobile-ipa` under **Artifacts** for 14 days. Each platform builds independently. Pull requests skip these jobs. CI never submits these previews to a store.

- The default APK uses a fresh test key for each run. Use a test device and a disposable vault. Android cannot update an existing install signed with another key.
- The default IPA contains the device build and its AutoFill extension. It is unsigned and needs signing and provisioning before installation.
- For signed previews, set the repository variable `CI_SIGN_ANDROID` or `CI_SIGN_IOS` to `true` and configure the `EXPO_TOKEN` secret. Each enabled platform uses the existing EAS `preview` profile on its GitHub runner. Set up the credentials in EAS first. For iOS ad hoc testing, register the devices and provision both app targets. If signing fails, the job fails instead of publishing an unsigned fallback.

## Local checks and artifacts

```sh
npm ci
npm test
npm run typecheck
npm run build
npm run build:cli
npm --prefix apps/desktop ci
npm run build:desktop
npm run package:release
```

The packaging script creates `release/v<extension-version>/`, an extension ZIP with `manifest.json` at its root, available current desktop installers and `SHA256SUMS.txt`. Outdated desktop installers are skipped. It does not sign installers, push Git tags or publish anything.

Desktop output is in `apps/desktop/src-tauri/target/release/bundle`. Build each operating system on its own runner. Windows can produce `.exe`/`.msi`; Linux `.AppImage`/`.deb`/`.rpm`; macOS `.app`/`.dmg`. Signing/notarization requires separately configured credentials. Never label an unsigned build as signed.

The manual **Desktop artifacts** workflow prepares cross-platform build artifacts without publishing a release. Review runner usage before starting it in a private repository.

## GitHub releases

Write the user-facing changes in `docs/releases/vX.Y.Z.md` before tagging a release. The release workflow puts that note above the installer table. The website's `/updates` page is maintained in `apps/web/src/content/releases.ts`; add the new version there too, newest first. The site takes its version from the newest entry and from the latest GitHub release, and the release workflow stops if the entry is missing.

The **Release** workflow (`.github/workflows/release.yml`) runs when a `v*` tag is pushed, or by hand for an existing tag:

1. Set the same version in `package.json`, `apps/extension/package.json`, `apps/extension/src/manifest.json`, `apps/desktop/package.json`, `apps/desktop/src-tauri/tauri.conf.json`, `apps/cli/package.json` and `VERSION` in `apps/desktop/src/commands.ts`. The workflow stops if the tag and these differ.
2. Commit, then `git tag v0.4.2 && git push origin v0.4.2`.
3. The workflow runs the tests, keeps the release as a draft and attaches only the desktop installers: the Windows (`.exe`, `.msi`), Linux (`.AppImage`, `.deb`, `.rpm`) and macOS (Apple silicon and Intel `.dmg`) installers.
4. Before publishing, the workflow writes `SHA256SUMS` (first line `open-password-release vX.Y.Z`, then one `sha256  file` line per installer) and signs it with the Ed25519 key in the `UPDATE_SIGNING_KEY` secret (PEM). The desktop app (`apps/desktop/src-tauri/src/update.rs`) holds the public half and installs an update only when the signature, the tag and the installer's checksum match. Without the secret the release stays a draft. Keep an offline backup of the key: if it is lost, installed apps cannot accept later updates.
5. When every installer is attached and signed, the release is published as the latest. If a build fails it stays a draft. Re-running a tag that already has a release empties it first. Tags with a hyphen (`v0.3.0-beta.1`) are marked as pre-releases.
6. The CLI is published to npm as `@voilabs/open-password` when the repository has an `NPM_TOKEN` secret (an npm automation token with publish rights to the `@voilabs` scope). Pre-release tags go to the `next` dist-tag. Without the secret the step is skipped.

The same `v*` tag also starts **Chrome Web Store** (`.github/workflows/chrome-web-store.yml`), and `mobile-v*` tags start **Mobile release** (Google Play and App Store Connect through EAS). Their secrets and one-time store setup are in [docs/releasing.md](docs/releasing.md).

Windows installers include the WebView2 bootstrapper (`webviewInstallMode: embedBootstrapper`): on a machine without WebView2 or Edge the installer installs the runtime first, which needs an internet connection. For offline machines switch to `offlineInstaller`, which adds about 180 MB to each installer. macOS uses the system WebKit; Linux packages depend on `webkit2gtk`, and the AppImage bundles it.

## npm (CLI)

To publish by hand from the repository root:

```sh
npm run build:cli
npm pack ./apps/cli --dry-run
npm login
npm publish ./apps/cli --access public
```

The package has two commands: `open-password` opens the full-screen interface and `opw` runs single commands (`opw` alone prints help).

## GitHub preview

1. Review the staged file list. Exclude vaults, credentials, signing keys, generated native trees and build caches.
2. Commit the source, English documentation and workflows to `main`.
3. Push to the private repository and check CI.
4. Create a draft/prerelease and upload the verified artifacts and checksums.
5. Leave the repository private until the owner's review is complete.

Previous nested mobile/web Git histories are retained locally under `.release-private/` during this initial monorepo setup. That folder is never committed or uploaded.

## Android

Follow [apps/mobile/RELEASE.md](apps/mobile/RELEASE.md). Use the production profile for an AAB, or preview for an APK. Upload the production AAB to an **internal test draft** in the existing Google Play application `app.openpassword.mobile`. Do not roll out to production automatically. Google Play currently shows required closed-testing and production-access tasks for this account.

## Browser stores

Upload the Chromium ZIP to the existing Chrome Web Store draft `mgmohjcfpddioogaenbjpcicamopomgi`. Preserve its ID. Review screenshots, permission justifications, privacy declarations and the public privacy URL before submission. Review a separate Firefox manifest/build before making any Firefox compatibility claim.

The initial store copy is in [docs/store-listings.md](docs/store-listings.md).

## App Store

**Coming soon.** iOS submission is deferred. Do not buy a membership or invent an App Store numeric ID.

## Website links

Known listing addresses are centralized in `apps/web/src/content/downloads.ts`. The desktop button opens the latest GitHub release, the extension button the Chrome Web Store and the CLI button npm. Google Play and the App Store show Coming soon until their `live` flag in that file is set to `true`. The site's address is https://www.open-password.com (`NEXT_PUBLIC_SITE_URL` overrides it for previews); serve `/privacy` publicly there; a policy in a private GitHub repository is not accessible to store reviewers.
