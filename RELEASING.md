# Releasing Open Password

Repository: https://github.com/voilabs/open-password

The initial repository and release are **private previews**. Do not change repository visibility or publish store releases until the owner has reviewed them.

## Version lines

Desktop, extension and CLI use `0.2.0`. Mobile uses `1.0.0` with independently incremented Android version codes. Keep each app's package metadata and native/extension manifest consistent when changing versions.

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

The packaging script creates `release/v<extension-version>/`, an extension ZIP with `manifest.json` at its root, a standalone CLI bundle, available current desktop installers and `SHA256SUMS.txt`. Outdated desktop installers are skipped. It does not sign installers, push Git tags or publish anything.

Desktop output is in `apps/desktop/src-tauri/target/release/bundle`. Build each operating system on its own runner. Windows can produce `.exe`/`.msi`; Linux `.AppImage`/`.deb`/`.rpm`; macOS `.app`/`.dmg`. Signing/notarization requires separately configured credentials. Never label an unsigned build as signed.

The manual **Desktop artifacts** workflow prepares cross-platform build artifacts without publishing a release. Review runner usage before starting it in a private repository.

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

Known listing addresses are centralized in `apps/web/src/content/downloads.ts`. The Google Play and Chrome Web Store buttons remain pending until their `NEXT_PUBLIC_*_LIVE` flags are set after verifying availability. App Store always displays Coming soon for this launch. Configure `NEXT_PUBLIC_SITE_URL` before deployment and serve `/privacy` publicly; a policy in a private GitHub repository is not accessible to store reviewers.
