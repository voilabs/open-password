# Store releases from GitHub Actions

Three workflows build and publish Open Password. [RELEASING.md](../RELEASING.md) covers versions, release notes and local checks.

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `release.yml` (existing) | tag `v*` | Desktop installers, `SHA256SUMS` signed with `UPDATE_SIGNING_KEY`, GitHub release, CLI on npm |
| `chrome-web-store.yml` | tag `v*` (same tag) | Builds `apps/extension`, attaches the ZIP to the run, uploads it to the Chrome Web Store item and submits it for review |
| `mobile-release.yml` | tag `mobile-v*` | Builds and signs the Android AAB and the iOS IPA with EAS, then uploads them to Google Play (rolled out on the internal track by default) and App Store Connect (TestFlight) |

Each store step checks its secrets first. If one is missing, the step is skipped with a warning and the rest of the run continues. iOS needs only `EXPO_TOKEN` to be built: until the App Store secrets exist, the build stays on Expo and is not uploaded.

Google Play releases are rolled out automatically. The repository variables (Settings, Secrets and variables, Actions, Variables) choose where: `PLAY_TRACK` (`internal` by default; `alpha`, `beta` or `production`) and `PLAY_RELEASE_STATUS` (`completed` by default; `draft` keeps the release waiting in Play Console). Until the app has been published once, Google Play accepts only drafts, so the upload falls back to a draft with a warning. Production needs Play Console's production access first.

What stays manual: Chrome Web Store review and submitting a TestFlight build for App Store review.

## Releasing

**Extension, desktop and CLI** (version line `0.2.x`): follow RELEASING.md, then push the tag.

```sh
git tag v0.2.10 && git push origin v0.2.10
```

`release.yml` and `chrome-web-store.yml` both start. The Chrome workflow stops if `apps/extension/src/manifest.json` or `apps/extension/package.json` does not match the tag. Pre-release tags (`v0.3.0-beta.1`) skip the store, because a Chrome version cannot contain a hyphen.

**Mobile** (its own version line, `1.x`): set `expo.version` in `apps/mobile/app.json` and `version` in `apps/mobile/package.json`, commit, then push the tag.

```sh
git tag mobile-v1.2.4 && git push origin mobile-v1.2.4
```

EAS increments the Android version code and the iOS build number itself (`appVersionSource: remote`, `autoIncrement`).

### Running by hand

Use Actions, pick the workflow, then **Run workflow** for an existing tag.

- **Chrome Web Store:** `publish` off uploads the ZIP as a draft without submitting it for review.
- **Mobile release:**
  - `platforms`: `all`, `android` or `ios`.
  - `track`: the Play track. The default is the `PLAY_TRACK` variable, or `internal`.
  - `submit` off: build only.
  - `builder`: `eas` builds on Expo's servers (the default). `runner` builds on the GitHub runner with `eas build --local`, on `macos-latest` for iOS. It uses no EAS build credits, but macOS minutes cost 10× in private repositories.

## Secrets

Add these under GitHub, **Settings, Secrets and variables, Actions, New repository secret**. Paste values exactly, including the `-----BEGIN` lines of key files. Never commit any of them. The `.gitignore` already blocks `*.p8`, `*.p12`, `*.jks`, `*.keystore`, `*.pem` and `service-account*.json`.

| Secret | Used by | Value |
| --- | --- | --- |
| `UPDATE_SIGNING_KEY` | release.yml (existing) | Ed25519 private key (PEM) that signs desktop updates |
| `NPM_TOKEN` | release.yml (existing) | npm automation token for `@voilabs` |
| `CWS_EXTENSION_ID` | Chrome | `mgmohjcfpddioogaenbjpcicamopomgi` |
| `CWS_PUBLISHER_ID` | Chrome | Publisher ID from the Chrome Web Store dashboard |
| `CWS_CLIENT_ID` | Chrome | Google Cloud OAuth client ID |
| `CWS_CLIENT_SECRET` | Chrome | Google Cloud OAuth client secret |
| `CWS_REFRESH_TOKEN` | Chrome | OAuth refresh token with the `chromewebstore` scope |
| `EXPO_TOKEN` | Mobile, both | Expo access token for the `clqudev` account |
| `PLAY_SERVICE_ACCOUNT_JSON` | Mobile, Android | Full contents of the Play service-account JSON key |
| `ASC_API_KEY_P8` | Mobile, iOS | Full contents of the App Store Connect `AuthKey_XXXX.p8` |
| `ASC_KEY_ID` | Mobile, iOS | The key's Key ID (10 characters) |
| `ASC_ISSUER_ID` | Mobile, iOS | Issuer ID (UUID) shown above the key list |
| `ASC_APP_ID` | Mobile, iOS | The app's numeric Apple ID in App Store Connect |
| `APPLE_TEAM_ID` | Mobile, iOS (optional) | 10-character Apple Developer Team ID |

Optionally, protect the store secrets better: put them in a GitHub **Environment** (Settings, Environments) with required reviewers, and add `environment: <name>` to the store jobs. Each store upload then waits for an approval click.

### Chrome Web Store (Google Cloud OAuth)

The workflow uses Chrome Web Store API **v2**. v1.1 was retired after 15 October 2026. The API cannot create an item: the listing must already exist, and it does.

