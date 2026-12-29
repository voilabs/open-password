# Open Password for Android and iOS

An Expo / React Native companion for the shared Open Password vault format. Android publishing is being prepared. **App Store: Coming soon.**

## Development

Use Node.js 22+ and install this app separately from the repository's root workspace:

```sh
cd apps/mobile
npm ci
npm run typecheck
npm start
```

The app uses Expo SDK 58, Expo Router and native cryptography. A development build is recommended; native autofill requires one. Expo Go uses a slower JavaScript cryptography fallback and does not include the custom autofill modules.

```sh
npx expo run:android
# On macOS with Xcode:
npx expo run:ios
```

Configure native behavior in app.json and config plugins. Generated android/ and ios/ directories are not committed.

## Vaults and security

Passwords, notes, TOTP secrets and passkey records use the same encrypted format as the browser and desktop clients. Shared logic lives in ../../src/core; npm run sync-core refreshes the shared-core fallback used by cloud builds.

Encrypted files are cached in AsyncStorage. Storage credentials and biometric unlocking material use the platform's protected storage. Supported storage providers are local, GitHub, GitLab and WebDAV. The desktop companion's current server binds to loopback: a phone cannot reach it through its own localhost. Use a shared remote storage provider for phone/computer sync.

Camera access is used for user-triggered scanning of 2FA QR codes and, during setup, link codes. Biometric and autofill availability depend on the device and native build. Read [the privacy policy](https://www.open-password.com/privacy).

## Checks

```sh
npm run typecheck
npm run test:autofill
npm run i18n:check
```

Translations live under src/i18n/locales. Run npm run i18n:import to refresh mapped extension translations.

## Builds

Android package: app.openpassword.mobile. iOS bundle identifier: app.openpassword.mobile.

```sh
npm run sync-core
npx eas-cli@latest build --platform android --profile production
```

The production profile produces an AAB for Google Play. The preview profile produces an APK for direct testing. Do not publish a debug-signed build. Keep keystores and credentials outside Git.

See [RELEASE.md](RELEASE.md) for publishing. iOS signing and App Store submission are deferred until an Apple Developer membership is available.
