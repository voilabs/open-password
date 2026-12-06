# Passkey import: which managers let passkeys out, and how Open Password reads them

Researched 2026-12-06. Open Password signs with ES256 only, so a passkey is imported when its key is
an ECDSA P-256 key; other algorithms (Ed25519, RSA) are skipped. Every imported key is stored as
PKCS#8 DER, base64url, like the passkeys Open Password creates itself.

## Sources

| Source | Passkeys with private keys? | Form | Open Password |
|---|---|---|---|
| Bitwarden | Yes | Unencrypted JSON, `login.fido2Credentials[]`: `keyValue` = base64 PKCS#8, `credentialId` = GUID or `b64.`-prefixed. CSV has none. ([export](https://bitwarden.com/help/export-your-data/), [passkeys](https://bitwarden.com/help/storing-passkeys/)) | Supported since 0.2.3 (`fromBitwardenPasskeys`). |
| Proton Pass | Yes, in the unencrypted JSON (zipped as `Proton Pass/data.json`). CSV has none. | `content.passkeys[]` with `keyId`, `content`, `domain`, `rpId`, `rpName`, `userName`, `userDisplayName`, `userId`, `createTime`, `credentialId`, `userHandle`. `content` = base64 of MessagePack `{ v: 1, c: MessagePack(ProtonPassKey) }`; `ProtonPassKey` has `key.par` (COSE params: -1 curve, -2 x, -3 y, -4 d), `cid`, `rid`, `uhd`, `un`, `udn`. ([passkey_handling.rs](https://github.com/protonpass/proton-pass-common/blob/main/proton-pass-common/src/passkey/passkey_handling.rs), [protonpasskey.rs](https://github.com/protonpass/proton-pass-common/blob/main/proton-pass-common/src/passkey/protonpasskey.rs), [item-v1.ts](https://github.com/ProtonMail/WebClients/blob/main/packages/pass/types/protobuf/item-v1.ts)) | New: `protonPasskey`. The private scalar `d` and the public point become PKCS#8. **Built from Proton's source and tested with synthetic data only: check against a real export before release.** |
| KeePassXC | Yes | Entry attributes `KPEX_PASSKEY_CREDENTIAL_ID` (base64url), `KPEX_PASSKEY_PRIVATE_KEY_PEM` (PKCS#8 PEM), `KPEX_PASSKEY_RELYING_PARTY`, `KPEX_PASSKEY_USERNAME`, `KPEX_PASSKEY_USER_HANDLE`; StrongBox variants `KPXC_PASSKEY_USERNAME`, `KPEX_PASSKEY_GENERATED_USER_ID`. Carried by the unencrypted XML export (Database → Export → XML, since 2.7.3), not by CSV. Single passkeys also export as a `.passkey` JSON file (`relyingParty`, `url`, `username`, `credentialId`, `userHandle`, `privateKey`). ([EntryAttributes.cpp](https://github.com/keepassxreboot/keepassxc/blob/develop/src/core/EntryAttributes.cpp), [BrowserService.cpp](https://github.com/keepassxreboot/keepassxc/blob/develop/src/browser/BrowserService.cpp), [PasskeyExporter.cpp](https://github.com/keepassxreboot/keepassxc/blob/develop/src/gui/passkeys/PasskeyExporter.cpp), [CHANGELOG](https://github.com/keepassxreboot/keepassxc/blob/develop/CHANGELOG.md)) | New: `fromKeePassXml`, `fromKeePassXcPasskeyFile`. |
| 1Password | Not in files. 1PUX and CSV leave passkeys out on purpose; 1Password points to Credential Exchange instead. ([community, staff answer](https://www.1password.community/1password-at-home-31/does-exporting-export-passkeys-24349), [feature request](https://www.1password.community/1password-at-home-31/feature-request-add-passkeys-to-the-1pux-export-file-25552)) | New: 1PUX reader (`from1Pux`) for everything else in it. Passkeys only through iOS 26 Credential Exchange. |
| Apple Passwords | Only app-to-app through Credential Exchange on iOS/macOS 26 ("Export Data to Another App"); no file. ([Apple guide](https://support.apple.com/guide/iphone/export-data-to-another-app-ipha4b4c2e8f/ios), [Bitwarden's description of the flow](https://bitwarden.com/help/import-data/)) | iOS 26 receiver added (see below). |
| Google Password Manager | No file export of passkeys; Google describes passkeys as not copyable. Android credential transfer (CXP) can move them between providers on the device. ([Google](https://support.google.com/accounts/answer/13548313), [Android credential transfer](https://developer.android.com/identity/sign-in/credential-transfer)) | Android receiver added (see below). |
| Dashlane, NordPass | Not verified: their help centres refused automated reads. Neither documents a file format that carries passkey private keys; both have announced Credential Exchange support. | Any CXF file they produce is read by `fromCxf`. |
| FIDO CXF 1.0 | Yes, by design | JSON: `version`, `exporterRpId`, `exporterDisplayName`, `timestamp`, `accounts[]` → `items[]` → `credentials[]`. Passkey credential: `type: "passkey"`, `credentialId`, `rpId`, `username`, `userDisplayName`, `userHandle` (base64url), `key` (base64url PKCS#8 DER). Also `basic-auth`, `totp`, `note`, `credit-card`, `ssh-key`, `custom-fields`, … ([CXF 1.0 PS](https://fidoalliance.org/specs/cx/cxf-v1.0-ps-20250814.html)). CXP (the transfer protocol) is still a working draft ([CXP WD](https://fidoalliance.org/specs/cx/cxp-v1.0-wd-20241003.html)). | New: `fromCxf`. |

Sources that cannot give passkeys out at all as a file: 1Password, Apple Passwords, Google Password
Manager, Chrome, Edge, Firefox, LastPass (no passkey export of any kind found).

## Where import is available

- Core: `parseImportText` (text) and new `parseImportFile` (bytes: ZIP for 1PUX / Proton, otherwise text)
  in `src/core/transfer.ts`; small readers (base64, PKCS#8, XML, MessagePack, ZIP + pure-JS inflate for
  Hermes) in `src/core/formats.ts`. Tests: `tests/core/transfer-passkeys.test.ts` (every passkey format
  signs with `getAssertion` and verifies against the original public key).
- Extension: Settings → Import accepts `.csv .json .xml .1pux .zip .passkey`.
- Desktop tray app: new Settings → Import row; CLI `import` reads binary files too.
- Mobile: Settings → Import reads bytes; imported passkeys go into the vault, and the existing autofill
  snapshot carries them to the iOS credential provider (`ASPasskeyCredentialIdentity`), which signs
  with `P256.Signing.PrivateKey(derRepresentation:)` (accepts PKCS#8).

## iOS 26 Credential Exchange (receiving)

Implemented, not yet run on a device. Based on Apple's API as used in
[tosunlab/hisar#80](https://github.com/tosunlab/hisar/pull/80):

- `targets/autofill/Info.plist`: `SupportsCredentialExchange` = true,
  `SupportedCredentialExchangeVersions` = ["1.0"] under `ASCredentialProviderExtensionCapabilities`.
- `app.json`: `NSUserActivityTypes` = `ASCredentialExchangeActivity`, `ASCredentialExchangeActivityType`.
- `modules/op-autofill/ios/OpCredentialExchange.swift`: an Expo app-delegate subscriber catches the
  `ASCredentialExchangeActivity` user activity and keeps the `ASCredentialImportToken`.
  `takeCredentialExchange()` calls `ASCredentialImportManager().importCredentials(token:)` and encodes the
  result with `JSONEncoder` (`.secondsSince1970`), which writes CXF JSON. Guarded by
  `#if compiler(>=6.2)` and `#available(iOS 26.0, *)` so older Xcode/iOS builds are unaffected.
- `src/lib/autofill/exchange.tsx`: when the vault is unlocked it takes the pending transfer, runs it
  through `parseImportText` (CXF) and adds the items.

To verify: an EAS build with Xcode 26, then on an iOS 26 device export from Apple Passwords (or
Bitwarden) → "Export Data to Another App" → Open Password. If the app uses a UIScene lifecycle in a
future Expo SDK, the activity arrives at the scene delegate instead and needs the same hook there.

## Android credential transfer (receiving)

Implemented, not yet run on a device. Uses `androidx.credentials.providerevents:providerevents` and
`providerevents-play-services` `1.0.0-beta01` (minSdk 24, same as the app; the API is still beta):

- `modules/op-autofill/android/.../OpCredentialTransfer.kt`: `ProviderEventsManager.create(activity)
  .importCredentials(activity, ImportCredentialsRequest(types, setOf(KNOWN_EXTENSION_SHARED)))` asks for
  passkeys, passwords, TOTP, notes, cards, addresses and the other CXF types, and returns
  `response.responseJson` (FIDO CXF JSON). Cancelling returns null; no exporter on the device throws
  `ERR_NO_EXPORTER`, other failures `ERR_CREDENTIAL_TRANSFER`.
- `OpAutofillModule.importCredentials()` exposes it to JS. No manifest entry is needed on the importing side.
- Settings → Import / export → "Import from another app" (Android only) feeds the JSON to
  `parseImportText` and adds the items.

To verify: a dev build on an Android device with up-to-date Google Play services and passkeys in Google
Password Manager → Settings → Import from another app → pick Google Password Manager. Imported passkeys
are stored in the vault and sync to the extension and desktop. Signing in with them on Android itself
needs an Android passkey provider (a `CredentialProviderService`), which Open Password does not have yet.