1. **Publisher ID:** open the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), select the right publisher, then **Settings**. Copy the Publisher ID into `CWS_PUBLISHER_ID`.
2. **Enable the API:** in the [Google Cloud console](https://console.cloud.google.com/), create or pick a project. Then **APIs & Services, Library**, find **Chrome Web Store API** and click **Enable**.
3. **Consent screen:** under **APIs & Services, OAuth consent screen** (Google Auth Platform), choose **External** and fill in the app name and your email. Add your own Google account as a test user. Then **publish the app to production**: in "Testing" status, refresh tokens expire after 7 days. Using only your own account, no verification is needed.
4. **OAuth client:** under **Credentials, Create credentials, OAuth client ID**, choose **Web application**. Add `https://developers.google.com/oauthplayground` as an authorized redirect URI. Save the client ID and secret into `CWS_CLIENT_ID` and `CWS_CLIENT_SECRET`.
5. **Refresh token:**
   1. Open the [OAuth Playground](https://developers.google.com/oauthplayground). Under the gear, tick **Use your own OAuth credentials** and enter the client ID and secret.
   2. In "Input your own scopes" enter `https://www.googleapis.com/auth/chromewebstore`, then **Authorize APIs**. Sign in with the account that owns the store item. It needs 2-step verification turned on.
   3. Click **Exchange authorization code for tokens** and copy the **Refresh token** into `CWS_REFRESH_TOKEN`.

The token lasts until you revoke it or change the account's password.

### Google Play (service account)

1. In the [Google Cloud console](https://console.cloud.google.com/), in any project, enable the **Google Play Android Developer API**.
2. Under **IAM & Admin, Service accounts, Create service account**, give it a name; it needs no Cloud roles. Open it, then **Keys, Add key, Create new key, JSON**. A file downloads: put its entire contents into `PLAY_SERVICE_ACCOUNT_JSON` and delete the file.
3. In [Play Console](https://play.google.com/console), go to **Users and permissions, Invite new users**. Enter the service account's email (`...@...iam.gserviceaccount.com`). Under **App permissions** add Open Password with the release permissions **Release to testing tracks** (and **Release to production** if you will use `track: production`), plus **View app information**. Then **Invite user**. New permissions can take up to a day to start working.
4. **First upload:** Google Play accepts API uploads only after one AAB has been uploaded by hand. If the internal-test draft does not have one yet, upload one from Play Console first (see apps/mobile/RELEASE.md).

Releases go out as **drafts** on the internal track (`releaseStatus: draft` in `apps/mobile/eas.json`). Google requires this while the app has never been published. Once the app is live, change `releaseStatus` to `completed` if you want uploads to roll out to testers automatically.

### App Store Connect (API key)

This needs a paid Apple Developer Program membership. RELEASING.md keeps iOS on "Coming soon": until these secrets exist, iOS is built on Expo but not uploaded to App Store Connect.

1. In [App Store Connect](https://appstoreconnect.apple.com/), create the app (**Apps, +, New App**) with bundle ID `app.openpassword.mobile`. Open **App Information** and copy the **Apple ID** (a number) into `ASC_APP_ID`.
2. Under **Users and Access, Integrations, App Store Connect API, Team Keys**, click **+**. Give the key a name and the **App Manager** access role. Download `AuthKey_XXXXXXXXXX.p8`. You can download it only once.
   - Put the file's contents into `ASC_API_KEY_P8`.
   - Put the **Key ID** into `ASC_KEY_ID`.
   - Put the **Issuer ID** shown at the top of the page into `ASC_ISSUER_ID`.
   - It must be a *team* key, not an individual key: EAS needs a team key to check certificates in CI.
3. The Team ID is under **Membership details** on [developer.apple.com/account](https://developer.apple.com/account). Put it into `APPLE_TEAM_ID`.

## Signing keys and certificates

Both mobile platforms are signed with credentials that **EAS stores** for the project (`clqudev/open-password`). They are not GitHub secrets.

- **Android upload keystore:** EAS created and holds the keystore that signed the earlier Play builds. Check it with `npx eas-cli@latest credentials -p android`. Use **Download credentials** there once to keep an offline backup somewhere safe, outside the repository. Google Play App Signing holds the actual app-signing key. If the upload key is lost, you can ask Google for a reset from Play Console, **App integrity**.
- **iOS distribution certificate and provisioning profiles:** these cover the app, the `app.openpassword.mobile.autofill` extension and the App Group `group.app.openpassword.mobile`. Before the first CI build, run one interactive build on your own computer so EAS creates them. Sign in with your Apple ID when it asks.

  ```sh
  cd apps/mobile
  npm run sync-core
  npx eas-cli@latest build --platform ios --profile production
  ```

  After that, CI builds run non-interactively. With the App Store Connect key in the secrets, EAS can also renew an expired profile on its own.
- **Expo token:** at [expo.dev](https://expo.dev/), go to **Account settings, Access tokens, Create token** and put it into `EXPO_TOKEN`. A robot user's token on the `clqudev` account works as well.
- **Desktop update key:** `UPDATE_SIGNING_KEY` holds the Ed25519 PEM that `release.yml` signs `SHA256SUMS` with. The private file stays on the release machine (`~/.open-password-release/update-signing-key.pem`) with an offline backup. It is never committed. If it is lost, installed desktop apps cannot accept updates.

## Troubleshooting

- **Chrome Web Store, `invalid_grant`:** the refresh token expired or was revoked. Typical causes are a consent screen still in "Testing" or a password change. Create a new token (step 5).
- **Chrome Web Store, upload fails on the version:** the store already has that version, or one is still in review. Bump the version, or cancel the pending submission in the dashboard.
- **Play: "Google Service Account Keys cannot be set up in --non-interactive mode":** `PLAY_SERVICE_ACCOUNT_JSON` is empty or not valid JSON.
- **Play: "The caller does not have permission":** the service account lacks app permissions in Play Console, or they have not started working yet.
- **Play: "Package not found":** no AAB has been uploaded by hand yet (see Google Play step 4).
- **iOS: "credentials are not set up":** run the interactive iOS build above once.
