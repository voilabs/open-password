# Mobile release guide

## Android

The Expo project is configured in app.json, with build profiles in eas.json. The application ID is app.openpassword.mobile. Google Play already has a draft listing for this ID.

1. Run npm ci, npm run sync-core, npm run typecheck, npm run test:autofill and npm run i18n:check in apps/mobile.
2. Confirm the Expo account with npx eas-cli@latest whoami.
3. Build a signed AAB: npx eas-cli@latest build --platform android --profile production.
4. Download the successful build and attach it to an internal-test draft in Play Console.
5. Verify the signing certificate, version code, supported devices and native autofill on a real device.
6. Complete the store listing, privacy policy, app access, content rating, target audience and Data safety forms from the actual application's behavior.
7. Complete the testing and production-access requirements shown in this developer account before public release.

The EAS production submission profile targets the internal track and draft status. The first Play submission may need a manual AAB upload. Do not commit the Play service-account key or Android signing key.

Use the preview profile for an APK intended for device testing; it is not the Play Store upload format.

## iOS

**App Store: Coming soon.** Do not start a paid membership or submit an iOS release as part of the Android launch.

Future iOS publishing requires an Apple Developer membership, valid signing/provisioning for the app and autofill extension, and an App Store Connect record. The configured identifiers are app.openpassword.mobile, app.openpassword.mobile.autofill and group.app.openpassword.mobile. Review the App Group, Keychain groups, autofill entitlement and encryption/export-compliance questions before a future submission.

## Distribution links

Google Play: https://play.google.com/store/apps/details?id=app.openpassword.mobile

This link identifies the intended listing; keep it labeled pending until the app is actually available. No App Store link is configured. The website keeps iOS on Coming soon.

Store text and the overall release checklist are in [../../docs/store-listings.md](../../docs/store-listings.md) and [../../RELEASING.md](../../RELEASING.md).
